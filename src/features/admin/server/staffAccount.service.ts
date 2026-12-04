import { prisma } from "@/lib/prisma";
import { adminCreateStaffCognitoUser, adminDeleteCognitoUser } from "@/lib/cognitoAdmin";
import {
  attachCognitoSub,
  PhoneTakenError,
  releasePhoneForAccountEmail,
  reservePhone,
} from "@/features/auth/server/accountPhone.service";
import { discardUnfinishedSignup } from "@/features/auth/server/signupAvailability.service";
import { generateTempPassword } from "@/lib/otp";
import { normalizePhone } from "@/lib/phone";
import { sendTempPasswordEmail } from "@/lib/ses";
import type { StaffRole } from "@prisma/client";

export interface CreateStaffAccountInput {
  firstName: string;
  lastName: string;
  email: string;
  phone: string; // E.164
  role: StaffRole;
  createdById: string;
}

export async function listStaffAccounts() {
  return prisma.staffAccount.findMany({
    orderBy: { createdAt: "desc" },
  });
}

export async function createStaffAccount(input: CreateStaffAccountInput) {
  const existing = await prisma.staffAccount.findUnique({ where: { email: input.email } });
  if (existing) {
    throw new Error("A staff account with this email already exists.");
  }

  const phone = normalizePhone(input.phone) ?? input.phone;

  // A Parent/Teacher sign-up that was never finished does not hold the email.
  await discardUnfinishedSignup(input.email);

  // One phone number per account across every role (also blocks a number a
  // Parent/Teacher already uses). The phone was OTP-verified by the route.
  try {
    await reservePhone({
      phone,
      email: input.email,
      role: input.role.toLowerCase(),
      verified: true,
      confirmed: true,
    });
  } catch (err) {
    if (err instanceof PhoneTakenError) throw err;
    throw new Error("A staff account or user with this email or phone number already exists.");
  }

  const tempPassword = generateTempPassword();

  const cognitoRole: "hr" | "accounts" | "it" =
    input.role === "HR" ? "hr" : input.role === "IT" ? "it" : "accounts";

  let cognitoSub: string;
  try {
    ({ cognitoSub } = await adminCreateStaffCognitoUser({
      email: input.email,
      firstName: input.firstName,
      lastName: input.lastName,
      phone,
      role: cognitoRole,
      tempPassword,
    }));
  } catch (err) {
    await releasePhoneForAccountEmail(input.email).catch(() => undefined);
    throw err;
  }
  await attachCognitoSub(input.email, cognitoSub).catch((e) =>
    console.error("Could not store the Cognito sub on AccountPhone:", e),
  );

  try {
    const account = await prisma.staffAccount.create({
      data: {
        cognitoSub,
        role: input.role,
        firstName: input.firstName,
        lastName: input.lastName,
        email: input.email,
        phone,
        createdById: input.createdById,
      },
    });

    // Best-effort — if the email fails to send, the account still exists
    // and the admin has the temp password from the API response to relay
    // manually, so don't roll back Cognito/DB over a mail delivery hiccup.
    try {
      await sendTempPasswordEmail(input.email, input.firstName, tempPassword);
    } catch (mailErr) {
      console.error("Failed to email temp password:", mailErr);
    }

    return { account, tempPassword };
  } catch (dbErr) {
    // DB write failed after Cognito succeeded — clean up so we don't leave
    // an orphaned Cognito user with no directory entry.
    await adminDeleteCognitoUser(cognitoSub).catch((cleanupErr) =>
      console.error("Failed to roll back orphaned Cognito user:", cleanupErr),
    );
    throw dbErr;
  }
}

export async function deleteStaffAccount(id: string) {
  const account = await prisma.staffAccount.findUnique({ where: { id } });
  if (!account) {
    throw new Error("Staff account not found.");
  }

  await adminDeleteCognitoUser(account.cognitoSub);
  await prisma.staffAccount.delete({ where: { id } });
}
