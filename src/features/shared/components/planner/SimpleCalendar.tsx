"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { CalendarCheck, CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";

import type { CalEvent } from "@/features/parent/components/calendar/calendarLogic";
import { kcStyle } from "@/features/parent/components/home/HomeBits";
import ErrorBanner from "@/features/shared/components/ErrorBanner";
import {
  buildBlocks,
  clockLabel,
  dateKeyOf,
  endMinute,
  minutesOfDay,
  monthOf,
  rangeDays,
  timeRange,
  toIstWall,
  type PlanBlock,
} from "@/features/shared/components/planner/plannerLogic";
import { useCalendarMonths } from "@/features/shared/hooks/useCalendarMonths";
import type { CalendarOccurrence } from "@/features/shared/types/calendar";
import { WEEKDAY_LABELS } from "@/features/shared/utils/weekdays";

const NAV_BTN =
  "grid size-8 place-items-center rounded-full text-pd-ink2 transition-colors hover:bg-pd-b50";
const DOTS_PER_DAY = 3;

interface Props {
  /** Must be a stable (module-level) function. */
  toEvent: (o: CalendarOccurrence) => CalEvent | null;
  demos: CalEvent[];
  include?: (e: CalEvent) => boolean;
  colorOf: (studentId: string) => string | null;
}

