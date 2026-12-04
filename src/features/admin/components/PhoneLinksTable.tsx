"use client";

import { adminBtn, adminTag } from "@/features/admin/components/ui/adminStyles";
import {
  AdminDataTable,
  AdminEmptyState,
  AdminPerson,
} from "@/features/admin/components/ui/design";
import type { PhoneLinkRow } from "@/features/admin/types/phoneLinks";

interface PhoneLinksTableProps {
  rows: PhoneLinkRow[];
  onManage: (row: PhoneLinkRow) => void;
}

/** Name of the account, or the email of an orphan link. */
export const rowTitle = (r: PhoneLinkRow) => r.account?.name ?? r.linkedEmail ?? "Unknown account";

/**
 * Phone & email links table. Columns: Account, Role, Login phone, Login email
 * (what phone login looks up), Status (problems found), Manage. Built on the
 * shared `AdminDataTable`, so it turns into stacked cards on phones.
 */
export default function PhoneLinksTable({ rows, onManage }: PhoneLinksTableProps) {
  if (rows.length === 0) {
    return <AdminEmptyState title="Nothing here" message="No account matches this view or search." />;
  }

  return (
    <AdminDataTable
      wide
      rows={rows}
      rowKey={(r) => r.key}
      columns={[
        {
          label: "Account",
          block: true,
          render: (r) => (
            <AdminPerson
              name={rowTitle(r)}
              meta={r.account ? r.account.email : "No account found"}
            />
          ),
        },
        {
          label: "Role",
          render: (r) => {
            const role = r.account?.role ?? r.linkedRole;

            return role ? <span className={adminTag("violet")}>{role}</span> : <span>—</span>;
          },
        },
        {
          label: "Login phone",
          render: (r) =>
            r.linkId ? (
              <div className="flex flex-col items-start gap-1 max-[719px]:items-end">
                <span className="font-semibold">{r.linkedPhone}</span>
                <span className={adminTag(r.verified && r.confirmedAt ? "green" : "amber")}>
                  {r.verified && r.confirmedAt ? "Verified" : "Not verified"}
                </span>
              </div>
            ) : (
              <span className="text-pd-ink3">Not linked</span>
            ),
        },
        {
          label: "Profile phone",
          render: (r) => <span>{r.account?.profilePhone || "—"}</span>,
        },
        {
          label: "Login email",
          render: (r) => <span className="break-all">{r.linkedEmail ?? "—"}</span>,
        },
        {
          label: "Status",
          render: (r) => {
            const problems = r.issues.filter((i) => i.severity === "problem");

            return problems.length === 0 ? (
              <span className={adminTag("green")}>OK</span>
            ) : (
              <div className="flex flex-col items-start gap-1 max-[719px]:items-end">
                {problems.map((i) => (
                  <span key={i.code} className={adminTag("red")} title={i.message}>
                    {ISSUE_LABEL[i.code]}
                  </span>
                ))}
              </div>
            );
          },
        },
        {
          label: "Action",
          right: true,
          block: true,
          render: (r) => (
            <button
              type="button"
              onClick={() => onManage(r)}
              aria-label={`Manage phone link for ${rowTitle(r)}`}
              className={adminBtn("out", "sm")}
            >
              Manage
            </button>
          ),
        },
      ]}
    />
  );
}

export const ISSUE_LABEL: Record<PhoneLinkRow["issues"][number]["code"], string> = {
  NO_ACCOUNT: "No account",
  UNLINKED: "Not linked",
  NO_PHONE: "No phone",
  EMAIL_MISMATCH: "Email mismatch",
  ROLE_MISMATCH: "Role mismatch",
  PHONE_MISMATCH: "Phone mismatch",
  INVALID_PROFILE_PHONE: "Invalid phone",
  SHARED_NUMBER: "Number shared",
  SHARED_EMAIL: "Email shared",
  NOT_CONFIRMED: "Not confirmed",
  NOT_VERIFIED: "Not verified",
};
