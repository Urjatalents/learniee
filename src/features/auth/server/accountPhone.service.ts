import "server-only";

import { Prisma } from "@prisma/client";

import { prisma } from "@/lib/prisma";

/**
 * One phone number <-> one account, across every role. The `AccountPhone`
 * table is the single place that enforces "no phone on two accounts" and
 * lets login resolve a phone number to the account's email (Cognito's
 * username). Row is reserved at sign-up, marked confirmed once the email
 * code is entered, and removed when the account is deleted.
 */
export class PhoneTakenError extends Error {
  constructor() {
    super("This phone number is already linked to another account.");
    this.name = "PhoneTakenError";
  }
}

export class EmailTakenError extends Error {
  constructor() {
    super("An account with this email already exists.");
    this.name = "EmailTakenError";
  }
}

/** A sign-up that never confirmed its email frees its phone after this long. */
const UNCONFIRMED_HOLD_MS = 24 * 60 * 60 * 1000;

function isUniqueViolation(err: unknown): boolean {
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002";
}

export async function isPhoneTaken(phone: string, exceptEmail?: string): Promise<boolean> {
  const row = await prisma.accountPhone.findUnique({ where: { phone } });
  if (!row) return false;
  if (exceptEmail && row.email === exceptEmail) return false;
  // An abandoned, never-confirmed sign-up does not block the number.
  if (!row.confirmedAt && Date.now() - row.createdAt.getTime() > UNCONFIRMED_HOLD_MS) {
    return false;
  }
  return true;
}

export interface ReservePhoneInput {
  phone: string;
  email: string;
  role: string;
  /** True when the number was proven by an SMS OTP. */
  verified: boolean;
  cognitoSub?: string | null;
  /** Staff accounts are fully set up at once; self sign-ups confirm their email later. */
  confirmed?: boolean;
}

/** Links `phone` to `email`. Throws PhoneTakenError / EmailTakenError. Safe to call again for the same pair. */
export async function reservePhone(input: ReservePhoneInput): Promise<void> {
  try {
    await prisma.$transaction(async (tx) => {
      const byPhone = await tx.accountPhone.findUnique({ where: { phone: input.phone } });

      if (byPhone && byPhone.email !== input.email) {
        const abandoned =
          !byPhone.confirmedAt && Date.now() - byPhone.createdAt.getTime() > UNCONFIRMED_HOLD_MS;
        if (!abandoned) throw new PhoneTakenError();
        await tx.accountPhone.delete({ where: { id: byPhone.id } });
      }

      const byEmail = await tx.accountPhone.findUnique({ where: { email: input.email } });
      if (byEmail && byEmail.phone !== input.phone) {
        // Same email retrying sign-up with another number is fine until confirmed.
        if (byEmail.confirmedAt) throw new EmailTakenError();
        await tx.accountPhone.delete({ where: { id: byEmail.id } });
      }

      await tx.accountPhone.upsert({
        where: { phone: input.phone },
        update: {
          verified: input.verified || undefined,
          cognitoSub: input.cognitoSub ?? undefined,
        },
        create: {
          phone: input.phone,
          email: input.email,
          role: input.role,
          verified: input.verified,
          cognitoSub: input.cognitoSub ?? null,
          confirmedAt: input.confirmed ? new Date() : null,
        },
      });
    });
  } catch (err) {
    if (isUniqueViolation(err)) throw new PhoneTakenError();
    throw err;
  }
}

export async function attachCognitoSub(email: string, cognitoSub: string): Promise<void> {
  await prisma.accountPhone.updateMany({ where: { email }, data: { cognitoSub } });
}

/** Called when the sign-up email code is accepted. */
export async function markPhoneConfirmed(email: string): Promise<void> {
  await prisma.accountPhone.updateMany({
    where: { email, confirmedAt: null },
    data: { confirmedAt: new Date() },
  });
}

/** Undo a reservation when creating the Cognito user failed. */
export async function releasePhoneForEmail(email: string): Promise<void> {
  await prisma.accountPhone.deleteMany({ where: { email, confirmedAt: null } });
}

/** Called when an account is deleted (by Cognito username / sub). */
export async function releasePhoneForSub(cognitoSub: string): Promise<void> {
  await prisma.accountPhone.deleteMany({ where: { cognitoSub } });
}

export async function releasePhoneForAccountEmail(email: string): Promise<void> {
  await prisma.accountPhone.deleteMany({ where: { email } });
}

/** Login: phone number -> the email Cognito knows the account by. */
export async function findEmailByPhone(phone: string): Promise<string | null> {
  const row = await prisma.accountPhone.findUnique({
    where: { phone },
    select: { email: true },
  });
  return row?.email ?? null;
}

/** Account Access: keep the link in step when Admin/IT change a phone and/or email. */
export async function syncAccountContact(input: {
  oldEmail: string;
  newEmail?: string;
  newPhone?: string;
  role: string;
  cognitoSub: string;
}): Promise<void> {
  const email = input.newEmail ?? input.oldEmail;
  const existing = await prisma.accountPhone.findFirst({
    where: { OR: [{ email: input.oldEmail }, { cognitoSub: input.cognitoSub }] },
  });

  if (input.newPhone) {
    if (existing) {
      await prisma.accountPhone.update({
        where: { id: existing.id },
        data: { phone: input.newPhone, email, verified: true },
      });
    } else {
      await prisma.accountPhone.create({
        data: {
          phone: input.newPhone,
          email,
          role: input.role,
          cognitoSub: input.cognitoSub,
          verified: true,
          confirmedAt: new Date(),
        },
      });
    }
    return;
  }

  if (existing && input.newEmail) {
    await prisma.accountPhone.update({ where: { id: existing.id }, data: { email } });
  }
}
