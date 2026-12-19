"use client";

import { useState } from "react";

import { Modal } from "@/components/ui/modal";
import { ADMIN_CONTROL, ADMIN_FOCUS, adminBtn, adminTag } from "@/features/admin/components/ui/adminStyles";
import {
  AdminDataTable,
  AdminErrorNote,
  AdminField,
  AdminHead,
  AdminLoadingState,
  AdminPerson,
  AdminSearchBox,
  AdminStack,
} from "@/features/admin/components/ui/design";
import {
  useAccountAccess,
  type ManagedAccount,
} from "@/features/shared/hooks/useAccountAccess";

const ROLE_LABELS: Record<ManagedAccount["role"], string> = {
  parent: "Parent",
  teacher: "Teacher",
  accounts: "Accounts",
  hr: "HR",
  it: "IT",
  admin: "Admin",
};

interface AccountAccessManagerProps {
  heading: string;
  subheading: string;
  apiBasePath: string;
}

/**
 * "Password manager" screen for IT (/it/account-access, Teacher/Parent
 * only), rendered inside `StaffShell`. The server enforces the actual scope. See accountAccess.service.ts.
 */
export default function AccountAccessManager({
  heading,
  subheading,
  apiBasePath,
}: AccountAccessManagerProps) {
  const {
    accounts,
    loading,
    loadError,
    search,
    setSearch,
    target,
    openTarget,
    closeTarget,
    saving,
    formError,
    successMessage,
    submit,
  } = useAccountAccess(apiBasePath);

  return (
    <AdminStack>
      <AdminHead title={heading} description={subheading} />

      <AdminSearchBox value={search} onChange={setSearch} placeholder="Search by name, email or role" />

      <AdminErrorNote>{loadError}</AdminErrorNote>

      {loading ? (
        <AdminLoadingState message="Loading accounts…" />
      ) : accounts.length === 0 ? (
        <AdminLoadingState message="No accounts match." />
      ) : (
        <AdminDataTable
          rows={accounts}
          rowKey={(a) => `${a.role}-${a.id}`}
          columns={[
            {
              label: "Name",
              block: true,
              render: (a) => (
                <AdminPerson name={`${a.firstName} ${a.lastName}`.trim() || a.email} meta={a.email} />
              ),
            },
            {
              label: "Role",
              render: (a) => <span className={adminTag("violet")}>{ROLE_LABELS[a.role]}</span>,
            },
            { label: "Phone", render: (a) => a.phone || "—" },
            {
              label: "Action",
              right: true,
              block: true,
              render: (a) => {
                const name = `${a.firstName} ${a.lastName}`.trim();

                return (
                  <button
                    type="button"
                    onClick={() => openTarget(a)}
                    aria-label={`Manage access for ${name || a.email}`}
                    className={adminBtn("pri", "sm")}
                  >
                    Manage access
                  </button>
                );
              },
            },
          ]}
        />
      )}

      {target && (
        <AccountAccessModal
          account={target}
          saving={saving}
          formError={formError}
          successMessage={successMessage}
          onClose={closeTarget}
          onSubmit={submit}
        />
      )}
    </AdminStack>
  );
}

