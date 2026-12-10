"use client";

import { use, useState } from "react";
import { useRouter } from "next/navigation";
import { CalendarClock, CheckCircle2 } from "lucide-react";

import { useProposeSessionReschedule } from "@/features/teacher/hooks/useProposeSessionReschedule";
import ErrorBanner from "@/features/shared/components/ErrorBanner";
import {
  formatClockTime,
  useRescheduleFreeTimes,
} from "@/features/shared/hooks/useRescheduleFreeTimes";

/** "2026-01-24" -> "24 Jan". */
function formatLastDay(key: string): string {
  const [, m, d] = key.split("-").map(Number);
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

  return `${d} ${months[m - 1]}`;
}

/**
 * Reached from the "Request a reschedule" picker on
 * /teacher/reschedule (the Reschedule page itself), or directly by
 * sessionId. Since the Teacher is proposing here, the request goes
 * to the Parent for approval — see rescheduleRequest.service.ts.
 */
export default function TeacherProposeReschedulePage({
  params,
}: {
  params: Promise<{ sessionId: string }>;
}) {
  const { sessionId } = use(params);
  const router = useRouter();
  const { submit, submitting, error, needsLateConfirm } = useProposeSessionReschedule(sessionId);

  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [reason, setReason] = useState("");
  // Patch 5: only the times the teacher is free for the whole class.
  const free = useRescheduleFreeTimes("teacher", sessionId, date);
  const [done, setDone] = useState<"SENT" | "CANCELLED" | null>(null);
  // Patch 6A: day 45 is the last allowed day; later dates are blocked with a message.
  const beyondLimit = Boolean(free.lastDate && date > free.lastDate);

  async function send(confirmLateCancel: boolean) {
    const result = await submit(
      {
        proposedDate: date,
        proposedTime: time || undefined,
        reason: reason || undefined,
      },
      { confirmLateCancel },
    );

    if (result) setDone(result.cancelled ? "CANCELLED" : "SENT");
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    await send(false);
  }

  if (done) {
    return (
      <div className="min-h-[60vh] flex flex-col items-center justify-center p-8 text-center">
        <CheckCircle2 size={40} className="text-green-600 mb-4" />
        <p className="text-gray-800 font-semibold">
          {done === "CANCELLED" ? "Class cancelled." : "Reschedule request sent."}
        </p>
        <p className="text-sm text-gray-500 mt-1 max-w-sm">
          {done === "CANCELLED"
            ? "Because it was under 4 hours away, it was cancelled instead. A make-up will be arranged for the parent and a strike was recorded."
            : "The parent will need to approve this before the class actually moves."}
        </p>
        <button
          type="button"
          onClick={() => router.replace("/teacher/reschedule")}
          className="mt-5 text-sm font-bold text-white bg-brand hover:bg-brand-dark px-4 py-2.5 rounded-full transition-colors"
        >
          View reschedule requests
        </button>
      </div>
    );
  }

  return (
    <div className="max-w-md mx-auto p-5 sm:p-8">
      <div className="flex items-center gap-2 mb-1">
        <CalendarClock size={20} className="text-brand" />
        <h1 className="font-heading text-xl font-bold text-gray-800">Reschedule class</h1>
      </div>
      <p className="text-sm text-gray-500 mb-6">
        Propose a new date/time for this class. The parent will need to approve it.
      </p>

      {error && <ErrorBanner size="compact">{error}</ErrorBanner>}

      {needsLateConfirm && (
        <div className="mb-4 rounded-xl border border-red-200 bg-red-50 p-4">
          <p className="text-sm text-red-700">
            Under 4 hours away, this can only be a cancellation. A make-up will be arranged for
            the parent and a strike will be recorded against you.
          </p>
          <button
            type="button"
            disabled={submitting}
            onClick={() => send(true)}
            className="mt-3 text-sm font-bold text-white bg-red-600 hover:bg-red-700 disabled:opacity-40 px-4 py-2 rounded-full transition-colors"
          >
            {submitting ? "Cancelling…" : "Cancel this class instead"}
          </button>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-xs font-bold text-gray-600 mb-1">New date</label>
          <input
            type="date"
            required
            value={date}
            max={free.lastDate ?? undefined}
            onChange={(e) => setDate(e.target.value)}
            className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:border-brand"
          />
          {free.lastDate && (
            <p className="mt-1 text-xs text-gray-500">
              Last allowed day: {formatLastDay(free.lastDate)} (day 45 of this cycle).
            </p>
          )}
          {beyondLimit && (
            <p role="alert" className="mt-1 text-xs text-red-600">
              {free.limitMessage || "That date is past the last allowed day."}
            </p>
          )}
        </div>

        <div>
          <label className="block text-xs font-bold text-gray-600 mb-1">New time</label>
          {free.hasWindows ? (
            <select
              value={free.times.includes(time) ? time : ""}
              disabled={!date || free.loading || free.times.length === 0}
              onChange={(e) => setTime(e.target.value)}
              className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:border-brand"
            >
              <option value="">
                {!date
                  ? "Pick a date first"
                  : free.loading
                    ? "Loading free times…"
                    : free.times.length === 0
                      ? "No free time on this date"
                      : "Same time as now"}
              </option>
              {free.times.map((t) => (
                <option key={t} value={t}>
                  {formatClockTime(t)}
                </option>
              ))}
            </select>
          ) : (
            <input
              type="time"
              value={time}
              onChange={(e) => setTime(e.target.value)}
              className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:border-brand"
            />
          )}
          {free.error && <p className="mt-1 text-xs text-red-600">{free.error}</p>}
        </div>

        <div>
          <label className="block text-xs font-bold text-gray-600 mb-1">Reason (optional)</label>
          <textarea
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            rows={3}
            placeholder="Let the parent know why…"
            className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:border-brand resize-none"
          />
        </div>

        <button
          type="submit"
          disabled={submitting || !date || beyondLimit}
          className="w-full text-sm font-bold text-white bg-brand hover:bg-brand-dark disabled:opacity-40 px-4 py-3 rounded-full transition-colors"
        >
          {submitting ? "Sending…" : "Send reschedule request"}
        </button>
      </form>
    </div>
  );
}
