"use client";

import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

import { useTeacherFreeMonth } from "@/features/parent/hooks/useTeacherAvailability";
import {
  formatSlotRange,
  formatTime12,
  timeToMinutes,
} from "@/features/shared/utils/availability";
import { DEMO_SESSION_MINUTES, freeStartTimes } from "@/features/shared/utils/freeTime";
import { WEEKDAY_LABELS, WEEKDAY_LABELS_FULL } from "@/features/shared/utils/weekdays";
import { daysInMonth, toDateKey, todayInPlatformTz, weekdayOf } from "@/lib/platformTime";

export interface SlotPick {
  kind: "demo" | "enroll";
  /** "YYYY-MM-DD" (IST). */
  dateKey: string;
  /** "HH:mm" (IST). */
  time: string;
  /** Changes on every click so the same slot can be applied again. */
  nonce: number;
}

interface Props {
  teacherId: string;
  sessionLengthMinutes: number;
  /** A group class has fixed timings, so only demos can be picked here. */
  isGroup: boolean;
  onPick: (pick: SlotPick) => void;
}

const NAV_BTN =
  "grid size-9 place-items-center rounded-full text-gray-500 hover:bg-violet-50 disabled:opacity-30 disabled:hover:bg-transparent";

/** The teacher's free dates and times, on the course page. Picking one fills the booking panel. */
export default function TeacherAvailabilityCalendar({ teacherId, sessionLengthMinutes, isGroup, onPick }: Props) {
  const today = todayInPlatformTz();
  const [offset, setOffset] = useState(0);
  const [selected, setSelected] = useState("");
  const [time, setTime] = useState("");

  const shown = new Date(Date.UTC(today.year, today.month - 1 + offset, 1));
  const year = shown.getUTCFullYear();
  const month = shown.getUTCMonth() + 1;
  const monthKey = toDateKey({ year, month, day: 1 }).slice(0, 7);

  const { days, hasWindows, loading, failed } = useTeacherFreeMonth(teacherId, monthKey);

  const dates = Array.from({ length: daysInMonth(year, month) }, (_, i) => {
    const date = { year, month, day: i + 1 };
    return { date, key: toDateKey(date), weekday: weekdayOf(date) };
  });

  const timesOn = (key: string, weekday: number) =>
    freeStartTimes(days[key] ?? [], weekday, sessionLengthMinutes);
  const demoTimesOn = (key: string, weekday: number) =>
    freeStartTimes(days[key] ?? [], weekday, DEMO_SESSION_MINUTES, 60);

  const current = dates.find((d) => d.key === selected);
  // Class start times plus demo hours (a demo may be longer or shorter than a class).
  const times = current
    ? [
        ...new Set([
          ...(isGroup ? [] : timesOn(current.key, current.weekday)),
          ...demoTimesOn(current.key, current.weekday),
        ]),
      ].sort()
    : [];
  const picked = times.includes(time) ? time : "";
  const canDemo = !!current && !!picked && demoTimesOn(current.key, current.weekday).includes(picked);
  const canEnroll = !!current && !!picked && timesOn(current.key, current.weekday).includes(picked);

  const groups = [
    { label: "Morning", times: times.filter((t) => (timeToMinutes(t) ?? 0) < 12 * 60) },
    { label: "Afternoon", times: times.filter((t) => t >= "12:00" && t < "17:00") },
    { label: "Evening", times: times.filter((t) => t >= "17:00") },
  ].filter((g) => g.times.length > 0);

  const move = (delta: number) => {
    setOffset((o) => o + delta);
    setSelected("");
    setTime("");
  };

  const send = (kind: SlotPick["kind"]) => {
    if (!current || !picked) return;
    onPick({ kind, dateKey: current.key, time: picked, nonce: Date.now() });
  };

  return (
    <section aria-labelledby="teacher-availability" className="bg-white border border-violet-100 rounded-3xl p-5 sm:p-6">
      <h2 id="teacher-availability" className="font-heading text-base font-bold text-gray-800">
        Teacher availability
      </h2>
      <p className="text-xs text-gray-500 mb-4">Pick a date, then a time. All times are IST.</p>

      {!loading && !failed && !hasWindows ? (
        <p className="text-xs text-amber-700 bg-amber-50 rounded-xl px-3 py-2">
          This teacher hasn&apos;t set their availability yet. Please check back soon.
        </p>
      ) : (
        <div className="grid gap-5 md:grid-cols-[minmax(0,1fr)_240px]">
          <div>
            <div className="flex items-center justify-between mb-2">
              <button type="button" className={NAV_BTN} disabled={offset <= 0} onClick={() => move(-1)} aria-label="Previous month">
                <ChevronLeft size={18} />
              </button>
              <p className="text-sm font-bold text-gray-700">
                {shown.toLocaleDateString("en-IN", { month: "long", year: "numeric", timeZone: "UTC" })}
              </p>
              <button type="button" className={NAV_BTN} onClick={() => move(1)} aria-label="Next month">
                <ChevronRight size={18} />
              </button>
            </div>

            <div aria-busy={loading} className={`grid grid-cols-7 gap-1 ${loading ? "opacity-50" : ""}`}>
              {WEEKDAY_LABELS.map((d) => (
                <span key={d} className="text-center text-[11px] font-bold text-gray-400">
                  {d}
                </span>
              ))}

              {Array.from({ length: dates[0].weekday }, (_, i) => (
                <span key={`blank-${i}`} />
              ))}

              {dates.map(({ date, key, weekday }) => {
                const free = days[key] ?? [];
                const open = timesOn(key, weekday).length > 0 || demoTimesOn(key, weekday).length > 0;
                const on = selected === key;

                return (
                  <button
                    key={key}
                    type="button"
                    disabled={!open}
                    aria-pressed={on}
                    onClick={() => {
                      setSelected(key);
                      setTime("");
                    }}
                    title={open ? free.map(formatSlotRange).join(", ") : "Not available"}
                    className={`flex min-h-12 min-w-0 flex-col items-center justify-center rounded-xl border px-0.5 transition-colors ${
                      on
                        ? "bg-brand text-white border-brand"
                        : open
                          ? "bg-emerald-50 border-emerald-100 text-gray-700 hover:border-brand"
                          : "border-transparent text-gray-300 cursor-not-allowed"
                    }`}
                  >
                    <span className="text-sm font-bold">{date.day}</span>
                    {open && (
                      <span className={`max-w-full truncate text-[10px] max-sm:hidden ${on ? "text-white/80" : "text-emerald-700"}`}>
                        {formatSlotRange(free[0])}
                        {free.length > 1 ? ` +${free.length - 1}` : ""}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {failed && <p className="text-xs text-red-600 mt-2">Couldn&apos;t load availability. Please refresh.</p>}
          </div>

          <div>
            {!current ? (
              <p className="text-xs text-gray-400">Green dates are open.</p>
            ) : (
              <>
                <p className="text-sm font-bold text-gray-800 mb-2">
                  {WEEKDAY_LABELS_FULL[current.weekday]}, {current.date.day}{" "}
                  {shown.toLocaleDateString("en-IN", { month: "short", timeZone: "UTC" })}
                </p>

                <div className="max-h-64 space-y-2.5 overflow-y-auto">
                  {groups.map((g) => (
                    <div key={g.label}>
                      <p className="text-[11px] font-semibold text-gray-400 mb-1">{g.label}</p>
                      <div className="flex flex-wrap gap-1.5">
                        {g.times.map((t) => (
                          <button
                            key={t}
                            type="button"
                            aria-pressed={picked === t}
                            onClick={() => setTime(t)}
                            className={`text-xs font-semibold px-3 py-1.5 rounded-lg border transition-colors ${
                              picked === t
                                ? "bg-brand text-white border-brand"
                                : "bg-white text-gray-600 border-violet-100 hover:border-brand/50"
                            }`}
                          >
                            {formatTime12(t)}
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>

                <div className="mt-3 space-y-2">
                  <button
                    type="button"
                    disabled={!canDemo}
                    onClick={() => send("demo")}
                    className="w-full text-xs font-bold text-white bg-brand px-3 py-2 rounded-full disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    Use for a demo
                  </button>
                  {!isGroup && (
                    <button
                      type="button"
                      disabled={!canEnroll}
                      onClick={() => send("enroll")}
                      className="w-full text-xs font-bold text-brand-dark bg-violet-50 px-3 py-2 rounded-full disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      Use for weekly classes
                    </button>
                  )}
                  <p className="text-[11px] text-gray-400">
                    Demos start on the hour.
                    {isGroup ? " This group class has fixed timings." : " Pick the same time on another day to add it."}
                  </p>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
