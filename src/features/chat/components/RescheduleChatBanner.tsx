"use client";

import { useState } from "react";

import { slotLabel } from "@/features/parent/components/reschedule/rescheduleLogic";
import { useParentRescheduleRequests } from "@/features/parent/hooks/useRescheduleRequests";
import { displayNameFor, type RescheduleRequestRow } from "@/features/shared/types/rescheduleRequest";
import { isPendingOnViewer } from "@/features/shared/utils/rescheduleStatus";
import { useTeacherRescheduleRequests } from "@/features/teacher/hooks/useRescheduleRequests";

interface Props {
  role: "TEACHER" | "PARENT";
  enrollmentId: string;
}

interface BodyProps extends Props {
  requests: RescheduleRequestRow[];
  actingId: string | null;
  error: string;
  approve: (id: string) => Promise<RescheduleRequestRow | null>;
  reject: (id: string) => Promise<RescheduleRequestRow | null>;
}

/**
 * Banner pinned in the enrollment chat while a class reschedule is open: talk it through
 * in the chat, then Approve or Decline right here (same idea as the date/time change banner).
 */
export default function RescheduleChatBanner({ role, enrollmentId }: Props) {
  return role === "PARENT" ? (
    <ParentBanner role={role} enrollmentId={enrollmentId} />
  ) : (
    <TeacherBanner role={role} enrollmentId={enrollmentId} />
  );
}

function ParentBanner(props: Props) {
  const h = useParentRescheduleRequests();

  return <Body {...props} requests={h.requests} actingId={h.actingId} error={h.error} approve={(id) => h.approve(id)} reject={(id) => h.reject(id)} />;
}

function TeacherBanner(props: Props) {
  const h = useTeacherRescheduleRequests();

  return <Body {...props} requests={h.requests} actingId={h.actingId} error={h.error} approve={(id) => h.approve(id)} reject={(id) => h.reject(id)} />;
}

function Body({ role, enrollmentId, requests, actingId, error, approve, reject }: BodyProps) {
  const [result, setResult] = useState("");

  const box = "border-b border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900";

  if (result) return <div className={box}>{result}</div>;

  const request = requests.find(
    (r) =>
      r.enrollmentId === enrollmentId &&
      (r.status === "PENDING_TEACHER_APPROVAL" || r.status === "PENDING_PARENT_APPROVAL"),
  );

  if (!request) return null;

  const mine = isPendingOnViewer(request, role);
  const other = displayNameFor(role === "TEACHER" ? request.parent : request.teacher);

  async function answer(accept: boolean) {
    const row = await (accept ? approve(request!.id) : reject(request!.id));

    if (row) setResult(accept ? "Approved — the class has been moved." : "Declined — the class stays as it was.");
  }

  return (
    <div className={box} role="status">
      <p className="font-semibold">Reschedule request</p>
      <p className="mt-1 text-xs">
        <span className="line-through">
          {slotLabel(request.originalScheduledDate, request.originalScheduledTime)}
        </span>{" "}
        → <b>{slotLabel(request.proposedDate, request.proposedTime)}</b>
      </p>
      {request.reason && <p className="mt-1 text-xs">Reason: {request.reason}</p>}

      {mine ? (
        <>
          <p className="mt-1.5 text-xs">
            {other} asked to move this class. Talk it through here, then Approve or Decline.
          </p>
          <div className="mt-2 flex gap-2">
            <button
              type="button"
              disabled={actingId === request.id}
              onClick={() => answer(true)}
              className="rounded-full bg-green-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-green-700 disabled:opacity-50"
            >
              Approve
            </button>
            <button
              type="button"
              disabled={actingId === request.id}
              onClick={() => answer(false)}
              className="rounded-full border border-gray-200 bg-white px-3 py-1.5 text-xs font-bold text-gray-700 hover:bg-gray-50 disabled:opacity-50"
            >
              Decline
            </button>
          </div>
        </>
      ) : (
        <p className="mt-1.5 text-xs">Waiting for {other} to answer. You can talk it through here.</p>
      )}

      {error && (
        <p role="alert" className="mt-1.5 text-xs font-semibold text-red-600">
          {error}
        </p>
      )}
    </div>
  );
}
