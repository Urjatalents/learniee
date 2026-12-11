"use client";

import { useState } from "react";
import { ChevronLeft, ChevronRight, Clock } from "lucide-react";

import { useTeacherFreeMonth } from "@/features/parent/hooks/useTeacherAvailability";
import { formatSlotRange } from "@/features/shared/utils/availability";
import { WEEKDAY_LABELS, WEEKDAY_LABELS_FULL } from "@/features/shared/utils/weekdays";
import { daysInMonth, toDateKey, todayInPlatformTz, weekdayOf } from "@/lib/platformTime";

interface Props {
  teacherId: string;
}

const NAV_BTN =
  "grid size-9 place-items-center rounded-full text-gray-500 hover:bg-violet-50 disabled:opacity-30 disabled:hover:bg-transparent";

/**
 * The teacher's open dates and timings, shown on the course page.
 * Display only: demos and enrollments are booked in the panel beside it.
 */
export default function TeacherAvailabilityCalendar({ teacherId }: Props) {
  const today = todayInPlatformTz();
  const [offset, setOffset] = useState(0);
  const [selected, setSelected] = useState("");

  const shown = new Date(Date.UTC(today.year, today.month - 1 + offset, 1));
  const year = shown.getUTCFullYear();
  const month = shown.getUTCMonth() + 1;
  const monthKey = toDateKey({ year, month, day: 1 }).slice(0, 7);

  const { days, hasWindows, loading, failed } = useTeacherFreeMonth(teacherId, monthKey);

  const dates = Array.from({ length: daysInMonth(year, month) }, (_, i) => {
    const date = { year, month, day: i + 1 };
    return { date, key: toDateKey(date), weekday: weekdayOf(date) };
  });

  const isOpen = (key: string) => (days[key] ?? []).length > 0;
  const openCount = dates.filter((d) => isOpen(d.key)).length;

  // Nothing picked yet (or the pick is not open): show the first open date.
  const current =
    dates.find((d) => d.key === selected && isOpen(d.key)) ?? dates.find((d) => isOpen(d.key));
  const slots = current ? (days[current.key] ?? []) : [];

  const move = (delta: number) => {
    setOffset((o) => o + delta);
    setSelected("");
  };

  return (
    <section aria-labelledby="teacher-availability" className="min-w-0 rounded-3xl border border-violet-100 bg-white p-4 sm:p-6">
      <h2 id="teacher-availability" className="font-heading text-base font-bold text-gray-800">
        Teacher availability
      </h2>
      <p className="mb-4 text-xs text-gray-500">When this teacher is free. All times are IST.</p>

      {!loading && !failed && !hasWindows ? (
        <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-700">
          This teacher hasn&apos;t set their availability yet. Please check back soon.
        </p>
      ) : (
        <div className="space-y-4">
          <div>
            <div className="mb-2 flex items-center justify-between">
              <button type="button" className={NAV_BTN} disabled={offset <= 0} onClick={() => move(-1)} aria-label="Previous month">
                <ChevronLeft size={18} />
              </button>
              <div className="text-center">
                <p className="text-sm font-bold text-gray-700">
                  {shown.toLocaleDateString("en-IN", { month: "long", year: "numeric", timeZone: "UTC" })}
                </p>
                {!loading && (
                  <p className="text-[11px] text-gray-400">
                    {openCount ? `${openCount} open day${openCount > 1 ? "s" : ""}` : "No open days"}
                  </p>
                )}
              </div>
              <button type="button" className={NAV_BTN} onClick={() => move(1)} aria-label="Next month">
                <ChevronRight size={18} />
              </button>
            </div>

            <div aria-busy={loading} className={`grid grid-cols-7 gap-1 ${loading ? "opacity-50" : ""}`}>
              {WEEKDAY_LABELS.map((d) => (
                <span key={d} className="py-1 text-center text-[11px] font-bold text-gray-400">
                  {d}
                </span>
              ))}

              {Array.from({ length: dates[0].weekday }, (_, i) => (
                <span key={`blank-${i}`} />
              ))}

              {dates.map(({ date, key }) => {
                const open = isOpen(key);
                const on = current?.key === key;

                return (
                  <button
                    key={key}
                    type="button"
                    disabled={!open}
                    aria-pressed={on}
                    aria-label={`${date.day} ${shown.toLocaleDateString("en-IN", { month: "long", timeZone: "UTC" })}, ${open ? "open" : "not available"}`}
                    onClick={() => setSelected(key)}
                    className={`relative grid h-10 min-w-0 place-items-center rounded-xl border text-sm font-semibold transition-colors sm:h-11 ${
                      on
                        ? "border-brand bg-brand text-white"
                        : open
                          ? "border-emerald-100 bg-emerald-50 text-gray-700 hover:border-brand"
                          : "cursor-not-allowed border-transparent text-gray-300"
                    }`}
                  >
                    {date.day}
                    {open && !on && <i className="absolute bottom-1 size-1 rounded-full bg-emerald-600" />}
                  </button>
                );
              })}
            </div>

            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-gray-400">
              <span className="flex items-center gap-1.5">
                <i className="size-2.5 rounded bg-emerald-100" /> Open
              </span>
              <span className="flex items-center gap-1.5">
                <i className="size-2.5 rounded bg-gray-100" /> Not available
              </span>
            </div>

            {failed && <p className="mt-2 text-xs text-red-600">Couldn&apos;t load availability. Please refresh.</p>}
          </div>

          <div className="rounded-2xl bg-violet-50/60 p-3.5 sm:p-4">
            {!current ? (
              <p className="text-xs text-gray-500">
                {loading ? "Loading…" : "No open time this month. Try the next month."}
              </p>
            ) : (
              <>
                <p className="mb-2 flex items-center gap-1.5 text-sm font-bold text-gray-800">
                  <Clock size={15} className="text-brand" />
                  {WEEKDAY_LABELS_FULL[current.weekday]}, {current.date.day}{" "}
                  {shown.toLocaleDateString("en-IN", { month: "long", timeZone: "UTC" })}
                </p>
                <ul className="flex flex-wrap gap-2">
                  {slots.map((s) => (
                    <li
                      key={`${s.startTime}-${s.endTime}`}
                      className="rounded-lg border border-emerald-200 bg-white px-3 py-1.5 text-xs font-semibold text-emerald-800"
                    >
                      {formatSlotRange(s)}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
