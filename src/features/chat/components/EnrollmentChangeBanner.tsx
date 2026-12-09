"use client";

import Link from "next/link";
import { useState } from "react";

import ScheduleChangeSummary from "@/features/shared/components/ScheduleChangeSummary";
import {
  formatDeadline,
  isDiscussionOpen,
  isProposalWithParent,
  parentChangeDeadline,
  teacherChangeDeadline,
} from "@/features/shared/utils/dateTimeChange";
import type { ChatRoomSummary } from "@/features/chat/types/chat";

interface Props {
  role: "TEACHER" | "PARENT";
  enrollment: ChatRoomSummary["enrollment"];
}

/** Banner pinned in the enrollment chat while a date/time change is being discussed or answered. */
export default function EnrollmentChangeBanner({ role, enrollment }: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState("");

  const fields = {
    status: enrollment.status,
    cycleStartDate: enrollment.cycleStartDate ?? "",
    scheduleDays: enrollment.scheduleDays ?? [],
    scheduleTime: enrollment.scheduleTime ?? null,
    sessionsPerMonth: enrollment.sessionsPerMonth ?? 0,
    changeDiscussionStartedAt: enrollment.changeDiscussionStartedAt,
    changeProposedAt: enrollment.changeProposedAt,
    changeOldStartDate: enrollment.changeOldStartDate,
    changeOldScheduleDays: enrollment.changeOldScheduleDays,
    changeOldScheduleTime: enrollment.changeOldScheduleTime,
    changeOldSessionCount: enrollment.changeOldSessionCount,
  };

  async function answer(action: "CONFIRM" | "DECLINE") {
    setBusy(true);
    setError("");

    try {
      const res = await fetch(`/api/parent/enrollments/${enrollment.id}/reconfirm`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const data = await res.json();

      if (!res.ok) throw new Error(data.error || "Failed to send your answer.");

      setResult(
        action === "CONFIRM"
          ? "Accepted — it's now with Admin for the final check."
          : "Declined — the enrollment was cancelled and refunded to your wallet.",
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to send your answer.");
    } finally {
      setBusy(false);
    }
  }

  const box = "border-b border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900";

  if (result) {
    return <div className={box}>{result}</div>;
  }

  if (isDiscussionOpen(fields)) {
    const deadline = teacherChangeDeadline(fields);

    return (
      <div className={box} role="status">
        <p className="font-semibold">Discussing a date/time change</p>
        {role === "TEACHER" ? (
          <>
            <p className="mt-0.5 text-xs">
              Agree a new date and time with the parent here, then submit it
              {deadline ? ` by ${formatDeadline(deadline)}` : ""}. After that the enrollment is
              cancelled and refunded.
            </p>
            <Link
              href={`/teacher/requests#enrollment-${enrollment.id}`}
              className="mt-2 inline-block rounded-full bg-purple-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-purple-700"
            >
              Submit new date &amp; time
            </Link>
          </>
        ) : (
          <p className="mt-0.5 text-xs">
            Your teacher would like to change the date or time. Talk it through here — they will
            send one proposal{deadline ? ` by ${formatDeadline(deadline)}` : ""} and you can then
            Accept or Decline.
          </p>
        )}
      </div>
    );
  }

  if (isProposalWithParent(fields)) {
    const deadline = parentChangeDeadline(fields);

    return (
      <div className={box} role="status">
        <p className="font-semibold">New date/time proposed</p>
        <ScheduleChangeSummary enrollment={fields} className="mt-1.5" />
        {enrollment.revisionNote && <p className="mt-1.5 text-xs">{enrollment.revisionNote}</p>}
        {role === "TEACHER" ? (
          <p className="mt-1.5 text-xs">
            Waiting for the parent{deadline ? ` — they have until ${formatDeadline(deadline)}` : ""}.
          </p>
        ) : (
          <>
            <p className="mt-1.5 text-xs">
              Please answer{deadline ? ` by ${formatDeadline(deadline)}` : ""}. Declining cancels the
              enrollment and refunds you to your wallet instantly.
            </p>
            <div className="mt-2 flex gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => answer("CONFIRM")}
                className="rounded-full bg-green-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-green-700 disabled:opacity-50"
              >
                Accept
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => answer("DECLINE")}
                className="rounded-full border border-gray-200 bg-white px-3 py-1.5 text-xs font-bold text-gray-700 hover:bg-gray-50 disabled:opacity-50"
              >
                Decline
              </button>
            </div>
            {error && (
              <p role="alert" className="mt-1.5 text-xs font-semibold text-red-600">
                {error}
              </p>
            )}
          </>
        )}
      </div>
    );
  }

  return null;
}
