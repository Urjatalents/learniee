/**
 * Admin "Phone & email links" (Dec 2026): shapes shared by the API route,
 * the server service and the screen. Plain types only — no server imports.
 */

export const PHONE_LINK_ROLES = ["parent", "teacher", "accounts", "hr", "it", "admin"] as const;
export type PhoneLinkRole = (typeof PHONE_LINK_ROLES)[number];

export type PhoneLinkIssueCode =
  | "NO_ACCOUNT"
  | "UNLINKED"
  | "NO_PHONE"
  | "EMAIL_MISMATCH"
  | "ROLE_MISMATCH"
  | "PHONE_MISMATCH"
  | "INVALID_PROFILE_PHONE"
  | "SHARED_NUMBER"
  | "SHARED_EMAIL"
  | "NOT_CONFIRMED"
  | "NOT_VERIFIED";

export interface PhoneLinkIssue {
  code: PhoneLinkIssueCode;
  /** "problem" needs an Admin decision; "note" is information only. */
  severity: "problem" | "note";
  message: string;
}

export interface PhoneLinkAccount {
  id: string;
  role: PhoneLinkRole;
  name: string;
  email: string;
  /** The phone stored on the account's own profile, as typed (may differ from the login link). */
  profilePhone: string | null;
}

/** One line of the screen: a login link (with its account) or an account that has no link yet. */
export interface PhoneLinkRow {
  key: string;
  /** AccountPhone id; null for an account with no link. */
  linkId: string | null;
  linkedPhone: string | null;
  linkedEmail: string | null;
  linkedRole: string | null;
  verified: boolean;
  confirmedAt: string | null;
  /** The account the link points at; null for an orphan link (no account found). */
  account: PhoneLinkAccount | null;
  issues: PhoneLinkIssue[];
}

export interface PhoneLinksSummary {
  total: number;
  linked: number;
  verified: number;
  withProblems: number;
  unlinked: number;
  orphans: number;
}

export interface PhoneLinksPayload {
  rows: PhoneLinkRow[];
  summary: PhoneLinksSummary;
}

export type PhoneLinkAction =
  | { action: "unlink"; linkId: string }
  | { action: "set-verified"; linkId: string; verified: boolean }
  | { action: "link"; role: PhoneLinkRole; accountId: string; phone: string; verified?: boolean; syncProfile?: boolean }
  | { action: "move"; linkId: string; role: PhoneLinkRole; accountId: string }
  | { action: "repair"; linkId: string }
  | { action: "sync-profile"; linkId: string };
