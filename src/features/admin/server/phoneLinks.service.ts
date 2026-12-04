import "server-only";

import { ActivityAction, ActivityActorRole, Prisma } from "@prisma/client";

import { logActivity } from "@/features/shared/server/activityLog.service";
import { normalizePhone } from "@/lib/phone";
import { prisma } from "@/lib/prisma";
import type {
  PhoneLinkAccount,
  PhoneLinkAction,
  PhoneLinkIssue,
  PhoneLinkRole,
  PhoneLinkRow,
  PhoneLinksPayload,
} from "@/features/admin/types/phoneLinks";

/**
 * Admin "Phone & email links" (Dec 2026). Reads the `AccountPhone` table
 * (the one-number-per-account link that phone login uses) next to every
 * account's own profile, flags where they disagree, and lets Admin correct
 * a link. Changes touch the database link (and, where asked, the profile
 * phone) only — Cognito is not changed here; use Account access for that.
 * Every change is written to the Activity Log (ACCOUNT_CONTACT_UPDATED).
 */

export class PhoneLinkError extends Error {
  constructor(
    message: string,
    public readonly status: number,
  ) {
    super(message);
    this.name = "PhoneLinkError";
  }
}

export interface PhoneLinkActor {
  actorId: string;
  actorName: string | null;
  actorEmail: string | null;
}

interface AccountInfo {
  id: string;
  role: PhoneLinkRole;
  name: string;
  email: string;
  cognitoSub: string;
  profilePhone: string | null;
}

const keyOf = (a: { role: string; id: string }) => `${a.role}:${a.id}`;
const lower = (v: string) => v.trim().toLowerCase();
const nameOrEmail = (first: string, last: string, email: string) =>
  `${first} ${last}`.trim() || email;

async function loadAccounts(): Promise<AccountInfo[]> {
  const [parents, teachers, staff, admins] = await Promise.all([
    prisma.parentProfile.findMany({
      select: { id: true, firstName: true, lastName: true, email: true, phone: true, cognitoSub: true },
    }),
    prisma.teacher.findMany({
      select: { id: true, firstName: true, lastName: true, email: true, phone: true, cognitoId: true },
    }),
    prisma.staffAccount.findMany({
      select: { id: true, role: true, firstName: true, lastName: true, email: true, phone: true, cognitoSub: true },
    }),
    prisma.admin.findMany({
      select: { id: true, firstName: true, lastName: true, email: true, phone: true, cognitoId: true },
    }),
  ]);

  return [
    ...parents.map((p) => ({
      id: p.id,
      role: "parent" as const,
      name: nameOrEmail(p.firstName, p.lastName, p.email),
      email: p.email,
      cognitoSub: p.cognitoSub,
      profilePhone: p.phone || null,
    })),
    ...teachers.map((t) => ({
      id: t.id,
      role: "teacher" as const,
      name: nameOrEmail(t.firstName, t.lastName, t.email),
      email: t.email,
      cognitoSub: t.cognitoId,
      profilePhone: t.phone || null,
    })),
    ...staff.map((s) => ({
      id: s.id,
      role: s.role.toLowerCase() as PhoneLinkRole,
      name: nameOrEmail(s.firstName, s.lastName, s.email),
      email: s.email,
      cognitoSub: s.cognitoSub,
      profilePhone: s.phone || null,
    })),
    ...admins.map((a) => ({
      id: a.id,
      role: "admin" as const,
      name: nameOrEmail(a.firstName, a.lastName, a.email),
      email: a.email,
      cognitoSub: a.cognitoId,
      profilePhone: a.phone || null,
    })),
  ];
}

interface LinkRecord {
  id: string;
  phone: string;
  email: string;
  cognitoSub: string | null;
  role: string;
  verified: boolean;
  confirmedAt: Date | null;
}

/** The account a link points at: by Cognito sub first, then by email (preferring the same role). */
function matchAccount(
  link: LinkRecord,
  bySub: Map<string, AccountInfo>,
  byEmail: Map<string, AccountInfo[]>,
): AccountInfo | null {
  if (link.cognitoSub) {
    const found = bySub.get(link.cognitoSub);
    if (found) return found;
  }
  const candidates = byEmail.get(lower(link.email)) ?? [];

  return candidates.find((c) => c.role === link.role) ?? candidates[0] ?? null;
}

function describe(a: AccountInfo): string {
  return `${a.name} (${a.role}, ${a.email})`;
}

function toPublic(a: AccountInfo): PhoneLinkAccount {
  return { id: a.id, role: a.role, name: a.name, email: a.email, profilePhone: a.profilePhone };
}

