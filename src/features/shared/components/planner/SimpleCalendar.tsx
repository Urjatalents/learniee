"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";

import type { CalEvent } from "@/features/parent/components/calendar/calendarLogic";
import { kcStyle } from "@/features/parent/components/home/HomeBits";
import ErrorBanner from "@/features/shared/components/ErrorBanner";
import {
  buildBlocks,
  dateKeyOf,
  monthOf,
  rangeDays,
  timeRange,
  toIstWall,
  type PlanBlock,
} from "@/features/shared/components/planner/plannerLogic";
import { useCalendarMonths } from "@/features/shared/hooks/useCalendarMonths";
import type { CalendarOccurrence } from "@/features/shared/types/calendar";
import { WEEKDAY_LABELS } from "@/features/shared/utils/weekdays";

const ICON_BTN =
  "grid size-9 place-items-center rounded-lg border border-pd-line text-pd-ink2 transition-colors hover:bg-pd-b50";
const DOTS_PER_DAY = 3;
const STATE_LABEL = { upcoming: "", held: "Held", missed: "Missed" } as const;

interface Props {
  /** Must be a stable (module-level) function. */
  toEvent: (o: CalendarOccurrence) => CalEvent | null;
  demos: CalEvent[];
  include?: (e: CalEvent) => boolean;
  colorOf: (studentId: string) => string | null;
}

/**
 * Parent calendar: one month, a dot per class, tap a day to read it.
 * No search, filters or hour grid — a parent has a handful of classes.
 */
