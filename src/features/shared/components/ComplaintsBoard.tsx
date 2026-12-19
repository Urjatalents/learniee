"use client";

import { useState } from "react";

import { useAdminComplaints } from "@/features/admin/hooks/useComplaints";
import { ADMIN_CARD, ADMIN_CONTROL, adminBtn, adminTag, type AdminTagColor } from "@/features/admin/components/ui/adminStyles";
import {
  AdminEmptyState,
  AdminErrorNote,
  AdminField,
  AdminHead,
  AdminLoadingState,
  AdminPillTabs,
  AdminStack,
} from "@/features/admin/components/ui/design";
import PdDialog from "@/features/shared/components/PdDialog";
import {
  COMPLAINT_DEPARTMENT_LABELS,
  COMPLAINT_DEPARTMENTS,
  type ComplaintDepartmentValue,
} from "@/features/shared/utils/complaintDepartment";

function formatDate(value: string | Date | null | undefined) {
  if (!value) return "—";

  return new Date(value).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

const STATUS_TONE: Record<string, AdminTagColor> = {
  OPEN: "amber",
  IN_PROGRESS: "violet",
  RESOLVED: "green",
  CLOSED: "gray",
};

const STATUS_LABEL: Record<string, string> = {
  OPEN: "Open",
  IN_PROGRESS: "In progress",
  RESOLVED: "Resolved",
  CLOSED: "Closed",
};

type PendingAction = {
  complaintId: string;
  action: "RESOLVE" | "CLOSE";
  subject: string;
};

interface ComplaintsBoardProps {
  /** Complaints API base, e.g. "/api/staff/complaints". */
  apiBase: string;
  /** Set for department staff: hides the department filter (their API is already scoped). */
  lockedDepartment?: ComplaintDepartmentValue;
  heading?: string;
}

type View = "open" | "all";

/**
 * Shared complaints list + actions for the department staff dashboards
 * (HR / IT), rendered inside `StaffShell`. Scoping is enforced by
 * the API; `lockedDepartment` only tweaks the UI.
 */
export default function ComplaintsBoard({
  apiBase,
  lockedDepartment,
  heading = "Complaints",
}: ComplaintsBoardProps) {
  const { complaints, loading, error, markInProgress, resolve, close } =
    useAdminComplaints(apiBase);
  const [view, setView] = useState<View>("open");
  const [departmentFilter, setDepartmentFilter] = useState<ComplaintDepartmentValue | "ALL">("ALL");
  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null);
  const [noteDraft, setNoteDraft] = useState("");

  function closeModal() {
    setPendingAction(null);
    setNoteDraft("");
  }

  function confirmAction() {
    if (!pendingAction) return;

    const note = noteDraft.trim() || undefined;

    if (pendingAction.action === "RESOLVE") {
      resolve(pendingAction.complaintId, note);
    } else {
      close(pendingAction.complaintId, note);
    }

    closeModal();
  }

  const byStatus =
    view === "all"
      ? complaints
      : complaints.filter((c) => c.status === "OPEN" || c.status === "IN_PROGRESS");
  const visible =
    departmentFilter === "ALL" ? byStatus : byStatus.filter((c) => c.department === departmentFilter);
  const openCount = complaints.filter((c) => c.status === "OPEN").length;
  const isResolve = pendingAction?.action === "RESOLVE";

  return (
    <AdminStack>
      <AdminHead
        title={heading}
        description={`${openCount} open complaint${openCount === 1 ? "" : "s"} waiting on you.`}
      />

      <div className="flex flex-wrap items-center justify-between gap-4">
        <AdminPillTabs
          label="Complaint history"
          value={view}
          onChange={setView}
          tabs={[
            { value: "open", label: "Open", count: openCount },
            { value: "all", label: "All history" },
          ]}
        />

        {!lockedDepartment && (
          <select
            value={departmentFilter}
            onChange={(e) => setDepartmentFilter(e.target.value as ComplaintDepartmentValue | "ALL")}
            className={`${ADMIN_CONTROL} !h-11 !w-auto font-semibold`}
            aria-label="Filter by department"
          >
            <option value="ALL">All departments</option>
            {COMPLAINT_DEPARTMENTS.map((d) => (
              <option key={d.value} value={d.value}>
                {d.label}
              </option>
            ))}
          </select>
        )}
      </div>

      <AdminErrorNote>{error}</AdminErrorNote>

      {loading ? (
        <AdminLoadingState message="Loading complaints…" />
      ) : visible.length === 0 ? (
        <AdminEmptyState
          message={view === "all" ? "No complaints yet." : "Nothing waiting on your response."}
        />
      ) : (
        <div className="flex flex-col gap-4">
          {visible.map((c) => (
            <article
              key={c.id}
              className={`${ADMIN_CARD} flex flex-wrap items-start justify-between gap-4 p-5 sm:p-6`}
            >
              <div className="flex min-w-0 flex-1 basis-80 flex-col gap-1">
                <span className="text-xs font-bold uppercase tracking-[0.06em] text-pd-ink3">
                  {c.raiserRole}
                  {!lockedDepartment && c.department && (
                    <span className="ml-2 text-pd-brand-d">→ {COMPLAINT_DEPARTMENT_LABELS[c.department]}</span>
                  )}
                </span>
                <span className="font-heading text-[19px] font-semibold">{c.raiserName || "Unknown"}</span>
                {c.raiserEmail && <span className="text-[13px] text-pd-ink3">{c.raiserEmail}</span>}
                <span className="mt-2 text-[15px] font-semibold">{c.subject}</span>
                <span className="whitespace-pre-line text-pd-ink2">{c.description}</span>
                <span className="text-[13px] text-pd-ink3">Raised {formatDate(c.createdAt)}</span>
                {c.adminNote && <span className="text-[13px] text-pd-ink3">Your note: {c.adminNote}</span>}
              </div>

              <div className="flex flex-col items-end gap-3">
                <span className={adminTag(STATUS_TONE[c.status] ?? "gray")}>
                  {STATUS_LABEL[c.status] ?? c.status}
                </span>

                {(c.status === "OPEN" || c.status === "IN_PROGRESS") && (
                  <div className="flex flex-wrap justify-end gap-2">
                    {c.status === "OPEN" && (
                      <button type="button" onClick={() => markInProgress(c.id)} className={adminBtn("out", "sm")}>
                        Mark in progress
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        setPendingAction({ complaintId: c.id, action: "RESOLVE", subject: c.subject })
                      }
                      className={adminBtn("pri", "sm")}
                    >
                      Resolve
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setPendingAction({ complaintId: c.id, action: "CLOSE", subject: c.subject })
                      }
                      className={adminBtn("out", "sm")}
                    >
                      Close
                    </button>
                  </div>
                )}
              </div>
            </article>
          ))}
        </div>
      )}

      {pendingAction && (
        <PdDialog
          title={`${isResolve ? "Resolve" : "Close"} complaint`}
          onClose={closeModal}
          footer={
            <>
              <button type="button" onClick={closeModal} className={adminBtn("sec")}>
                Cancel
              </button>
              <button type="button" onClick={confirmAction} className={adminBtn("pri")}>
                {isResolve ? "Resolve" : "Close"}
              </button>
            </>
          }
        >
          <p className="text-pd-ink3">“{pendingAction.subject}”</p>
          <AdminField id="complaint-note" label="Note for the raiser" optional>
            <textarea
              id="complaint-note"
              autoFocus
              value={noteDraft}
              onChange={(e) => setNoteDraft(e.target.value)}
              placeholder="Let them know what happened"
              rows={3}
              maxLength={500}
              className={`${ADMIN_CONTROL} !h-auto py-3`}
            />
          </AdminField>
        </PdDialog>
      )}
    </AdminStack>
  );
}
