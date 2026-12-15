"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { MessageCircle } from "lucide-react";

import type { AdminEnrollment } from "@/features/admin/hooks/useEnrollments";
import { adminBtn } from "@/features/admin/components/ui/adminStyles";
import { AdminGoldNote } from "@/features/admin/components/ui/queue";
import EnrollmentDetailsView from "@/features/shared/components/EnrollmentDetailsView";
import PdDialog from "@/features/shared/components/PdDialog";
import { formatChangeDate, hasDateTimeChanged } from "@/features/shared/utils/dateTimeChange";
import { formatSchedule } from "@/features/shared/utils/weekdays";
import type { EnrollmentDetails } from "@/features/teacher/server/enrollmentDetails.service";

const name = (p: { firstName: string; lastName: string; visibleName?: string | null }) =>
  p.visibleName?.trim() || `${p.firstName} ${p.lastName}`.trim();

const rupees = (value: string | number) => {
  const n = Number(value);

  return Number.isFinite(n) ? `₹${n.toLocaleString("en-IN")}` : "-";
};

/** "Details" on an Admin enrollment approval: class dates, child, people and any change notes. */
export default function AdminEnrollmentDetailsDialog({
  enrollment,
  onClose,
}: {
  enrollment: AdminEnrollment;
  onClose: () => void;
}) {
  const [details, setDetails] = useState<EnrollmentDetails | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();

    async function load() {
      try {
        const res = await fetch(`/api/admin/enrollments/${enrollment.id}/details`, {
          cache: "no-store",
          signal: controller.signal,
        });
        const data = await res.json();

        if (!res.ok) throw new Error(data.error || "Failed to load the details.");

        setDetails(data.details);
      } catch (err) {
        if (controller.signal.aborted) return;
        console.error(err);
        setError("We couldn’t load the details. Close this and try again.");
      }
    }

    load();

    return () => controller.abort();
  }, [enrollment.id]);

  const changed = hasDateTimeChanged(enrollment) && !!enrollment.changeOldStartDate;

  return (
    <PdDialog
      title="Enrollment request"
      wide
      onClose={onClose}
      footer={
        <>
          {enrollment.chatRoom && (
            <Link href={`/admin/chat/${enrollment.chatRoom.id}`} className={adminBtn("out")}>
              <MessageCircle size={16} aria-hidden="true" />
              View conversation
            </Link>
          )}
          <button type="button" className={adminBtn("pri")} onClick={onClose}>
            Close
          </button>
        </>
      }
    >
      {error ? (
        <p role="alert" className="font-semibold text-pd-red">
          {error}
        </p>
      ) : !details ? (
        <p className="text-pd-ink3">Loading…</p>
      ) : (
        <>
          <EnrollmentDetailsView
            details={details}
            extraFacts={[
              { label: "Teacher", value: name(enrollment.teacher) },
              { label: "Parent email", value: enrollment.parent.email },
              { label: "Parent phone", value: enrollment.parent.phone },
              { label: "Total paid", value: rupees(enrollment.amountPaid) },
            ]}
          />

          {changed && enrollment.changeOldStartDate && (
            <AdminGoldNote title="Date/time changed">
              The teacher proposed a new date/time and the parent accepted.
              <br />
              <b>Old:</b> {formatChangeDate(enrollment.changeOldStartDate)} ·{" "}
              {formatSchedule(enrollment.changeOldScheduleDays, enrollment.changeOldScheduleTime)}
              {enrollment.changeOldSessionCount != null &&
                ` · ${enrollment.changeOldSessionCount} session${enrollment.changeOldSessionCount === 1 ? "" : "s"}`}
              <br />
              <b>New:</b> {formatChangeDate(enrollment.cycleStartDate)} ·{" "}
              {formatSchedule(enrollment.scheduleDays, enrollment.scheduleTime)} · {enrollment.sessionsPerMonth}{" "}
              session{enrollment.sessionsPerMonth === 1 ? "" : "s"}
            </AdminGoldNote>
          )}

          {enrollment.revisedByTeacher && (
            <AdminGoldNote title="Revised by the teacher">
              Teacher revised this enrollment before forwarding it. The parent has confirmed.
              {enrollment.revisionNote && (
                <>
                  {" "}
                  <b>Note:</b> {enrollment.revisionNote}
                </>
              )}
            </AdminGoldNote>
          )}

          {enrollment.pricingChangedAfterPayment && (
            <div
              role="alert"
              className="rounded-xl border border-[#efcdca] bg-pd-red-bg px-3.5 py-3 text-[14px] text-pd-red"
            >
              <b>Amounts do not match.</b> The revised total ({rupees(enrollment.totalAmount)}) differs from what
              was charged ({rupees(enrollment.amountPaid)}). No automatic charge or refund was made. Reconcile
              manually before approving.
            </div>
          )}
        </>
      )}
    </PdDialog>
  );
}
