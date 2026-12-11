"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

import type { CalEvent } from "@/features/parent/components/calendar/calendarLogic";
import { KID_PALETTE } from "@/features/parent/components/home/homeLogic";
import ErrorBanner from "@/features/shared/components/ErrorBanner";
import BlockDialog from "@/features/shared/components/planner/BlockDialog";
import MonthPlan from "@/features/shared/components/planner/MonthPlan";
import TimeGrid from "@/features/shared/components/planner/TimeGrid";
import {
  buildBlocks,
  dateKeyOf,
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
import type { AvailabilitySlot } from "@/features/shared/utils/availability";

type SimpleView = Extract<PlannerView, "day" | "week" | "month">;

const VIEWS: { value: SimpleView; label: string }[] = [
  { value: "day", label: "Day" },
  { value: "week", label: "Week" },
  { value: "month", label: "Month" },
];

const ICON_BTN =
  "grid size-9 place-items-center rounded-lg border border-pd-line text-pd-ink2 transition-colors hover:bg-pd-b50";

interface Props {
  role: "parent" | "teacher";
  /** Must be a stable (module-level) function. */
  toEvent: (o: CalendarOccurrence) => CalEvent | null;
  demos: CalEvent[];
  /** Teacher's weekly windows, shaded on the grid. */
  availability?: AvailabilitySlot[];
}

/**
 * Teacher schedule: a week grid by default (day and month on a switch).
 * Classes are coloured by course; open hours are shaded green. Tap a class for details.
 */
export default function Planner({ role, toEvent, demos, availability }: Props) {
  const [now, setNow] = useState(() => toIstWall(new Date()));
  const [view, setView] = useState<SimpleView>("week");
  const [anchor, setAnchor] = useState(() => {
    const t = toIstWall(new Date());
    return new Date(t.getFullYear(), t.getMonth(), t.getDate());
  });
  const [open, setOpen] = useState<PlanBlock | null>(null);

  // A 7-column grid is unreadable on a phone, so start on the day view there.
  useEffect(() => {
    if (window.matchMedia("(max-width: 767px)").matches) setView("day");
  }, []);

  useEffect(() => {
    const id = setInterval(() => setNow(toIstWall(new Date())), 60_000);
    return () => clearInterval(id);
  }, []);

  const days = useMemo(() => rangeDays(view, anchor), [view, anchor]);
  const months = useMemo(() => [...new Set(days.map(monthOf))], [days]);

  const { occurrences, loading, error } = useCalendarMonths(role, months);

  const events = useMemo(
    () => [...occurrences.map(toEvent), ...demos].filter((e): e is CalEvent => e !== null),
    [occurrences, toEvent, demos],
  );
  const byDay = useMemo(() => buildBlocks(events, true), [events]);

  // One colour per course.
  const courses = useMemo(() => [...new Set(events.map((e) => e.title))].sort(), [events]);
  const color = useCallback(
    (e: CalEvent) => KID_PALETTE[Math.max(0, courses.indexOf(e.title)) % KID_PALETTE.length],
    [courses],
  );

  const openDay = (day: Date) => {
    setAnchor(day);
    setView("day");
  };

  return (
    <div className="mt-5 space-y-3">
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

      {error && <ErrorBanner size="compact">{error}</ErrorBanner>}

      <div aria-busy={loading} className={`transition-opacity ${loading ? "opacity-60" : ""}`}>
        {view === "month" ? (
          <MonthPlan days={days} byDay={byDay} colorOf={color} now={now} onPickDay={openDay} />
        ) : (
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
      </div>

      {availability && availability.length > 0 && view !== "month" && (
        <p className="text-xs text-pd-ink3">Green = your open hours.</p>
      )}

      {open && <BlockDialog block={open} onClose={() => setOpen(null)} />}
    </div>
  );
}
