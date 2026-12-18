"use client";

import { useState, type ReactNode } from "react";

import { ADMIN_CONTROL, adminBtn, adminTag, type AdminTagColor } from "@/features/admin/components/ui/adminStyles";
import { AdminField, AdminInitials } from "@/features/admin/components/ui/design";
import {
  AdminDecisionBar,
  AdminGoldNote,
  AdminProps,
  AdminReviewCard,
} from "@/features/admin/components/ui/queue";
import type { AdminParentLeave } from "@/features/admin/hooks/useParentLeaves";
import { formatLeaveDay, formatLeaveRange } from "@/features/admin/utils/leaveDates";

interface Props {
  request: AdminParentLeave;
  open: boolean;
  onToggle: () => void;
  /** "Waiting N days" tag from the queue (pending list only). */
  waitingTag?: ReactNode;
  /** True while this request's decision is being saved. */
  busy: boolean;
  /** `override` is true when approving despite classes that can't fit in 45 days. */
  onApprove: (id: string, override?: boolean) => void;
  onReject: (id: string, reason?: string) => void;
}

const STATUS: Record<AdminParentLeave["status"], { label: string; color: AdminTagColor }> = {
  PENDING: { label: "Pending", color: "amber" },
  APPROVED: { label: "Approved", color: "green" },
  REJECTED: { label: "Rejected", color: "red" },
  CANCELLED: { label: "Withdrawn", color: "gray" },
};

function plural(n: number, one: string, many: string) {
  return `${n} ${n === 1 ? one : many}`;
}

/** One parent (student) leave request as a review card. */
export default function ParentLeaveCard({
  request,
  open,
  onToggle,
  waitingTag,
  busy,
  onApprove,
  onReject,
}: Props) {
  const [reason, setReason] = useState("");

  const parentName =
    request.parent.visibleName?.trim() || `${request.parent.firstName} ${request.parent.lastName}`.trim();
  const studentName = request.student.visibleName?.trim() || request.student.firstName;
  const pending = request.status === "PENDING";
  const status = STATUS[request.status] ?? STATUS.CANCELLED;
  const impact = request.impact;
  const needsOverride = pending && (impact?.excused ?? 0) > 0;

  return (
    <AdminReviewCard
      id={`parent-leave-${request.id}`}
      open={open}
      onToggle={onToggle}
      lead={<AdminInitials name={parentName} />}
      title={`${studentName} (student)`}
      meta={`Parent: ${parentName} · ${request.parent.email}`}
      keyLabel="Leave"
      keyValue={formatLeaveRange(request.startDate, request.endDate)}
      tags={
        <>
          {waitingTag}
          {request.isEmergency && <span className={adminTag("red")}>Emergency</span>}
          <span className={adminTag(status.color)}>{status.label}</span>
        </>
      }
      footer={
        pending ? (
          <>
            <AdminField
              id={`parent-leave-reject-${request.id}`}
              label="Reason for rejecting"
              optional
              className="max-w-[360px] flex-[1_1_220px]"
            >
              <input
                id={`parent-leave-reject-${request.id}`}
                type="text"
                value={reason}
                maxLength={500}
                disabled={busy}
                onChange={(event) => setReason(event.target.value)}
                className={ADMIN_CONTROL}
              />
            </AdminField>

            <AdminDecisionBar>
              <button
                type="button"
                disabled={busy}
                onClick={() => onReject(request.id, reason.trim() || undefined)}
                className={adminBtn("dtx")}
              >
                Reject
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => onApprove(request.id, needsOverride)}
                className={adminBtn("pri")}
              >
                {busy ? "Saving…" : needsOverride ? "Override and approve" : "Approve leave"}
              </button>
            </AdminDecisionBar>
          </>
        ) : undefined
      }
    >
      <AdminProps
        items={[
          { label: "Student", value: studentName },
          {
            label: "Leave dates",
            value: `${formatLeaveDay(request.startDate)} – ${formatLeaveDay(request.endDate)}`,
            wide: true,
          },
          { label: "Reason", value: request.reason, wide: true },
          ...(!pending && request.adminNote
            ? [{ label: "Your note", value: request.adminNote, wide: true }]
            : []),
        ]}
      />

      {pending && impact && (
        <AdminGoldNote title="If approved">
          {plural(impact.moving, "class", "classes")} will move to {impact.moving === 1 ? "a new slot" : "new slots"}
          {impact.holding > 0 && (
            <>
              ; <b>{impact.holding}</b> will stay pending until the parent picks a new date
            </>
          )}
          {impact.excused > 0 && (
            <>
              ; <b>{impact.excused}</b> will be excused (no free slot in the 45-day window, a make-up is looked
              for after the leave)
            </>
          )}
          . Group classes and classes under 4 hours away don&apos;t move.
          {needsOverride && (
            <>
              {" "}
              Approving needs your override because {plural(impact.excused, "class", "classes")} can&apos;t fit
              inside the 45-day window.
            </>
          )}
        </AdminGoldNote>
      )}

      {pending && !impact && (
        <p className="text-[13px] text-pd-ink3">
          Couldn&apos;t work out the affected classes right now. Refresh to try again.
        </p>
      )}
    </AdminReviewCard>
  );
}
