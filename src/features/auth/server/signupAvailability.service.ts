import "server-only";

import { getCognitoUserInfo } from "@/lib/cognitoAdmin";

import { isPhoneTaken } from "./accountPhone.service";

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
  const [info, phoneTaken] = await Promise.all([getCognitoUserInfo(email), isPhoneTaken(phone)]);

  return {
    emailTaken: Boolean(info?.confirmed),
    emailUnconfirmed: Boolean(info && !info.confirmed),
    phoneTaken,
  };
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