function indexAccounts(accounts: AccountInfo[]) {
  const bySub = new Map<string, AccountInfo>();
  const byEmail = new Map<string, AccountInfo[]>();
  const byProfilePhone = new Map<string, AccountInfo[]>();

  for (const a of accounts) {
    if (a.cognitoSub) bySub.set(a.cognitoSub, a);
    const e = lower(a.email);
    byEmail.set(e, [...(byEmail.get(e) ?? []), a]);
    const p = a.profilePhone ? normalizePhone(a.profilePhone) : null;
    if (p) byProfilePhone.set(p, [...(byProfilePhone.get(p) ?? []), a]);
  }

  return { bySub, byEmail, byProfilePhone };
}

export async function listPhoneLinks(): Promise<PhoneLinksPayload> {
  const [links, accounts] = await Promise.all([
    prisma.accountPhone.findMany(),
    loadAccounts(),
  ]);
  const { bySub, byEmail, byProfilePhone } = indexAccounts(accounts);

  const linkedKeys = new Set<string>();
  const rows: PhoneLinkRow[] = [];

  const sharedEmailIssue = (a: AccountInfo): PhoneLinkIssue | null => {
    const same = (byEmail.get(lower(a.email)) ?? []).filter((o) => keyOf(o) !== keyOf(a));

    return same.length
      ? {
          code: "SHARED_EMAIL",
          severity: "problem",
          message: `This email is also used by ${same.map(describe).join("; ")}.`,
        }
      : null;
  };

  const sharedNumberIssue = (phone: string, a: AccountInfo | null): PhoneLinkIssue | null => {
    const others = (byProfilePhone.get(phone) ?? []).filter((o) => !a || keyOf(o) !== keyOf(a));

    return others.length
      ? {
          code: "SHARED_NUMBER",
          severity: "problem",
          message: `This number is also on the profile of ${others.map(describe).join("; ")}.`,
        }
      : null;
  };

  for (const link of links) {
    const account = matchAccount(link, bySub, byEmail);
    const issues: PhoneLinkIssue[] = [];

    if (!account) {
      issues.push({
        code: "NO_ACCOUNT",
        severity: "problem",
        message: "No profile uses this email or login id: the user may not have finished onboarding, or the account was deleted. Remove the link to free the number.",
      });
    } else {
      linkedKeys.add(keyOf(account));

      if (lower(account.email) !== lower(link.email)) {
        issues.push({
          code: "EMAIL_MISMATCH",
          severity: "problem",
          message: `Phone login looks up ${link.email}, but the account's email is ${account.email}. Phone login will fail until fixed.`,
        });
      }
      if (account.role !== link.role) {
        issues.push({
          code: "ROLE_MISMATCH",
          severity: "problem",
          message: `The link says "${link.role}" but the account is a ${account.role}.`,
        });
      }

      const profile = account.profilePhone ? normalizePhone(account.profilePhone) : null;
      if (account.profilePhone && !profile) {
        issues.push({
          code: "INVALID_PROFILE_PHONE",
          severity: "note",
          message: `The profile phone "${account.profilePhone}" is not a valid number.`,
        });
      } else if (profile && profile !== link.phone) {
        issues.push({
          code: "PHONE_MISMATCH",
          severity: "problem",
          message: `The profile shows ${profile}, but the login link holds ${link.phone}.`,
        });
      } else if (!profile) {
        issues.push({
          code: "NO_PHONE",
          severity: "note",
          message: "The profile has no phone number; the link holds one.",
        });
      }

      const sharedEmail = sharedEmailIssue(account);
      if (sharedEmail) issues.push(sharedEmail);
    }

    const sharedNumber = sharedNumberIssue(link.phone, account);
    if (sharedNumber) issues.push(sharedNumber);

    if (!link.confirmedAt) {
      issues.push({
        code: "NOT_CONFIRMED",
        severity: "problem",
        message: "Sign-up was never confirmed, so this number cannot be used to log in.",
      });
    }
    if (!link.verified) {
      issues.push({
        code: "NOT_VERIFIED",
        severity: "note",
        message: "Not verified by SMS, so this number cannot be used to log in (numbers outside India cannot be SMS-verified).",
      });
    }

    rows.push({
      key: `link:${link.id}`,
      linkId: link.id,
      linkedPhone: link.phone,
      linkedEmail: link.email,
      linkedRole: link.role,
      verified: link.verified,
      confirmedAt: link.confirmedAt ? link.confirmedAt.toISOString() : null,
      account: account ? toPublic(account) : null,
      issues,
    });
  }

  // Accounts with no link at all.
  for (const account of accounts) {
    if (linkedKeys.has(keyOf(account))) continue;

    const issues: PhoneLinkIssue[] = [];
    const profile = account.profilePhone ? normalizePhone(account.profilePhone) : null;

    if (profile) {
      const holder = links.find((l) => l.phone === profile);
      issues.push({
        code: "UNLINKED",
        severity: "problem",
        message: holder
          ? `The profile phone ${profile} is linked to a different login (${holder.email}).`
          : `The profile phone ${profile} is not linked, so this account cannot log in by phone.`,
      });
      const shared = sharedNumberIssue(profile, account);
      if (shared) issues.push(shared);
    } else if (account.profilePhone) {
      issues.push({
        code: "INVALID_PROFILE_PHONE",
        severity: "problem",
        message: `The profile phone "${account.profilePhone}" is not a valid number.`,
      });
    } else {
      issues.push({ code: "NO_PHONE", severity: "note", message: "No phone number on this account." });
    }

    const sharedEmail = sharedEmailIssue(account);
    if (sharedEmail) issues.push(sharedEmail);

    rows.push({
      key: `acct:${keyOf(account)}`,
      linkId: null,
      linkedPhone: null,
      linkedEmail: null,
      linkedRole: null,
      verified: false,
      confirmedAt: null,
      account: toPublic(account),
      issues,
    });
  }

  const hasProblem = (r: PhoneLinkRow) => r.issues.some((i) => i.severity === "problem");

  rows.sort((a, b) => {
    const diff = Number(hasProblem(b)) - Number(hasProblem(a));
    if (diff !== 0) return diff;
    const an = a.account?.name ?? a.linkedEmail ?? "";
    const bn = b.account?.name ?? b.linkedEmail ?? "";

    return an.localeCompare(bn, "en", { sensitivity: "base" });
  });

  return {
    rows,
    summary: {
      total: rows.length,
      linked: links.length,
      verified: links.filter((l) => l.verified && l.confirmedAt).length,
      withProblems: rows.filter(hasProblem).length,
      unlinked: rows.filter((r) => !r.linkId).length,
      orphans: rows.filter((r) => r.linkId && !r.account).length,
    },
  };
}