function AccountAccessModal({
  account,
  saving,
  formError,
  successMessage,
  onClose,
  onSubmit,
}: {
  account: ManagedAccount;
  saving: boolean;
  formError: string | null;
  successMessage: string | null;
  onClose: () => void;
  onSubmit: (input: {
    newPassword?: string;
    passwordPermanent?: boolean;
    newEmail?: string;
    newPhone?: string;
  }) => void;
}) {
  const [resetPassword, setResetPassword] = useState(false);
  const [newPassword, setNewPassword] = useState("");
  const [passwordMode, setPasswordMode] = useState<"permanent" | "temporary">("temporary");
  const [newEmail, setNewEmail] = useState("");
  const [newPhone, setNewPhone] = useState("");

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();

    if (resetPassword && newPassword.length < 8) {
      return; // the inline hint below covers this; nothing to submit
    }

    onSubmit({
      newPassword: resetPassword ? newPassword : undefined,
      passwordPermanent: resetPassword ? passwordMode === "permanent" : undefined,
      newEmail: newEmail.trim() || undefined,
      newPhone: newPhone.trim() || undefined,
    });
  }

  return (
    // Shared Modal (side panel): Escape closes it, focus is trapped, and the panel slides in instead of popping.
    <Modal
      variant="right"
      label="Manage access"
      onClose={onClose}
      backdropClassName="bg-[rgba(28,24,51,0.5)]"
      panelClassName="max-w-md bg-white text-pd-ink shadow-xl"
    >
      <div className="sticky top-0 flex items-center justify-between border-b border-pd-line bg-white px-6 py-4">
        <h2 className="font-heading text-xl font-semibold">
          Manage access: {account.firstName} {account.lastName}
        </h2>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className={`grid size-11 place-items-center rounded-[10px] text-2xl leading-none text-pd-ink2 hover:bg-pd-b50 hover:text-pd-brand ${ADMIN_FOCUS}`}
        >
          ×
        </button>
      </div>

      <form onSubmit={handleSubmit} className="flex flex-col gap-6 p-6">
        <AdminErrorNote>{formError}</AdminErrorNote>
        {successMessage && (
          <div
            role="status"
            className="rounded-xl border border-pd-green/30 bg-pd-green-bg px-4 py-3 text-[14px] font-semibold text-pd-green"
          >
            {successMessage}
          </div>
        )}

        <section className="flex flex-col gap-3">
          <label className="flex min-h-11 items-center gap-2.5 text-[14px] font-semibold">
            <input
              type="checkbox"
              checked={resetPassword}
              onChange={(e) => setResetPassword(e.target.checked)}
              className="size-5 accent-pd-brand"
            />
            Reset password
          </label>

          {resetPassword && (
            <div className="flex flex-col gap-3 pl-1">
              <AdminField id="aa-password" label="New password">
                <input
                  id="aa-password"
                  type="text"
                  placeholder="At least 8 characters"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className={ADMIN_CONTROL}
                />
                {newPassword.length > 0 && newPassword.length < 8 && (
                  <p className="text-[13px] font-semibold text-pd-red">Must be at least 8 characters.</p>
                )}
              </AdminField>

              <div className="flex flex-col gap-1 text-[14px]">
                <label className="flex min-h-11 items-center gap-2.5">
                  <input
                    type="radio"
                    name="passwordMode"
                    checked={passwordMode === "temporary"}
                    onChange={() => setPasswordMode("temporary")}
                    className="accent-pd-brand"
                  />
                  Temporary, must be reset on next login
                </label>
                <label className="flex min-h-11 items-center gap-2.5">
                  <input
                    type="radio"
                    name="passwordMode"
                    checked={passwordMode === "permanent"}
                    onChange={() => setPasswordMode("permanent")}
                    className="accent-pd-brand"
                  />
                  Permanent
                </label>
              </div>
            </div>
          )}
        </section>

        <section className="flex flex-col gap-3">
          <h3 className="font-heading text-[17px] font-semibold">Contact details</h3>
          <AdminField id="aa-email" label="New email" hint={`Leave blank to keep ${account.email}`}>
            <input
              id="aa-email"
              type="email"
              value={newEmail}
              onChange={(e) => setNewEmail(e.target.value)}
              className={ADMIN_CONTROL}
            />
          </AdminField>
          {account.role !== "admin" && (
            <AdminField id="aa-phone" label="New phone" hint={`Leave blank to keep ${account.phone || "unset"}`}>
              <input
                id="aa-phone"
                type="tel"
                placeholder="+91XXXXXXXXXX"
                value={newPhone}
                onChange={(e) => setNewPhone(e.target.value)}
                className={ADMIN_CONTROL}
              />
            </AdminField>
          )}
        </section>

        <button type="submit" disabled={saving} className={`${adminBtn("pri")} w-full`}>
          {saving ? "Saving…" : "Save changes"}
        </button>
      </form>
    </Modal>
  );
}
