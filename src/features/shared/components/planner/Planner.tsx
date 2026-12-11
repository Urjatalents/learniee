"use client";

import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Search } from "lucide-react";

import type { CalEvent } from "@/features/parent/components/calendar/calendarLogic";
import { KID_PALETTE } from "@/features/parent/components/home/homeLogic";
import ErrorBanner from "@/features/shared/components/ErrorBanner";
import AgendaList from "@/features/shared/components/planner/AgendaList";
import BlockDialog from "@/features/shared/components/planner/BlockDialog";
import MonthPlan from "@/features/shared/components/planner/MonthPlan";
import TimeGrid from "@/features/shared/components/planner/TimeGrid";
import {
  buildBlocks,
  clashingIds,
  clockLabel,
  dateKeyOf,
  endMinute,
  minutesOfDay,
  monthOf,
  rangeDays,
  rangeTitle,
  shiftAnchor,
  toIstWall,
  type PlanBlock,
  type PlannerView,
} from "@/features/shared/components/planner/plannerLogic";
import { useCalendarMonths } from "@/features/shared/hooks/useCalendarMonths";
import type { CalendarOccurrence } from "@/features/shared/types/calendar";
import { timeToMinutes, type AvailabilitySlot } from "@/features/shared/utils/availability";
import { subtractRanges, type MinuteRange } from "@/features/shared/utils/freeTime";

const VIEWS: { value: PlannerView; label: string }[] = [
  { value: "day", label: "Day" },
  { value: "week", label: "Week" },
  { value: "month", label: "Month" },
  { value: "agenda", label: "Agenda" },
];

const ICON_BTN =
  "grid size-9 place-items-center rounded-lg border border-pd-line text-pd-ink2 transition-colors hover:bg-pd-b50";

interface Props {
  role: "parent" | "teacher";
  /** Must be a stable (module-level) function. */
  toEvent: (o: CalendarOccurrence) => CalEvent | null;
  demos: CalEvent[];
  /** Extra filter from the page (e.g. one child). */
  include?: (e: CalEvent) => boolean;
  /** Colour per student. Default: one palette colour per student on screen. */
  colorOf?: (studentId: string) => string | null;
  /** Teacher's weekly windows, shaded on the grid. */
  availability?: AvailabilitySlot[];
}