/* --------------------------------- Changes --------------------------------- */

async function updateProfilePhone(role: PhoneLinkRole, id: string, phone: string) {
  if (role === "parent") await prisma.parentProfile.update({ where: { id }, data: { phone } });
  else if (role === "teacher") await prisma.teacher.update({ where: { id }, data: { phone } });
  else if (role === "admin") await prisma.admin.update({ where: { id }, data: { phone } });
  else await prisma.staffAccount.update({ where: { id }, data: { phone } });
}

async function getLink(linkId: string): Promise<LinkRecord> {
  const link = await prisma.accountPhone.findUnique({ where: { id: linkId } });
  if (!link) throw new PhoneLinkError("That phone link no longer exists. Refresh the page.", 404);

  return link;
}

async function getAccount(role: PhoneLinkRole, id: string): Promise<AccountInfo> {
  const account = (await loadAccounts()).find((a) => a.role === role && a.id === id);
  if (!account) throw new PhoneLinkError("Account not found.", 404);

  return account;
}

async function accountHasLink(account: AccountInfo, exceptLinkId?: string) {
  const existing = await prisma.accountPhone.findFirst({
    where: {
      OR: [{ email: account.email }, ...(account.cognitoSub ? [{ cognitoSub: account.cognitoSub }] : [])],
      ...(exceptLinkId ? { NOT: { id: exceptLinkId } } : {}),
    },
  });

  return existing;
}

async function record(actor: PhoneLinkActor, description: string, metadata: Record<string, unknown>) {
  await logActivity({
    action: ActivityAction.ACCOUNT_CONTACT_UPDATED,
    actorRole: ActivityActorRole.ADMIN,
    actorId: actor.actorId,
    actorName: actor.actorName,
    actorEmail: actor.actorEmail,
    description,
    metadata: { source: "admin-phone-links", ...metadata },
  });
}

export async function applyPhoneLinkAction(
  input: PhoneLinkAction,
  actor: PhoneLinkActor,
): Promise<void> {
  try {
    await run(input, actor);
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      throw new PhoneLinkError(
        "That number or email is already linked to another account. Refresh the page and check.",
        409,
      );
    }
    throw err;
  }
}