export default function SimpleCalendar({ toEvent, demos, include, colorOf }: Props) {
  const [now, setNow] = useState(() => toIstWall(new Date()));
  const [anchor, setAnchor] = useState(() => {
    const t = toIstWall(new Date());
    return new Date(t.getFullYear(), t.getMonth(), 1);
  });
  const [selected, setSelected] = useState(() => dateKeyOf(toIstWall(new Date())));

  useEffect(() => {
    const id = setInterval(() => setNow(toIstWall(new Date())), 60_000);
    return () => clearInterval(id);
  }, []);

  const days = useMemo(() => rangeDays("month", anchor), [anchor]);
  const onCurrentMonth = monthOf(anchor) === monthOf(now);
  // The month after this one is loaded too, so "Next class" is rarely empty at month end.
  const months = useMemo(() => {
    const next = new Date(anchor.getFullYear(), anchor.getMonth() + 1, 1);
    return onCurrentMonth ? [monthOf(anchor), monthOf(next)] : [monthOf(anchor)];
  }, [anchor, onCurrentMonth]);

  const { occurrences, loading, error } = useCalendarMonths("parent", months);

  const byDay = useMemo(() => {
    const events = [...occurrences.map(toEvent), ...demos]
      .filter((e): e is CalEvent => e !== null)
      .filter((e) => (include ? include(e) : true));
    return buildBlocks(events, false);
  }, [occurrences, toEvent, demos, include]);

  const nextUp = useMemo(() => {
    const all = [...byDay.values()].flat().filter((b) => b.members[0].state === "upcoming" && b.end >= now);
    return all.sort((a, z) => a.start.getTime() - z.start.getTime())[0] ?? null;
  }, [byDay, now]);

  const todayKey = dateKeyOf(now);
  const dayList = byDay.get(selected) ?? [];
  const selectedDate = new Date(`${selected}T00:00:00`);

  const move = (delta: number) => {
    const next = new Date(anchor.getFullYear(), anchor.getMonth() + delta, 1);
    setAnchor(next);
    setSelected(monthOf(next) === monthOf(now) ? todayKey : dateKeyOf(next));
  };

  const goToday = () => {
    setAnchor(new Date(now.getFullYear(), now.getMonth(), 1));
    setSelected(todayKey);
  };

  const nextLabel = (b: PlanBlock) =>
    `${dateKeyOf(b.start) === todayKey ? "Today" : b.start.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" })} · ${timeRange(b)}`;

  return (
    <div className="mt-5 space-y-4">
      {nextUp && (
        <button
          type="button"
          onClick={() => {
            setAnchor(new Date(nextUp.start.getFullYear(), nextUp.start.getMonth(), 1));
            setSelected(dateKeyOf(nextUp.start));
          }}
          style={kcStyle(colorOf(nextUp.members[0].studentId))}
          className="flex w-full items-center gap-3 rounded-2xl border border-pd-line border-l-4 border-l-(--kc) bg-white px-4 py-3 text-left transition-colors hover:bg-pd-b50"
        >
          <span className="min-w-0 flex-1">
            <small className="block text-xs font-semibold text-pd-ink3">Next class</small>
            <b className="block truncate text-sm font-semibold text-pd-ink">
              {nextUp.members[0].studentName} · {nextUp.members[0].title}
            </b>
            <span className="block truncate text-xs text-pd-ink2">{nextLabel(nextUp)} IST</span>
          </span>
        </button>
      )}

      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <button type="button" className={ICON_BTN} aria-label="Previous month" onClick={() => move(-1)}>
            <ChevronLeft size={18} />
          </button>
          <button type="button" className={ICON_BTN} aria-label="Next month" onClick={() => move(1)}>
            <ChevronRight size={18} />
          </button>
          <h2 className="font-heading text-lg font-semibold text-pd-ink">
            {anchor.toLocaleDateString("en-IN", { month: "long", year: "numeric" })}
          </h2>
        </div>
        <button
          type="button"
          onClick={goToday}
          className="h-9 rounded-lg border border-pd-line px-3 text-[13px] font-semibold text-pd-ink2 hover:bg-pd-b50"
        >
          Today
        </button>
      </div>

      {error && <ErrorBanner size="compact">{error}</ErrorBanner>}

      <div
        aria-busy={loading}
        className={`rounded-2xl border border-pd-line bg-white p-2 transition-opacity sm:p-4 ${loading ? "opacity-60" : ""}`}
      >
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
            const on = key === selected;
            const today = key === todayKey;

            return (
              <button
                key={key}
                type="button"
                aria-pressed={on}
                onClick={() => setSelected(key)}
                aria-label={`${d.toLocaleDateString("en-IN", { day: "numeric", month: "long" })}, ${list.length} ${list.length === 1 ? "class" : "classes"}`}
                className={`flex h-14 min-w-0 flex-col items-center justify-start gap-1 rounded-xl border py-1.5 transition-colors sm:h-16 ${
                  on ? "border-pd-brand bg-pd-b50" : "border-transparent hover:bg-pd-b50"
                }`}
              >
                <span
                  className={`grid size-7 place-items-center rounded-full text-sm font-semibold ${
                    today ? "bg-pd-brand text-white" : "text-pd-ink"
                  }`}
                >
                  {d.getDate()}
                </span>
                <span className="flex h-2 items-center gap-0.5">
                  {list.slice(0, DOTS_PER_DAY).map((b) => (
                    <i
                      key={b.id}
                      style={kcStyle(colorOf(b.members[0].studentId))}
                      className="size-1.5 rounded-full bg-(--kc)"
                    />
                  ))}
                  {list.length > DOTS_PER_DAY && <b className="text-[10px] leading-none text-pd-ink3">+</b>}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <section className="overflow-hidden rounded-2xl border border-pd-line bg-white">
        <h3 className="flex justify-between bg-pd-b50 px-4 py-2.5 text-sm font-semibold text-pd-ink">
          {selectedDate.toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" })}
          <span className="font-medium text-pd-ink3">
            {dayList.length ? `${dayList.length} ${dayList.length === 1 ? "class" : "classes"}` : ""}
          </span>
        </h3>

        {dayList.length === 0 ? (
          <p className="px-4 py-6 text-center text-sm text-pd-ink3">No classes on this day.</p>
        ) : (
          <ul>
            {dayList.map((b) => {
              const m = b.members[0];
              return (
                <li
                  key={b.id}
                  style={kcStyle(colorOf(m.studentId))}
                  className="flex items-center gap-3 border-t border-pd-line px-4 py-3 first:border-t-0"
                >
                  <i className="h-10 w-1 shrink-0 rounded-full bg-(--kc)" />
                  <span className="min-w-0 flex-1">
                    <b className="block text-xs font-semibold text-pd-ink2">{timeRange(b)} IST</b>
                    <b className="block truncate text-sm font-semibold text-pd-ink">{m.studentName}</b>
                    <small className="block truncate text-xs text-pd-ink3">
                      {[m.title, m.teacherName, m.kind === "demo" ? "Demo" : "", STATE_LABEL[m.state]]
                        .filter(Boolean)
                        .join(" · ")}
                    </small>
                  </span>
                  {m.href && (
                    <Link href={m.href} className="shrink-0 text-sm font-semibold text-pd-brand hover:underline">
                      Open
                    </Link>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