/** Day / week / month / agenda planner shared by the Parent and Teacher calendars. */
export default function Planner({ role, toEvent, demos, include, colorOf, availability }: Props) {
  const isTeacher = role === "teacher";
  const [now, setNow] = useState(() => toIstWall(new Date()));
  const [view, setView] = useState<PlannerView>("week");
  const [anchor, setAnchor] = useState(() => {
    const t = toIstWall(new Date());
    return new Date(t.getFullYear(), t.getMonth(), t.getDate());
  });
  const [open, setOpen] = useState<PlanBlock | null>(null);
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState<"all" | "class" | "demo">("all");

  // A 7-column grid is unreadable on a phone, so start on the day view there.
  useEffect(() => {
    if (window.matchMedia("(max-width: 767px)").matches) setView("day");
  }, []);

  useEffect(() => {
    const id = setInterval(() => setNow(toIstWall(new Date())), 60_000);
    return () => clearInterval(id);
  }, []);

  const days = useMemo(() => rangeDays(view, anchor), [view, anchor]);
  // The day view also shows its week as a strip, so load those months too.
  const months = useMemo(() => {
    const needed = view === "day" ? rangeDays("week", anchor) : days;
    return [...new Set(needed.map(monthOf))];
  }, [view, anchor, days]);

  const { occurrences, loading, error } = useCalendarMonths(role, months);

  const events = useMemo(() => {
    const q = query.trim().toLowerCase();

    return [...occurrences.map(toEvent), ...demos]
      .filter((e): e is CalEvent => e !== null)
      .filter((e) => (include ? include(e) : true))
      .filter((e) => kind === "all" || e.kind === kind)
      .filter((e) => !q || `${e.studentName} ${e.title} ${e.subject} ${e.teacherName}`.toLowerCase().includes(q));
  }, [occurrences, toEvent, demos, include, kind, query]);

  const byDay = useMemo(() => buildBlocks(events, isTeacher), [events, isTeacher]);

  const palette = useMemo(() => {
    const ids = [...new Set(events.map((e) => e.studentId))].sort();
    return new Map(ids.map((id, i) => [id, KID_PALETTE[i % KID_PALETTE.length]]));
  }, [events]);
  const color = colorOf ?? ((id: string) => palette.get(id) ?? null);

  const inRange = days.flatMap((d) => byDay.get(dateKeyOf(d)) ?? []);
  const stats = [
    { label: "Classes", value: inRange.filter((b) => b.members[0].kind === "class").length },
    { label: "Demos", value: inRange.filter((b) => b.members[0].kind === "demo").length },
    {
      label: isTeacher ? "Teaching hours" : "Class hours",
      value: Math.round(inRange.reduce((n, b) => n + (b.hasTime ? endMinute(b) - minutesOfDay(b.start) : 0), 0) / 6) / 10,
    },
    {
      label: "Overlaps",
      value: days.reduce((n, d) => n + clashingIds(byDay.get(dateKeyOf(d)) ?? []).size, 0),
      alert: true,
    },
  ];

  const openDay = (day: Date) => {
    setAnchor(day);
    setView("day");
  };

  // Gaps left in the teacher's weekly hours on the day being viewed.
  const freeGaps = useMemo(() => {
    if (view !== "day" || !availability) return [];

    const windows: MinuteRange[] = availability
      .filter((s) => s.dayOfWeek === anchor.getDay())
      .map((s) => [timeToMinutes(s.startTime) ?? 0, timeToMinutes(s.endTime) ?? 0]);
    const busy: MinuteRange[] = (byDay.get(dateKeyOf(anchor)) ?? [])
      .filter((b) => b.hasTime)
      .map((b) => [minutesOfDay(b.start), endMinute(b)]);

    return subtractRanges(windows, busy);
  }, [view, availability, anchor, byDay]);

  return (
    <div className="mt-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className={ICON_BTN} aria-label="Previous" onClick={() => setAnchor(shiftAnchor(view, anchor, -1))}>
            <ChevronLeft size={18} />
          </button>
          <button type="button" className={ICON_BTN} aria-label="Next" onClick={() => setAnchor(shiftAnchor(view, anchor, 1))}>
            <ChevronRight size={18} />
          </button>
          <button
            type="button"
            onClick={() => setAnchor(new Date(now.getFullYear(), now.getMonth(), now.getDate()))}
            className="h-9 rounded-lg border border-pd-line px-3 text-[13px] font-semibold text-pd-ink2 hover:bg-pd-b50"
          >
            Today
          </button>
          <h2 className="font-heading text-lg font-semibold text-pd-ink">{rangeTitle(view, days)}</h2>
        </div>

        <div className="flex gap-0.5 rounded-full bg-pd-b50 p-1">
          {VIEWS.map((v) => (
            <button
              key={v.value}
              type="button"
              aria-pressed={view === v.value}
              onClick={() => setView(v.value)}
              className={`h-8 rounded-full px-3 text-[13px] ${
                view === v.value ? "bg-white font-semibold text-pd-brand-d" : "font-medium text-pd-ink2"
              }`}
            >
              {v.label}
            </button>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <label className="flex h-9 min-w-0 flex-1 items-center gap-2 rounded-lg border border-pd-line bg-white px-3 sm:max-w-xs">
          <Search size={15} className="shrink-0 text-pd-ink3" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={isTeacher ? "Find a student or course" : "Find a course or teacher"}
            aria-label="Search the calendar"
            className="w-full min-w-0 bg-transparent text-sm outline-none"
          />
        </label>
        <select
          value={kind}
          onChange={(e) => setKind(e.target.value as "all" | "class" | "demo")}
          aria-label="Show"
          className="h-9 rounded-lg border border-pd-line bg-white px-2 text-sm text-pd-ink2"
        >
          <option value="all">Classes and demos</option>
          <option value="class">Classes only</option>
          <option value="demo">Demos only</option>
        </select>
      </div>

      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {stats.map((s) => (
          <div
            key={s.label}
            className={`rounded-xl border border-pd-line px-3 py-2 ${s.alert && s.value > 0 ? "bg-pd-red-bg" : "bg-white"}`}
          >
            <dt className="text-xs text-pd-ink3">{s.label}</dt>
            <dd className="font-heading text-xl font-semibold text-pd-ink">{s.value}</dd>
          </div>
        ))}
      </dl>

      {error && <ErrorBanner size="compact">{error}</ErrorBanner>}

      <div aria-busy={loading} className={`space-y-4 transition-opacity ${loading ? "opacity-60" : ""}`}>
        {view === "day" && (
          <div className="grid grid-cols-7 gap-1.5">
            {rangeDays("week", anchor).map((d) => {
              const on = dateKeyOf(d) === dateKeyOf(anchor);
              const count = (byDay.get(dateKeyOf(d)) ?? []).length;
              return (
                <button
                  key={dateKeyOf(d)}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setAnchor(d)}
                  className={`rounded-xl border py-1.5 text-center ${
                    on ? "border-pd-brand bg-pd-brand text-white" : "border-pd-line bg-white text-pd-ink2"
                  }`}
                >
                  <span className="block text-[11px]">{d.toLocaleDateString("en-IN", { weekday: "short" })}</span>
                  <b className="block text-sm">{d.getDate()}</b>
                  <span className="block text-[11px] opacity-80">{count || "–"}</span>
                </button>
              );
            })}
          </div>
        )}

        {view === "day" && availability && (
          <div className="rounded-xl border border-pd-line bg-pd-green-bg px-3 py-2.5 text-sm text-pd-green">
            <b>Free in your weekly hours: </b>
            {freeGaps.length ? freeGaps.map(([s, e]) => `${clockLabel(s)} – ${clockLabel(e)}`).join(", ") : "none"}
          </div>
        )}

        {(view === "day" || view === "week") && (
          <TimeGrid
            days={days}
            byDay={byDay}
            availability={availability}
            colorOf={color}
            now={now}
            onOpen={setOpen}
            onPickDay={openDay}
          />
        )}
        {view === "month" && <MonthPlan days={days} byDay={byDay} colorOf={color} now={now} onPickDay={openDay} />}
        {view === "agenda" && <AgendaList days={days} byDay={byDay} colorOf={color} onOpen={setOpen} />}
      </div>

      {open && <BlockDialog block={open} onClose={() => setOpen(null)} />}
    </div>
  );
}