async function run(input: PhoneLinkAction, actor: PhoneLinkActor): Promise<void> {
  switch (input.action) {
    case "unlink": {
      const link = await getLink(input.linkId);
      await prisma.accountPhone.delete({ where: { id: link.id } });
      await record(actor, `Phone link removed: ${link.phone} was linked to ${link.email} (${link.role}).`, {
        action: input.action,
        phone: link.phone,
        email: link.email,
        role: link.role,
      });

      return;
    }

    case "set-verified": {
      const link = await getLink(input.linkId);
      await prisma.accountPhone.update({
        where: { id: link.id },
        data: { verified: input.verified },
      });
      await record(
        actor,
        `Phone ${link.phone} for ${link.email} marked ${input.verified ? "verified" : "not verified"} by Admin (${input.verified ? "can" : "can no longer"} be used to log in).`,
        { action: input.action, phone: link.phone, email: link.email, verified: input.verified },
      );

      return;
    }

    case "link": {
      const phone = normalizePhone(input.phone);
      if (!phone) throw new PhoneLinkError("Enter a valid phone number, e.g. +919876543210.", 400);

      const account = await getAccount(input.role, input.accountId);
      const existing = await accountHasLink(account);
      if (existing) {
        throw new PhoneLinkError(
          `This account is already linked to ${existing.phone}. Remove that link first.`,
          409,
        );
      }

      await prisma.$transaction(async (tx) => {
        const holder = await tx.accountPhone.findUnique({ where: { phone } });
        if (holder) {
          if (holder.confirmedAt) {
            throw new PhoneLinkError(`${phone} is already linked to ${holder.email} (${holder.role}).`, 409);
          }
          // Leftover of an unfinished sign-up: it holds nothing, so it can go.
          await tx.accountPhone.delete({ where: { id: holder.id } });
        }

        await tx.accountPhone.create({
          data: {
            phone,
            email: account.email,
            role: account.role,
            cognitoSub: account.cognitoSub || null,
            verified: input.verified === true,
            confirmedAt: new Date(),
          },
        });

        if (input.syncProfile) {
          if (account.role === "parent") await tx.parentProfile.update({ where: { id: account.id }, data: { phone } });
          else if (account.role === "teacher") await tx.teacher.update({ where: { id: account.id }, data: { phone } });
          else if (account.role === "admin") await tx.admin.update({ where: { id: account.id }, data: { phone } });
          else await tx.staffAccount.update({ where: { id: account.id }, data: { phone } });
        }
      });

      await record(actor, `Phone ${phone} linked to ${account.email} (${account.role}) by Admin.`, {
        action: input.action,
        phone,
        email: account.email,
        role: account.role,
        verified: input.verified === true,
        profileUpdated: Boolean(input.syncProfile),
      });

      return;
    }

    case "move": {
      const link = await getLink(input.linkId);
      const target = await getAccount(input.role, input.accountId);
      if (target.email === link.email) {
        throw new PhoneLinkError("That number is already linked to this account.", 400);
      }
      const existing = await accountHasLink(target, link.id);
      if (existing) {
        throw new PhoneLinkError(
          `${target.name} already has ${existing.phone} linked. Remove that link first.`,
          409,
        );
      }

      // Not verified any more: the new owner has not proven the number by SMS.
      await prisma.accountPhone.update({
        where: { id: link.id },
        data: {
          email: target.email,
          role: target.role,
          cognitoSub: target.cognitoSub || null,
          verified: false,
          confirmedAt: link.confirmedAt ?? new Date(),
        },
      });
      await record(
        actor,
        `Phone ${link.phone} moved from ${link.email} (${link.role}) to ${target.email} (${target.role}) by Admin.`,
        {
          action: input.action,
          phone: link.phone,
          fromEmail: link.email,
          fromRole: link.role,
          toEmail: target.email,
          toRole: target.role,
        },
      );

      return;
    }

    case "repair": {
      const link = await getLink(input.linkId);
      const { bySub, byEmail } = indexAccounts(await loadAccounts());
      const account = matchAccount(link, bySub, byEmail);
      if (!account) {
        throw new PhoneLinkError("No account matches this link. Remove the link or move it to an account.", 409);
      }

      await prisma.accountPhone.update({
        where: { id: link.id },
        data: {
          email: account.email,
          role: account.role,
          cognitoSub: account.cognitoSub || link.cognitoSub,
          confirmedAt: link.confirmedAt ?? new Date(),
        },
      });
      await record(
        actor,
        `Phone link for ${link.phone} re-pointed from ${link.email} (${link.role}) to the account's current ${account.email} (${account.role}).`,
        { action: input.action, phone: link.phone, fromEmail: link.email, toEmail: account.email, role: account.role },
      );

      return;
    }

    case "sync-profile": {
      const link = await getLink(input.linkId);
      const { bySub, byEmail } = indexAccounts(await loadAccounts());
      const account = matchAccount(link, bySub, byEmail);
      if (!account) throw new PhoneLinkError("No account matches this link.", 409);

      await updateProfilePhone(account.role, account.id, link.phone);
      await record(actor, `Profile phone of ${account.email} (${account.role}) set to the linked number ${link.phone}.`, {
        action: input.action,
        phone: link.phone,
        email: account.email,
        role: account.role,
      });

      return;
    }
  }
}