const STATE_PILL = {
  upcoming: null,
  held: { text: "Held", cls: "bg-pd-green-bg text-pd-green" },
  missed: { text: "Missed", cls: "bg-pd-amber-bg text-pd-amber" },
} as const;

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
  // The next month is loaded too, so "Next class" is rarely empty at month end.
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

  const whenLabel = (b: PlanBlock) =>
    `${dateKeyOf(b.start) === todayKey ? "Today" : b.start.toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "short" })}, ${b.hasTime ? clockLabel(minutesOfDay(b.start)) : "time not set"}`;

  return (
    <div className="mx-auto mt-4 max-w-[620px] space-y-3">
      {nextUp && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-pd-brand p-3 text-white sm:p-4">
          <button
            type="button"
            onClick={() => {
              setAnchor(new Date(nextUp.start.getFullYear(), nextUp.start.getMonth(), 1));
              setSelected(dateKeyOf(nextUp.start));
            }}
            className="min-w-0 text-left"
          >
            <small className="flex items-center gap-1.5 text-xs font-semibold text-white/80">
              <CalendarCheck size={14} /> Next class
            </small>
            <b className="mt-0.5 block truncate font-heading text-lg font-semibold">
              {nextUp.members[0].title}
            </b>
            <span className="block truncate text-sm text-white/85">
              {nextUp.members[0].studentName} · {whenLabel(nextUp)}
            </span>
          </button>
          {nextUp.members[0].href && (
            <Link
              href={nextUp.members[0].href}
              className="shrink-0 rounded-full bg-white px-5 py-2 text-sm font-semibold text-pd-brand-d hover:bg-pd-b50"
            >
              Open
            </Link>
          )}
        </div>
      )}

      {error && <ErrorBanner size="compact">{error}</ErrorBanner>}

      <section
        aria-busy={loading}
        className={`rounded-2xl border border-pd-line bg-white p-2.5 shadow-sm transition-opacity sm:p-4 ${loading ? "opacity-60" : ""}`}
      >
        <div className="mb-3 flex items-center justify-between gap-2">
          <button type="button" className={NAV_BTN} aria-label="Previous month" onClick={() => move(-1)}>
            <ChevronLeft size={18} />
          </button>
          <div className="flex items-center gap-3">
            <h2 className="font-heading text-base font-semibold text-pd-ink">
              {anchor.toLocaleDateString("en-IN", { month: "long", year: "numeric" })}
            </h2>
            {!(onCurrentMonth && selected === todayKey) && (
              <button
                type="button"
                onClick={goToday}
                className="rounded-full bg-pd-b50 px-3 py-1 text-xs font-semibold text-pd-brand-d hover:bg-pd-b100"
              >
                Today
              </button>
            )}
          </div>
          <button type="button" className={NAV_BTN} aria-label="Next month" onClick={() => move(1)}>
            <ChevronRight size={18} />
          </button>
        </div>

        <div className="grid grid-cols-7 gap-1">
          {WEEKDAY_LABELS.map((d) => (
            <div key={d} className="pb-1 text-center text-[11px] font-semibold uppercase tracking-wide text-pd-ink3">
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
                className={`flex h-10 min-w-0 flex-col items-center justify-center gap-0.5 rounded-xl text-[13px] font-semibold sm:h-11 transition-colors ${
                  on
                    ? "bg-pd-brand text-white"
                    : today
                      ? "bg-pd-b50 text-pd-brand-d ring-2 ring-pd-brand"
                      : list.length
                        ? "bg-pd-b50 text-pd-ink hover:bg-pd-b100"
                        : "text-pd-ink2 hover:bg-pd-b50"
                }`}
              >
                {d.getDate()}
                <span className="flex h-1.5 items-center gap-0.5">
                  {list.slice(0, DOTS_PER_DAY).map((b) => (
                    <i
                      key={b.id}
                      style={kcStyle(colorOf(b.members[0].studentId))}
                      className={`size-1.5 rounded-full ${on ? "bg-white" : "bg-(--kc)"}`}
                    />
                  ))}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      <section>
        <h3 className="mb-2 flex items-baseline justify-between px-1">
          <span className="font-heading text-base font-semibold text-pd-ink">
            {selected === todayKey
              ? "Today"
              : selectedDate.toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" })}
          </span>
          <span className="text-sm text-pd-ink3">
            {dayList.length ? `${dayList.length} ${dayList.length === 1 ? "class" : "classes"}` : ""}
          </span>
        </h3>

        {dayList.length === 0 ? (
          <div className="grid place-items-center gap-1 rounded-3xl border border-dashed border-pd-line2 bg-white px-4 py-10 text-center">
            <CalendarDays size={28} className="text-pd-ink3" />
            <p className="text-sm font-semibold text-pd-ink2">No classes this day</p>
          </div>
        ) : (
          <ul className="space-y-2">
            {dayList.map((b) => {
              const m = b.members[0];
              const pill = STATE_PILL[m.state];
              return (
                <li
                  key={b.id}
                  style={kcStyle(colorOf(m.studentId))}
                  className="flex items-center gap-3 rounded-2xl border border-pd-line bg-white p-3 sm:gap-4 sm:p-4"
                >
                  <span className="w-16 shrink-0 text-center">
                    <b className="block font-heading text-base font-semibold text-pd-ink">
                      {b.hasTime ? clockLabel(minutesOfDay(b.start)) : "—"}
                    </b>
                    {b.hasTime && <small className="block text-[11px] text-pd-ink3">to {clockLabel(endMinute(b))}</small>}
                  </span>
                  <i className="h-11 w-1 shrink-0 rounded-full bg-(--kc)" />
                  <span className="min-w-0 flex-1">
                    <b className="block truncate text-sm font-semibold text-pd-ink">{m.title}</b>
                    <small className="block truncate text-xs text-pd-ink3">
                      {[m.studentName, m.teacherName].filter(Boolean).join(" · ")}
                    </small>
                    <span className="mt-1 flex flex-wrap gap-1.5">
                      {m.kind === "demo" && (
                        <span className="rounded-full bg-pd-b50 px-2 py-0.5 text-[11px] font-semibold text-pd-brand-d">Demo</span>
                      )}
                      {pill && (
                        <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${pill.cls}`}>{pill.text}</span>
                      )}
                    </span>
                  </span>
                  {m.href && (
                    <Link
                      href={m.href}
                      aria-label={`Open ${m.title}, ${timeRange(b)}`}
                      className="shrink-0 rounded-full bg-pd-b50 px-4 py-2 text-sm font-semibold text-pd-brand-d hover:bg-pd-b100"
                    >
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
