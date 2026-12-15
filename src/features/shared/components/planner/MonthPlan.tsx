"use client";

import type { CalEvent } from "@/features/parent/components/calendar/calendarLogic";
import { kcStyle } from "@/features/parent/components/home/HomeBits";
import {
  blockName,
  clashingIds,
  clockLabel,
  dateKeyOf,
  minutesOfDay,
  type PlanBlock,
} from "@/features/shared/components/planner/plannerLogic";
import type { AvailabilitySlot } from "@/features/shared/utils/availability";
import { WEEKDAY_LABELS } from "@/features/shared/utils/weekdays";

const CHIPS_PER_DAY = 2;

interface Props {
  days: Date[];
  byDay: Map<string, PlanBlock[]>;
  colorOf: (e: CalEvent) => string | null;
  /** Weekly windows: an open day with nothing booked is tinted green. */
  availability?: AvailabilitySlot[];
  now: Date;
  onPickDay: (day: Date) => void;
}

/** Month overview: how loaded each day is. Tapping a day opens it. */
export default function MonthPlan({ days, byDay, colorOf, availability, now, onPickDay }: Props) {
  return (
    <div className="mx-auto max-w-[860px] rounded-2xl border border-pd-line bg-white p-2 sm:p-3">
      <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
        {WEEKDAY_LABELS.map((d) => (
          <div key={d} className="py-1 text-center text-[11px] font-semibold text-pd-ink3">
            {d}
          </div>
        ))}

        {Array.from({ length: days[0].getDay() }, (_, i) => (
          <div key={`pad-${i}`} />
        ))}

        {days.map((d) => {
          const key = dateKeyOf(d);
          const list = byDay.get(key) ?? [];
          const today = key === dateKeyOf(now);
          const clash = clashingIds(list).size > 0;
          const openDay = list.length === 0 && !!availability?.some((s) => s.dayOfWeek === d.getDay());

          return (
            <button
              key={key}
              type="button"
              onClick={() => onPickDay(d)}
              aria-label={`${d.toLocaleDateString("en-IN", { day: "numeric", month: "long" })}, ${list.length} booked`}
              className={`flex min-h-12 min-w-0 flex-col gap-0.5 rounded-lg border px-1 py-0.5 text-left transition-colors hover:bg-pd-b50 sm:min-h-[76px] ${
                clash ? "border-pd-red" : "border-pd-line"
              } ${openDay ? "bg-pd-green-bg" : ""}`}
            >
              <span className="flex items-center justify-between gap-1">
                <span
                  className={`grid size-5 place-items-center rounded-full text-[11px] font-semibold ${
                    today ? "bg-pd-brand text-white" : "text-pd-ink2"
                  }`}
                >
                  {d.getDate()}
                </span>
                {list.length > 0 && (
                  <span className="rounded-full bg-pd-b100 px-1.5 text-[11px] font-semibold text-pd-brand-d">
                    {list.length}
                  </span>
                )}
              </span>

              <span className="flex min-w-0 flex-col gap-0.5 max-sm:hidden">
                {list.slice(0, CHIPS_PER_DAY).map((b) => (
                  <span
                    key={b.id}
                    style={kcStyle(b.members.length > 1 ? null : colorOf(b.members[0]))}
                    className="truncate rounded bg-[color-mix(in_srgb,var(--kc)_14%,#fff)] px-1 text-[11px] text-pd-ink2"
                  >
                    <b className="text-(--kc)">{b.hasTime ? clockLabel(minutesOfDay(b.start)) : "•"}</b> {blockName(b)}
                  </span>
                ))}
                {list.length > CHIPS_PER_DAY && (
                  <span className="px-1 text-[11px] font-semibold text-pd-ink3">+{list.length - CHIPS_PER_DAY} more</span>
                )}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
