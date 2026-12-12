"use client";

import type { useGroupWaitlist } from "./useGroupWaitlist";

interface Props {
  waitlist: ReturnType<typeof useGroupWaitlist>;
  /** The selected child ("" = none). */
  studentId: string;
  /** The child's place in the queue, or null when not on it. */
  position: number | null;
  waiting: number;
  max: number;
  /** False when registration is closed or the child's age doesn't fit. */
  canJoin: boolean;
}

/** Shown instead of the pay button when the group is full. */
export default function WaitlistPanel({ waitlist, studentId, position, waiting, max, canJoin }: Props) {
  const { busy, error, join, leave } = waitlist;
  const listFull = waiting >= max;

  return (
    <div className="rounded-xl bg-amber-50 px-3 py-3 text-xs text-amber-800">
      <p className="font-bold">
        This group is full · {waiting} of {max} waitlist places taken
      </p>

      {position !== null ? (
        <>
          <p className="mt-1">
            Your child is number {position} on the waitlist. We&apos;ll notify you when a seat is held.
          </p>
          <button
            type="button"
            disabled={busy}
            onClick={() => leave(studentId)}
            className="mt-2 w-full rounded-xl border border-amber-300 bg-white py-2.5 text-sm font-bold disabled:opacity-50"
          >
            {busy ? "Please wait…" : "Leave waitlist"}
          </button>
        </>
      ) : (
        <>
          <p className="mt-1">{studentId ? "No payment is taken to join the waitlist." : "Pick a child first."}</p>
          <button
            type="button"
            disabled={busy || !studentId || !canJoin || listFull}
            onClick={() => join(studentId)}
            className="mt-2 w-full rounded-xl bg-brand py-2.5 text-sm font-bold text-white disabled:opacity-40"
          >
            {busy ? "Please wait…" : listFull ? "Waitlist full" : "Join waitlist"}
          </button>
        </>
      )}

      {error && <p className="mt-2 font-bold text-red-600">{error}</p>}
    </div>
  );
}
