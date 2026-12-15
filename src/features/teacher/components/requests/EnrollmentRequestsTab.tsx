"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { CheckCircle2 } from "lucide-react";

import {
  PD_BTN_DTXT_SM,
  PD_BTN_PRI_SM,
  PD_BTN_SEC_SM,
  PdEmpty,
  rupees,
} from "@/features/parent/components/courses/pdUi";
import { Tag } from "@/features/parent/components/home/HomeBits";
import { groupAllowsScheduleChange, isGroupType } from "@/features/courses/utils/groupClass";
import { buildCyclePlan, formatCycleRange, isStartDateInPast } from "@/features/shared/utils/cyclePlan";
import ScheduleChangeSummary from "@/features/shared/components/ScheduleChangeSummary";
import {
  formatDeadline,
  isDiscussionOpen,
  parentChangeDeadline,
  teacherChangeDeadline,
} from "@/features/shared/utils/dateTimeChange";
import { sessionLengthForCourse } from "@/features/shared/utils/sessionLength";
import { formatSchedule } from "@/features/shared/utils/weekdays";
import { ConfirmDialog, useNotice } from "@/features/teacher/components/my-classes/TeacherUi";
import { useTeacherEnrollments, type TeacherEnrollment } from "@/features/teacher/hooks/useEnrollments";
import { toDateKey, todayInPlatformTz } from "@/lib/platformTime";
import EnrollmentDetailsDialog from "./EnrollmentDetailsDialog";
import ProposeChangeDialog from "./ProposeChangeDialog";
import { RequestsError, RequestsSkeleton } from "./RequestsUi";

const PD_BTN_OUT_SM =
  "inline-flex h-[34px] items-center justify-center whitespace-nowrap rounded-[10px] border border-pd-line bg-white px-3 text-[13px] font-semibold text-pd-ink2 transition-colors hover:border-pd-brand hover:text-pd-brand";

/** Statuses where the enrollment is still waiting on someone (Teacher, Parent or Admin). */
const OPEN_STATUSES = new Set([
  "PENDING_TEACHER_APPROVAL",
  "PENDING_PARENT_RECONFIRMATION",
  "PENDING_ADMIN_APPROVAL",
]);

const fullName = (p: { firstName: string; lastName: string; visibleName?: string | null }) =>
  p.visibleName?.trim() || `${p.firstName} ${p.lastName}`.trim();

function Kv({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0 rounded-lg bg-pd-bg px-3 py-2">
      <small className="block text-[11px] font-bold text-pd-ink3">{label}</small>
      <b className="block truncate text-[13px] font-semibold text-pd-ink" title={value}>
        {value}
      </b>
    </div>
  );
}

function statusTag(status: string) {
  if (status === "PENDING_TEACHER_APPROVAL") return <Tag tone="amber">Awaiting your review</Tag>;
  if (status === "PENDING_PARENT_RECONFIRMATION") return <Tag tone="violet">Waiting for the parent</Tag>;

  return <Tag tone="violet">Sent to admin</Tag>;
}

