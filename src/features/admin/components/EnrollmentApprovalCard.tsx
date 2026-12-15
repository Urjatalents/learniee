"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { MessageCircle } from "lucide-react";

import AdminEnrollmentDetailsDialog from "@/features/admin/components/EnrollmentDetailsDialog";
import type { AdminEnrollment } from "@/features/admin/hooks/useEnrollments";
import { ADMIN_CARD, ADMIN_CONTROL, adminBtn, adminTag } from "@/features/admin/components/ui/adminStyles";
import { AdminField } from "@/features/admin/components/ui/design";
import PdDialog from "@/features/shared/components/PdDialog";
import { isGroupType } from "@/features/courses/utils/groupClass";
import { hasDateTimeChanged } from "@/features/shared/utils/dateTimeChange";

interface Props {
  enrollment: AdminEnrollment;
  /** "Waiting N days" tag from the queue. */
  waitingTag?: ReactNode;
  /** True while this enrollment's decision is being saved. */
  busy: boolean;
  onApprove: (id: string) => void;
  onReject: (id: string, reason?: string) => void;
}

function displayName(p: { firstName: string; lastName: string; visibleName?: string | null }) {
  return p.visibleName?.trim() || `${p.firstName} ${p.lastName}`.trim();
}

export function formatRupees(value: string | number): string {
  const amount = Number(value);

  return Number.isFinite(amount) ? `₹${amount.toLocaleString("en-IN")}` : "-";
}

/**
 * One enrollment waiting for the final Admin approval, as a compact row.
 * Everything else (class dates, child, notes) is behind "Details".
 */
export default function EnrollmentApprovalCard({ enrollment, waitingTag, busy, onApprove, onReject }: Props) {
  const [dialog, setDialog] = useState<"details" | "reject" | null>(null);
  const [reason, setReason] = useState("");

  const parent = displayName(enrollment.parent);
  const teacher = displayName(enrollment.teacher);
  const child = enrollment.student.visibleName || enrollment.student.firstName;
  const changed = hasDateTimeChanged(enrollment) && !!enrollment.changeOldStartDate;
  const isGroup = isGroupType(enrollment.course.type);

  return (
    <article
      id={`enrollment-${enrollment.id}`}
      className={`${ADMIN_CARD} flex scroll-mt-24 flex-wrap items-center gap-x-4 gap-y-3 px-4 py-3`}
    >
      <div className="min-w-0 flex-1 basis-[260px]">
        <h2 className="truncate font-heading text-[15px] font-semibold leading-tight">
          {enrollment.course.courseTitle ?? "Untitled course"}
        </h2>
        <p className="mt-0.5 truncate text-[12.5px] text-pd-ink3">
          Parent {parent} · Teacher {teacher} · Child {child}
        </p>
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          {waitingTag}
          {isGroup && <span className={adminTag("violet")}>Group class</span>}
          {changed && <span className={adminTag("amber")}>Date/time changed</span>}
          {enrollment.pricingChangedAfterPayment && <span className={adminTag("red")}>Amounts differ</span>}
          <span className={adminTag("amber")}>Enrollment pending</span>
        </div>
      </div>

      <div className="shrink-0 text-right">
        <small className="block text-[11px] font-semibold text-pd-ink3">Total paid</small>
        <b className="font-heading text-[15px] font-semibold text-pd-brand-d">{formatRupees(enrollment.amountPaid)}</b>
      </div>

      <div className="flex shrink-0 flex-wrap items-center gap-2">
        <button type="button" className={adminBtn("out", "sm")} onClick={() => setDialog("details")}>
          Details
        </button>
        {enrollment.chatRoom && (
          <Link
            href={`/admin/chat/${enrollment.chatRoom.id}`}
            aria-label="View conversation"
            title="View conversation"
            className={adminBtn("out", "sm")}
          >
            <MessageCircle size={16} aria-hidden="true" />
          </Link>
        )}
        <button type="button" disabled={busy} onClick={() => setDialog("reject")} className={adminBtn("dtx", "sm")}>
          Reject
        </button>
        <button type="button" disabled={busy} onClick={() => onApprove(enrollment.id)} className={adminBtn("pri", "sm")}>
          {busy ? "Saving…" : "Approve"}
        </button>
      </div>

      {dialog === "details" && <AdminEnrollmentDetailsDialog enrollment={enrollment} onClose={() => setDialog(null)} />}

      {dialog === "reject" && (
        <PdDialog
          title="Reject this enrollment?"
          onClose={() => setDialog(null)}
          footer={
            <>
              <button type="button" className={adminBtn("out")} onClick={() => setDialog(null)}>
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                className={adminBtn("dng")}
                onClick={() => {
                  onReject(enrollment.id, reason.trim() || undefined);
                  setDialog(null);
                }}
              >
                Reject
              </button>
            </>
          }
        >
          <AdminField id={`reject-${enrollment.id}`} label="Reason for rejecting" optional>
            <input
              id={`reject-${enrollment.id}`}
              type="text"
              value={reason}
              maxLength={500}
              disabled={busy}
              onChange={(event) => setReason(event.target.value)}
              className={ADMIN_CONTROL}
            />
          </AdminField>
        </PdDialog>
      )}
    </article>
  );
}
