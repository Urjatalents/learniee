"use client";

import type { CalEvent } from "@/features/parent/components/calendar/calendarLogic";
import { kcStyle } from "@/features/parent/components/home/HomeBits";
import {
  blockName,
  clashingIds,
  clockLabel,
  dateKeyOf,
  endMinute,
  layoutLanes,
  minutesOfDay,
  timeRange,
  type PlanBlock,
} from "@/features/shared/components/planner/plannerLogic";
import { timeToMinutes, type AvailabilitySlot } from "@/features/shared/utils/availability";

const DEFAULT_FIRST_HOUR = 8;
const DEFAULT_LAST_HOUR = 20;

interface Props {
  days: Date[];
  byDay: Map<string, PlanBlock[]>;
  /** Weekly windows to shade (teacher only). */
  availability?: AvailabilitySlot[];
  colorOf: (e: CalEvent) => string | null;
  /** IST wall-clock "now". */
  now: Date;
  onOpen: (block: PlanBlock) => void;
  onPickDay: (day: Date) => void;
}

/** Hour-by-hour grid for the week and day views. */
export default function TimeGrid({ days, byDay, availability = [], colorOf, now, onOpen, onPickDay }: Props) {
  const single = days.length === 1;
  const hourPx = single ? 72 : 56;
  const all = days.flatMap((d) => byDay.get(dateKeyOf(d)) ?? []);
  const timed = all.filter((b) => b.hasTime);

  const starts = [
    ...timed.map((b) => minutesOfDay(b.start)),
    ...availability.map((s) => timeToMinutes(s.startTime) ?? DEFAULT_FIRST_HOUR * 60),
  ];
  const ends = [
    ...timed.map(endMinute),
    ...availability.map((s) => timeToMinutes(s.endTime) ?? DEFAULT_LAST_HOUR * 60),
  ];
  const firstHour = Math.min(DEFAULT_FIRST_HOUR, ...starts.map((m) => Math.floor(m / 60)));
  const lastHour = Math.min(24, Math.max(DEFAULT_LAST_HOUR, ...ends.map((m) => Math.ceil(m / 60))));
  const hours = Array.from({ length: lastHour - firstHour }, (_, i) => firstHour + i);
  const top = (minutes: number) => ((minutes - firstHour * 60) / 60) * hourPx;

  const columns = { gridTemplateColumns: `56px repeat(${days.length}, minmax(0, 1fr))` };
  const hasUntimed = all.some((b) => !b.hasTime);

  return (
    <div className="overflow-x-auto rounded-2xl border border-pd-line bg-white">
      <div className={single ? "" : "min-w-[760px]"}>
        <div className="grid border-b border-pd-line" style={columns}>
          <div className="px-2 py-3 text-[11px] font-semibold text-pd-ink3">IST</div>
          {days.map((d) => {
            const list = byDay.get(dateKeyOf(d)) ?? [];
            const count = list.length;
            const today = dateKeyOf(d) === dateKeyOf(now);
            const open = availability
              .filter((s) => s.dayOfWeek === d.getDay())
              .reduce((n, s) => n + Math.max(0, (timeToMinutes(s.endTime) ?? 0) - (timeToMinutes(s.startTime) ?? 0)), 0);
            const booked = list.filter((b) => b.hasTime).reduce((n, b) => n + endMinute(b) - minutesOfDay(b.start), 0);
            const load = open > 0 ? Math.min(1, booked / open) : 0;
            return (
              <button
                key={dateKeyOf(d)}
                type="button"
                onClick={() => onPickDay(d)}
                className="border-l border-pd-line px-1 py-2 text-center transition-colors hover:bg-pd-b50"
              >
                <span className="block text-[11px] font-semibold uppercase text-pd-ink3">
                  {d.toLocaleDateString("en-IN", { weekday: "short" })}
                </span>
                <span
                  className={`mx-auto grid size-7 place-items-center rounded-full text-sm font-semibold ${
                    today ? "bg-pd-brand text-white" : "text-pd-ink"
                  }`}
                >
                  {d.getDate()}
                </span>
                <span className="block text-[11px] text-pd-ink3">{count ? `${count} booked` : open > 0 ? "Free" : "—"}</span>
                {open > 0 && (
                  <span
                    className="mx-auto mt-1 block h-1 w-10 max-w-full overflow-hidden rounded-full bg-pd-green-bg"
                    title={`${Math.round(booked / 6) / 10}h booked of ${Math.round(open / 6) / 10}h open`}
                  >
                    <i className={`block h-full rounded-full ${load >= 1 ? "bg-pd-red" : "bg-pd-green"}`} style={{ width: `${load * 100}%` }} />
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {hasUntimed && (
          <div className="grid border-b border-pd-line" style={columns}>
            <div className="px-2 py-2 text-[11px] text-pd-ink3">No time</div>
            {days.map((d) => (
              <div key={dateKeyOf(d)} className="space-y-1 border-l border-pd-line p-1">
                {(byDay.get(dateKeyOf(d)) ?? [])
                  .filter((b) => !b.hasTime)
                  .map((b) => (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => onOpen(b)}
                      className="block w-full truncate rounded-md bg-pd-b50 px-1.5 py-1 text-left text-[11px] font-medium text-pd-ink2"
                    >
                      {blockName(b)}
                    </button>
                  ))}
              </div>
            ))}
          </div>
        )}

        <div className="grid" style={columns}>
          <div>
            {hours.map((h) => (
              <div key={h} style={{ height: hourPx }} className="px-2 pt-1 text-[11px] text-pd-ink3">
                {clockLabel(h * 60)}
              </div>
            ))}
          </div>

          {days.map((d) => {
            const key = dateKeyOf(d);
            const dayBlocks = byDay.get(key) ?? [];
            const clashes = clashingIds(dayBlocks);
            const nowTop = top(minutesOfDay(now));

            return (
              <div key={key} className="relative border-l border-pd-line" style={{ height: hours.length * hourPx }}>
                {availability
                  .filter((s) => s.dayOfWeek === d.getDay())
                  .map((s) => {
                    const a = timeToMinutes(s.startTime) ?? 0;
                    const b = timeToMinutes(s.endTime) ?? 0;
                    return (
                      <div
                        key={s.startTime}
                        className="absolute inset-x-0 bg-pd-green-bg"
                        style={{ top: top(a), height: top(b) - top(a) }}
                      />
                    );
                  })}

                {hours.map((h, i) => (
                  <div key={h} className="absolute inset-x-0 border-t border-pd-line/70" style={{ top: i * hourPx }} />
                ))}

                {layoutLanes(dayBlocks).map(({ block, lane, lanes }) => {
                  const start = minutesOfDay(block.start);
                  const height = Math.max(top(endMinute(block)) - top(start), hourPx / 2) - 2;
                  const first = block.members[0];
                  const done = first.state !== "upcoming" || block.end < now;

                  return (
                    <button
                      key={block.id}
                      type="button"
                      onClick={() => onOpen(block)}
                      title={`${timeRange(block)} · ${blockName(block)} · ${first.title}`}
                      style={{
                        ...kcStyle(block.members.length > 1 ? null : colorOf(first)),
                        top: top(start) + 1,
                        height,
                        left: `calc(${(lane / lanes) * 100}% + 2px)`,
                        width: `calc(${100 / lanes}% - 4px)`,
                      }}
                      className={`absolute z-10 flex flex-col overflow-hidden rounded-lg border-l-4 border-(--kc) bg-[color-mix(in_srgb,var(--kc)_14%,#fff)] px-1.5 py-0.5 text-left leading-tight ${
                        done ? "opacity-60" : ""
                      } ${clashes.has(block.id) ? "ring-2 ring-pd-red" : ""}`}
                    >
                      <b className="truncate text-[11px] font-semibold text-pd-ink">
                        {blockName(block)}
                        {first.kind === "demo" ? " · Demo" : ""}
                      </b>
                      {height > 30 && <span className="truncate text-[11px] text-pd-ink2">{timeRange(block)}</span>}
                      {height > 46 && <span className="truncate text-[11px] text-pd-ink3">{first.title}</span>}
                    </button>
                  );
                })}

                {key === dateKeyOf(now) && nowTop >= 0 && nowTop <= hours.length * hourPx && (
                  <div className="pointer-events-none absolute inset-x-0 z-20 border-t-2 border-pd-red" style={{ top: nowTop }} />
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