function EnrollmentCard({
  e,
  onDetails,
  onApprove,
  onDiscuss,
  onPropose,
  onReject,
  onOpenChat,
}: {
  e: TeacherEnrollment;
  onDetails: () => void;
  onApprove: () => void;
  onDiscuss: () => void;
  onPropose: () => void;
  onReject: () => void;
  onOpenChat: () => void;
}) {
  const customKeys = (e.cycles?.[0]?.customDates ?? []).map((d) => d.slice(0, 10));
  const plan = !e.isLegacy
    ? buildCyclePlan(e.cycleStartDate.slice(0, 10), e.scheduleDays ?? [], e.planType ?? "MONTHLY", customKeys)
    : null;
  const startPassed = plan ? isStartDateInPast(plan.startDate, todayInPlatformTz()) : false;

  const review = e.status === "PENDING_TEACHER_APPROVAL";
  // A start date that has passed blocks the Admin step too, so the teacher may revise it.
  // A group with days, time and dates already fixed can only be approved or rejected.
  const fixedGroup = !groupAllowsScheduleChange(e.course);
  const canPropose = !fixedGroup && (review || (startPassed && e.status === "PENDING_ADMIN_APPROVAL"));
  const discussing = isDiscussionOpen(e);
  const teacherDeadline = teacherChangeDeadline(e);
  const parentDeadline = parentChangeDeadline(e);

  const cycle = plan
    ? `${e.sessionsPerMonth} session${e.sessionsPerMonth === 1 ? "" : "s"} · ${formatCycleRange(plan)}`
    : `${e.sessionsPerMonth} sessions/month · ${e.noOfMonths} month${e.noOfMonths === 1 ? "" : "s"}`;
  const schedule =
    customKeys.length > 0
      ? `${customKeys.length} picked dates · ${formatSchedule(e.scheduleDays, e.scheduleTime)}`
      : formatSchedule(e.scheduleDays, e.scheduleTime);

  return (
    <article id={`enrollment-${e.id}`} className="flex scroll-mt-24 flex-col gap-2.5 rounded-2xl border border-pd-line bg-white p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <b className="block truncate font-heading text-[15px] font-semibold text-pd-ink">
            {e.course.courseTitle ?? "Untitled course"}
          </b>
          <small className="text-[13px] text-pd-ink3">
            {fullName(e.parent)} · child: {e.student.visibleName || e.student.firstName}
          </small>
        </div>
        {statusTag(e.status)}
      </div>

      <dl className="grid grid-cols-1 gap-2 min-[560px]:grid-cols-3 [&_dd]:m-0 [&_dt]:m-0">
        <Kv label="Cycle" value={cycle} />
        <Kv label="Total paid" value={rupees(Number(e.amountPaid))} />
        <Kv label="Schedule" value={schedule} />
      </dl>

      {startPassed && (review || e.status === "PENDING_ADMIN_APPROVAL") && (
        <p className="rounded-lg bg-pd-amber-bg px-3 py-2 text-xs font-semibold text-pd-amber">
          {fixedGroup
            ? "The start date has already passed, so this can’t be approved. This group’s dates are fixed, so you can only reject it (the parent is refunded)."
            : "The start date has already passed, so this can’t be approved as is. Use “Discuss a change” to agree a new start date with the parent."}
        </p>
      )}

      {e.pricingChangedAfterPayment && (
        <p className="rounded-lg bg-pd-amber-bg px-3 py-2 text-xs font-semibold text-pd-amber">
          The revised total (₹{e.totalAmount}) no longer matches what was charged (₹{e.amountPaid}). No extra charge
          or refund was made automatically.
        </p>
      )}

      {discussing && (
        <p className="rounded-lg bg-pd-amber-bg px-3 py-2 text-xs font-semibold text-pd-amber">
          Date/time change under discussion. Send one new date and time
          {teacherDeadline ? ` by ${formatDeadline(teacherDeadline)}` : ""}, or the enrollment is cancelled and
          refunded.
        </p>
      )}

      {e.status === "PENDING_PARENT_RECONFIRMATION" && (
        <div className="rounded-lg bg-pd-bg px-3 py-2 text-[13px]">
          <ScheduleChangeSummary enrollment={{ ...e, scheduleDays: e.scheduleDays ?? [] }} />
        </div>
      )}

      {review || canPropose ? (
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className={PD_BTN_OUT_SM} onClick={onDetails}>
            Details
          </button>
          {review && (
            <button
              type="button"
              className={PD_BTN_PRI_SM}
              disabled={startPassed}
              title={startPassed ? "Start date has passed — propose a new one" : undefined}
              onClick={onApprove}
            >
              Approve
            </button>
          )}
          {canPropose && !discussing && (
            <button type="button" className={PD_BTN_SEC_SM} onClick={onDiscuss}>
              Discuss a change
            </button>
          )}
          {canPropose && discussing && (
            <button type="button" className={PD_BTN_SEC_SM} onClick={onPropose}>
              Submit new date &amp; time
            </button>
          )}
          {discussing && e.chatRoom && (
            <button type="button" className={PD_BTN_SEC_SM} onClick={onOpenChat}>
              Open chat
            </button>
          )}
          {review && (
            <button type="button" className={PD_BTN_DTXT_SM} onClick={onReject}>
              Reject
            </button>
          )}
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className={PD_BTN_OUT_SM} onClick={onDetails}>
            Details
          </button>
          <small className="min-w-0 flex-1 basis-[220px] text-xs text-pd-ink3">
          {e.status === "PENDING_PARENT_RECONFIRMATION"
            ? `Waiting for the parent to accept or decline your new date and time${
                parentDeadline ? ` — they have until ${formatDeadline(parentDeadline)}` : ""
              }.`
            : "Admin is doing the final check. Classes are created once approved."}
          </small>
        </div>
      )}
    </article>
  );
}

