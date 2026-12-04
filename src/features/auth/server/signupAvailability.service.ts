import "server-only";

import { adminDeleteCognitoUser, getCognitoUserInfo } from "@/lib/cognitoAdmin";
import { prisma } from "@/lib/prisma";

/**
 * Does a finished, working account hold this phone number? A link only counts
 * while the account it points at still exists in Cognito and has finished
 * sign-up. A link left behind by an account that was never completed, was
 * deleted outside the app, or by an older version of sign-up is removed here,
 * so a number is never blocked by an account that cannot log in.
 * If Cognito cannot be reached the number stays held (safe default).
 */
export async function isPhoneHeld(phone: string, exceptEmail?: string): Promise<boolean> {
  const row = await prisma.accountPhone.findUnique({ where: { phone } });
  if (!row) return false;

  if (!row.confirmedAt) {
    await prisma.accountPhone.deleteMany({ where: { id: row.id } });

    return false;
  }
  if (exceptEmail && row.email.toLowerCase() === exceptEmail.toLowerCase()) return false;

  try {
    const info =
      (await getCognitoUserInfo(row.email)) ??
      (row.cognitoSub ? await getCognitoUserInfo(row.cognitoSub) : null);
    if (info?.confirmed) return true;
  } catch (err) {
    console.error("Could not check the account holding a phone number:", err);

    return true;
  }

  // No working account behind this link: free the number.
  await prisma.accountPhone.deleteMany({ where: { id: row.id } });

  return false;
}

export interface SignupAvailability {
  emailTaken: boolean;
  phoneTaken: boolean;
  /** An abandoned sign-up with this email exists in Cognito; it is replaced on the next sign-up. */
  emailUnconfirmed: boolean;
}

/**
 * Is this email / phone free for a NEW account? Only finished accounts count:
 * an unfinished sign-up (email code never entered) does not hold either one.
 */
export async function checkSignupAvailability(
  email: string,
  phone: string,
): Promise<SignupAvailability> {
  const [info, phoneTaken] = await Promise.all([getCognitoUserInfo(email), isPhoneHeld(phone)]);

  return {
    emailTaken: Boolean(info?.confirmed),
    emailUnconfirmed: Boolean(info && !info.confirmed),
    phoneTaken,
  };
}

/**
 * Removes an unfinished sign-up (email code never entered) holding this email,
 * so staff creation or an email change is not blocked by it. Finished accounts
 * are never touched.
 */
export async function discardUnfinishedSignup(email: string): Promise<void> {
  const info = await getCognitoUserInfo(email);
  if (info && !info.confirmed) await adminDeleteCognitoUser(email);
}

/** Field-level messages for the sign-up form, or null when both are free. */
export function availabilityErrors(a: SignupAvailability): { email?: string; phone?: string } | null {
  const fieldErrors: { email?: string; phone?: string } = {};
  if (a.emailTaken) fieldErrors.email = "An account with this email already exists.";
  if (a.phoneTaken) fieldErrors.phone = "This phone number is already linked to another account.";
  return Object.keys(fieldErrors).length > 0 ? fieldErrors : null;
}

export function availabilityMessage(fieldErrors: { email?: string; phone?: string }): string {
  if (fieldErrors.email && fieldErrors.phone) {
    return "This email and phone number are both already used by existing accounts.";
  }
  return fieldErrors.email ?? fieldErrors.phone ?? "Already in use.";
}
