"use client";

import Link from "next/link";
import { useState } from "react";
import { RotateCw } from "lucide-react";

import {
  PD_BTN_DTXT_SM,
  PD_BTN_PRI_SM,
  PD_BTN_SEC_SM,
  PdEmpty,
} from "@/features/parent/components/courses/pdUi";
import { displayNameFor, type RescheduleRequestRow } from "@/features/shared/types/rescheduleRequest";
import {
  getRescheduleStatusLabel,
  getRescheduleStatusStyle,
  isPendingOnViewer,
} from "@/features/shared/utils/rescheduleStatus";
import { avatarColor, useNotice } from "@/features/teacher/components/my-classes/TeacherUi";
import { useTeacherEnrollments } from "@/features/teacher/hooks/useEnrollments";
import { useTeacherRescheduleRequests } from "@/features/teacher/hooks/useRescheduleRequests";
import { whenFromDate } from "@/features/teacher/utils/requestTime";
import { RequestsError, RequestsSkeleton } from "./RequestsUi";

/** Requests > Reschedules: moves waiting for the teacher, moves waiting on the parent, and history. */
export default function RescheduleRequestsTab() {
  const { requests, loading, error, actingId, approve, reject, reload } = useTeacherRescheduleRequests();
  // Only used to show the child's name: a request carries the parent, not the learner.
  const { enrollments } = useTeacherEnrollments();
  const [localError, setLocalError] = useState("");
  const notice = useNotice();

  const pending = requests.filter((r) => isPendingOnViewer(r, "TEACHER"));
  const waiting = requests.filter((r) => r.status === "PENDING_PARENT_APPROVAL");
  const history = requests.filter(
    (r) => r.status === "APPROVED" || r.status === "REJECTED" || r.status === "CANCELLED",
  );
  const studentName = (id: string, fallback: string) => {
    const s = enrollments.find((e) => e.student.id === id)?.student;

    return s ? s.visibleName || s.firstName : fallback;
  };

  async function respond(id: string, accept: boolean) {
    setLocalError("");
    const row = await (accept ? approve(id) : reject(id));

    if (row) notice.show(accept ? "Approved — class moved" : "Request declined");
    else setLocalError(accept ? "Couldn’t approve this request." : "Couldn’t decline this request.");
  }

  function renderRow(r: RescheduleRequestRow, kind: "needs" | "waiting" | "history") {
    const name = studentName(r.classSession.studentId, displayNameFor(r.parent));
    const color = avatarColor(name);
    const chatId = r.enrollment.chatRoom?.id;
    const declined = r.status === "REJECTED" || r.status === "CANCELLED";

    return (
      <div
        key={r.id}
        className="relative grid grid-cols-1 items-center gap-x-[18px] gap-y-2 border-t border-pd-line py-3.5 pl-[66px] pr-4 first:border-t-0 md:grid-cols-[minmax(0,1.6fr)_minmax(0,1.4fr)_auto] md:pl-[70px] md:pr-[18px]"
      >
        <span
          className="absolute left-3.5 top-[26px] grid size-10 place-items-center rounded-xl text-[15px] font-bold text-white md:left-[18px] md:top-1/2 md:-translate-y-1/2"
          style={{ background: color }}
        >
          {name[0]}
        </span>

        <div className="flex min-w-0 flex-col">
          <span className="truncate text-[15px] font-semibold leading-[1.3] text-pd-ink">{name}</span>
          <small className="truncate text-[13px] text-pd-ink3">
            {r.enrollment.subject || r.enrollment.course.courseTitle || "Class"} · {r.reason || "No reason given"}
          </small>
        </div>

        <div className="flex min-w-0 flex-col text-[13px]">
          <span className={declined ? "text-pd-ink" : "text-pd-ink3 line-through decoration-1"}>
            {whenFromDate(r.originalScheduledDate, r.originalScheduledTime)}
          </span>
          <span className={declined ? "text-pd-ink3 line-through" : "font-semibold text-pd-brand-d"}>
            {whenFromDate(r.proposedDate, r.proposedTime)}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2 md:justify-end">
          {kind !== "history" && chatId && (
            <Link href={`/teacher/chat/${chatId}`} className={PD_BTN_SEC_SM}>
              Discuss a change
            </Link>
          )}
          {kind === "needs" ? (
            <>
              <button
                type="button"
                className={PD_BTN_PRI_SM}
                disabled={actingId === r.id}
                onClick={() => respond(r.id, true)}
              >
                Approve
              </button>
              <button
                type="button"
                className={PD_BTN_DTXT_SM}
                disabled={actingId === r.id}
                onClick={() => respond(r.id, false)}
              >
                Decline
              </button>
            </>
          ) : (
            <span
              className={`inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ${getRescheduleStatusStyle(r.status)}`}
            >
              {getRescheduleStatusLabel(r, "TEACHER")}
            </span>
          )}
        </div>
      </div>
    );
  }

  if (loading && requests.length === 0) return <RequestsSkeleton rows={2} height={72} />;
  if (error && requests.length === 0) return <RequestsError message={error} onRetry={reload} />;

  return (
    <div className="mt-5">
      {notice.node}
      {(error || localError) && (
        <p role="alert" className="mb-3 rounded-xl bg-pd-red-bg px-4 py-2.5 text-sm font-semibold text-pd-red">
          {error || localError}
        </p>
      )}

      {requests.length === 0 ? (
        <div className="rounded-2xl border border-pd-line bg-white">
          <PdEmpty icon={RotateCw} title="No reschedule requests" text="You’re all caught up." />
        </div>
      ) : (
        <div className="flex flex-col gap-6">
          <Section title="Needs your response" rows={pending} empty="Nothing needs your response.">
            {(r) => renderRow(r, "needs")}
          </Section>
          <Section title="Waiting on parent" rows={waiting} empty="Nothing waiting.">
            {(r) => renderRow(r, "waiting")}
          </Section>
          <Section title="History" rows={history} empty="No approved or declined requests yet.">
            {(r) => renderRow(r, "history")}
          </Section>
        </div>
      )}
    </div>
  );
}

function Section({
  title,
  rows,
  empty,
  children,
}: {
  title: string;
  rows: RescheduleRequestRow[];
  empty: string;
  children: (r: RescheduleRequestRow) => React.ReactNode;
}) {
  return (
    <section>
      <h2 className="mb-2 text-xs font-bold uppercase tracking-wide text-pd-ink3">
        {title} ({rows.length})
      </h2>
      {rows.length === 0 ? (
        <p className="rounded-2xl border border-pd-line bg-white px-4 py-3 text-sm text-pd-ink3">{empty}</p>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-pd-line bg-white">{rows.map(children)}</div>
      )}
    </section>
  );
}
