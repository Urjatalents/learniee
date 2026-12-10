"use client";

import { useState } from "react";

import { formatClockTime, useRescheduleFreeTimes } from "@/features/shared/hooks/useRescheduleFreeTimes";
import type { SessionFlowAction } from "@/features/shared/hooks/useSessionFlow";
import type { SessionFlowState } from "@/features/shared/types/sessionFlow";
import { todayInPlatformTz, toDateKey } from "@/lib/platformTime";

interface Props {
  state: SessionFlowState;
  busy: boolean;
  act: (action: SessionFlowAction, body?: Record<string, unknown>) => Promise<boolean>;
}

const INPUT =
  "mt-1 w-full text-sm border border-gray-200 rounded-xl px-3 py-2 bg-white focus:outline-none focus:ring-2 focus:ring-brand/30";

/**
 * Patch 6B/6C: the parent picks a new date for a class held after a no-show or an empty class.
 * Patch 10/11: also for a class held for the teacher's or the parent's leave — then only the date is
 * chosen; the time of day stays the same as the class had.
 */
export default function PickNewDate({ state, busy, act }: Props) {
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const free = useRescheduleFreeTimes("parent", state.id, date);
  const forLeave = state.heldForLeave && Boolean(state.scheduledTime);
  const fixedTime = forLeave ? (state.scheduledTime ?? "") : "";
  // Leave hold: the time is fixed. It must be one the teacher is free at on that date.
  const fixedTimeFree =
    !forLeave || !date || free.loading || !free.hasWindows || free.times.includes(fixedTime);
  const picked = forLeave ? fixedTime : time;
  const chosenTime = free.hasWindows && !free.times.includes(picked) ? "" : picked;
  const lastDate = free.lastDate ?? state.cycleDeadline;
  const beyondLimit = Boolean(lastDate && date > lastDate);

  return (
    <div className="mt-6 text-left border-t border-violet-100 pt-5">
      <p className="text-sm font-bold text-gray-800">Pick a new date</p>
      {forLeave && (
        <p className="text-xs text-gray-500 mt-1">
          Same time of day as before: {formatClockTime(fixedTime)}.
        </p>
      )}
      {lastDate && (
        <p className="text-xs text-gray-500 mt-1">Last allowed day: {lastDate}.</p>
      )}

      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <label className="text-xs font-semibold text-gray-600">
          Date
          <input
            type="date"
            value={date}
            min={toDateKey(todayInPlatformTz(new Date()))}
            max={lastDate ?? undefined}
            onChange={(e) => setDate(e.target.value)}
            className={INPUT}
          />
        </label>

        {forLeave ? (
          <div className="text-xs font-semibold text-gray-600">
            Time
            <p className="mt-1 w-full text-sm border border-gray-100 rounded-xl px-3 py-2 bg-gray-50 text-gray-700">
              {formatClockTime(fixedTime)}
            </p>
          </div>
        ) : (
        <label className="text-xs font-semibold text-gray-600">
          Time
          {free.hasWindows ? (
            <select
              value={chosenTime}
              disabled={!date || free.loading || free.times.length === 0}
              onChange={(e) => setTime(e.target.value)}
              className={INPUT}
            >
              <option value="">
                {!date
                  ? "Pick a date first"
                  : free.loading
                    ? "Loading free times…"
                    : free.times.length === 0
                      ? "No free time on this date"
                      : "Pick a time"}
              </option>
              {free.times.map((t) => (
                <option key={t} value={t}>
                  {formatClockTime(t)}
                </option>
              ))}
            </select>
          ) : (
            <input type="time" value={time} onChange={(e) => setTime(e.target.value)} className={INPUT} />
          )}
        </label>
        )}
      </div>

      {beyondLimit && (
        <p role="alert" className="mt-2 text-xs text-red-600">
          {free.limitMessage || "That date is past the last allowed day."}
        </p>
      )}
      {!fixedTimeFree && !beyondLimit && (
        <p role="alert" className="mt-2 text-xs text-red-600">
          The teacher isn&apos;t free at {formatClockTime(fixedTime)} on this date. Pick another date.
        </p>
      )}
      {free.error && (
        <p role="alert" className="mt-2 text-xs text-red-600">
          {free.error}
        </p>
      )}

      <button
        type="button"
        disabled={busy || !date || !chosenTime || beyondLimit || !fixedTimeFree}
        onClick={() => act("new-date", { date, time: chosenTime })}
        className="mt-3 text-sm font-bold text-white bg-brand hover:bg-brand-dark disabled:opacity-50 px-4 py-2.5 rounded-full transition-colors"
      >
        {busy ? "Saving…" : "Confirm new date"}
      </button>
    </div>
  );
}