/** Requests > Enrollments: everything waiting on the teacher, the parent or Admin. */
export default function EnrollmentRequestsTab() {
  const { enrollments, loading, error, reload, approve, reject, revise, discuss } = useTeacherEnrollments();
  const router = useRouter();
  const [dialog, setDialog] = useState<{ kind: "details" | "reject" | "propose"; e: TeacherEnrollment } | null>(null);
  const [busy, setBusy] = useState(false);
  const notice = useNotice();

  const list = enrollments.filter((e) => OPEN_STATUSES.has(e.status));

  async function run(task: Promise<boolean>, message: string) {
    setBusy(true);
    const ok = await task;
    setBusy(false);

    if (ok) {
      setDialog(null);
      notice.show(message);
    }
  }

  if (loading && enrollments.length === 0) return <RequestsSkeleton />;
  if (error && enrollments.length === 0) return <RequestsError message="We couldn’t load your requests. Check your connection and try again." onRetry={reload} />;

  const target = dialog?.e;
  return (
    <div className="mt-5">
      {notice.node}
      {error && (
        <p role="alert" className="mb-3 rounded-xl bg-pd-red-bg px-4 py-2.5 text-sm font-semibold text-pd-red">
          {error}
        </p>
      )}

      <div className="flex flex-col gap-2.5">
        {list.length === 0 ? (
          <div className="rounded-2xl border border-pd-line bg-white">
            <PdEmpty icon={CheckCircle2} title="All caught up" text="No enrollments need you." />
          </div>
        ) : (
          list.map((e) => (
            <EnrollmentCard
              key={e.id}
              e={e}
              onDetails={() => setDialog({ kind: "details", e })}
              onApprove={() => run(approve(e.id), "Approved — sent to Admin")}
              onDiscuss={async () => {
                setBusy(true);
                const ok = await discuss(e.id);
                setBusy(false);

                // Open the enrollment chat; its banner explains the next step.
                if (ok && e.chatRoom) router.push(`/teacher/chat/${e.chatRoom.id}`);
                else if (ok) notice.show("Discussion opened — the parent was notified");
              }}
              onPropose={() => setDialog({ kind: "propose", e })}
              onReject={() => setDialog({ kind: "reject", e })}
              onOpenChat={() => e.chatRoom && router.push(`/teacher/chat/${e.chatRoom.id}`)}
            />
          ))
        )}
      </div>

      {dialog?.kind === "details" && target && (
        <EnrollmentDetailsDialog enrollmentId={target.id} onClose={() => setDialog(null)} />
      )}

      {dialog?.kind === "reject" && target && (
        <ConfirmDialog
          title="Reject this enrollment?"
          confirmLabel="Reject"
          danger
          busy={busy}
          onConfirm={() => run(reject(target.id), "Enrollment rejected")}
          onClose={() => setDialog(null)}
        >
          <p>
            {fullName(target.parent)} will be notified and refunded to their wallet straight away. This can’t be undone.
          </p>
        </ConfirmDialog>
      )}

      {dialog?.kind === "propose" && target && (
        <ProposeChangeDialog
          isLegacy={target.isLegacy}
          isCustomPlan={!target.isLegacy && (target.cycles?.[0]?.customDates?.length ?? 0) > 0}
          currentStartDate={target.cycleStartDate.slice(0, 10)}
          currentCustomDates={(target.cycles?.[0]?.customDates ?? []).map((d) => d.slice(0, 10))}
          minStartDate={toDateKey(todayInPlatformTz())}
          planType={target.planType ?? "MONTHLY"}
          currentDays={target.scheduleDays ?? []}
          currentTime={target.scheduleTime ?? ""}
          lengthMinutes={target.sessionLengthMinutes ?? sessionLengthForCourse(target.course.duration)}
          isGroup={isGroupType(target.course.type ?? null)}
          serverError={error}
          busy={busy}
          onSubmit={(input) => run(revise(target.id, input), "Sent to the parent — they have 48 hours to answer")}
          onClose={() => setDialog(null)}
        />
      )}

    </div>
  );
}
