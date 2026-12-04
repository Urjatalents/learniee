"use client";

import { useState, type ReactNode } from "react";

import { rowTitle, ISSUE_LABEL } from "@/features/admin/components/PhoneLinksTable";
import { ADMIN_CONTROL, adminBtn, adminTag, cx } from "@/features/admin/components/ui/adminStyles";
import { AdminErrorNote, AdminField } from "@/features/admin/components/ui/design";
import type { PhoneLinkAction, PhoneLinkRow } from "@/features/admin/types/phoneLinks";
import PdDialog from "@/features/shared/components/PdDialog";

type Mode = "menu" | "link" | "move" | "unlink" | "verify";

interface Props {
  row: PhoneLinkRow;
  /** Accounts with no link yet: the targets for "Move this number". */
  unlinkedAccounts: PhoneLinkRow[];
  onClose: () => void;
  /** Resolves with an error message, or null when saved. */
  onRun: (input: PhoneLinkAction) => Promise<string | null>;
}

/**
 * One dialog for everything Admin can correct on a line: see the facts and
 * problems, then fix the link, move the number to another account, change
 * its verified state, or remove it. Changes are logged by the server and
 * only touch the database link / profile phone (not Cognito).
 * Mount it only while open.
 */
export default function PhoneLinkDialog({ row, unlinkedAccounts, onClose, onRun }: Props) {
  const [mode, setMode] = useState<Mode>("menu");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [phone, setPhone] = useState(row.account?.profilePhone ?? "");
  const [syncProfile, setSyncProfile] = useState(false);
  const [targetKey, setTargetKey] = useState("");

  const has = (code: string) => row.issues.some((i) => i.code === code);
  const canRepair = Boolean(row.linkId && row.account && (has("EMAIL_MISMATCH") || has("ROLE_MISMATCH") || has("NOT_CONFIRMED")));
  const canSync = Boolean(row.linkId && row.account && has("PHONE_MISMATCH"));

  async function go(input: PhoneLinkAction) {
    setBusy(true);
    setError("");
    const message = await onRun(input);
    if (message) {
      setError(message);
      setBusy(false);

      return;
    }
    onClose();
  }

  function submitLink() {
    if (!row.account) return;
    void go({
      action: "link",
      role: row.account.role,
      accountId: row.account.id,
      phone,
      syncProfile,
    });
  }

  function submitMove() {
    const target = unlinkedAccounts.find((a) => a.key === targetKey)?.account;
    if (!row.linkId || !target) {
      setError("Choose the account to move the number to.");

      return;
    }
    void go({ action: "move", linkId: row.linkId, role: target.role, accountId: target.id });
  }

  const backBtn = (
    <button type="button" onClick={() => { setMode("menu"); setError(""); }} disabled={busy} className={adminBtn("sec")}>
      Back
    </button>
  );

  let footer = (
    <button type="button" onClick={onClose} className={adminBtn("sec")}>
      Close
    </button>
  );
  let body: ReactNode;

  if (mode === "link" && row.account) {
    footer = (
      <>
        {backBtn}
        <button type="button" onClick={submitLink} disabled={busy} className={adminBtn("pri")}>
          {busy ? "Saving…" : "Link number"}
        </button>
      </>
    );
    body = (
      <>
        <p>
          Link a number to {rowTitle(row)} so it is held by this account only. It will not be able to
          log in by phone until it is marked verified.
        </p>
        <AdminField id="pl-phone" label="Phone number" hint="With country code, e.g. +919876543210.">
          <input
            id="pl-phone"
            type="tel"
            value={phone}
            disabled={busy}
            onChange={(e) => setPhone(e.target.value)}
            className={ADMIN_CONTROL}
          />
        </AdminField>
        <label className="flex items-center gap-2 text-[14px] font-semibold">
          <input
            type="checkbox"
            checked={syncProfile}
            disabled={busy}
            onChange={(e) => setSyncProfile(e.target.checked)}
            className="size-[18px] accent-pd-brand"
          />
          Also set this as the phone on the profile
        </label>
      </>
    );
  } else if (mode === "move") {
    footer = (
      <>
        {backBtn}
        <button type="button" onClick={submitMove} disabled={busy} className={adminBtn("pri")}>
          {busy ? "Moving…" : "Move number"}
        </button>
      </>
    );
    body = (
      <>
        <p>
          Move {row.linkedPhone} from {row.linkedEmail} to another account. The number becomes
          not verified, so the new owner must be verified before logging in by phone.
        </p>
        <AdminField id="pl-target" label="Move to" hint="Only accounts with no linked number are listed.">
          <select
            id="pl-target"
            value={targetKey}
            disabled={busy}
            onChange={(e) => setTargetKey(e.target.value)}
            className={ADMIN_CONTROL}
          >
            <option value="">Choose an account…</option>
            {unlinkedAccounts.map((a) => (
              <option key={a.key} value={a.key}>
                {a.account?.name} · {a.account?.role} · {a.account?.email}
              </option>
            ))}
          </select>
        </AdminField>
      </>
    );
  } else if (mode === "unlink" && row.linkId) {
    footer = (
      <>
        {backBtn}
        <button
          type="button"
          onClick={() => void go({ action: "unlink", linkId: row.linkId! })}
          disabled={busy}
          className={adminBtn("dng")}
        >
          {busy ? "Removing…" : "Remove link"}
        </button>
      </>
    );
    body = (
      <p>
        Remove the link between {row.linkedPhone} and {row.linkedEmail}? The number is freed and
        can be used by any account. The account keeps its profile phone, but cannot log in by this
        number until it is linked again.
      </p>
    );
  } else if (mode === "verify" && row.linkId) {
    const next = !row.verified;
    footer = (
      <>
        {backBtn}
        <button
          type="button"
          onClick={() => void go({ action: "set-verified", linkId: row.linkId!, verified: next })}
          disabled={busy}
          className={adminBtn(next ? "pri" : "dng")}
        >
          {busy ? "Saving…" : next ? "Mark verified" : "Mark not verified"}
        </button>
      </>
    );
    body = next ? (
      <p>
        Mark {row.linkedPhone} as verified without an SMS code? Anyone with this number and the
        account&apos;s password can then log in by phone. Only do this once you have confirmed the number
        belongs to the account holder.
      </p>
    ) : (
      <p>Mark {row.linkedPhone} as not verified? It can no longer be used to log in until verified again.</p>
    );
  } else {
    body = (
      <>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-[14px]">
          <dt className="text-pd-ink3">Account</dt>
          <dd className="font-semibold">{rowTitle(row)}{row.account ? ` (${row.account.role})` : ""}</dd>
          <dt className="text-pd-ink3">Account email</dt>
          <dd className="break-all">{row.account?.email ?? "—"}</dd>
          <dt className="text-pd-ink3">Profile phone</dt>
          <dd>{row.account?.profilePhone || "—"}</dd>
          <dt className="text-pd-ink3">Login phone</dt>
          <dd>{row.linkedPhone ?? "Not linked"}</dd>
          <dt className="text-pd-ink3">Login email</dt>
          <dd className="break-all">{row.linkedEmail ?? "—"}</dd>
        </dl>

        {row.issues.length > 0 && (
          <ul className="flex flex-col gap-2">
            {row.issues.map((i) => (
              <li key={i.code} className="flex items-start gap-2 text-[13px]">
                <span className={adminTag(i.severity === "problem" ? "red" : "gray")}>{ISSUE_LABEL[i.code]}</span>
                <span>{i.message}</span>
              </li>
            ))}
          </ul>
        )}

        <div className={cx("flex flex-wrap gap-2")}>
          {!row.linkId && row.account && (
            <button type="button" onClick={() => setMode("link")} className={adminBtn("pri", "sm")}>
              Link a number
            </button>
          )}
          {canRepair && (
            <button
              type="button"
              onClick={() => void go({ action: "repair", linkId: row.linkId! })}
              disabled={busy}
              className={adminBtn("pri", "sm")}
            >
              Fix link to match account
            </button>
          )}
          {canSync && (
            <button
              type="button"
              onClick={() => void go({ action: "sync-profile", linkId: row.linkId! })}
              disabled={busy}
              className={adminBtn("out", "sm")}
            >
              Set profile phone to {row.linkedPhone}
            </button>
          )}
          {row.linkId && row.account && (
            <button type="button" onClick={() => setMode("verify")} className={adminBtn("out", "sm")}>
              {row.verified ? "Mark not verified" : "Mark verified"}
            </button>
          )}
          {row.linkId && (
            <button type="button" onClick={() => setMode("move")} className={adminBtn("out", "sm")}>
              Move to another account
            </button>
          )}
          {row.linkId && (
            <button type="button" onClick={() => setMode("unlink")} className={adminBtn("dtx", "sm")}>
              Remove link
            </button>
          )}
        </div>
        <p className="text-xs text-pd-ink3">
          These changes update the phone link in the database only (not the Cognito login). To change an
          account&apos;s actual email or phone, use Account access. Every change is logged.
        </p>
      </>
    );
  }

  return (
    <PdDialog title="Manage phone link" onClose={busy ? () => {} : onClose} footer={footer}>
      <AdminErrorNote>{error}</AdminErrorNote>
      {body}
    </PdDialog>
  );
}
