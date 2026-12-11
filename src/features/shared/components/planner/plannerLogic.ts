import type { CalEvent } from "@/features/parent/components/calendar/calendarLogic";
import { PLATFORM_UTC_OFFSET_MINUTES } from "@/lib/platformConfig";

export type PlannerView = "day" | "week" | "month" | "agenda";

/** Days listed by the agenda view, from the anchor date. */
export const AGENDA_DAYS = 14;

/**
 * One block on the planner: a single class/demo, or a group class (several
 * students of one course at the same time). `start`/`end` hold IST wall-clock
 * time in the Date's local fields, so the grid reads the same in any browser.
 */
export interface PlanBlock {
  id: string;
  start: Date;
  end: Date;
  hasTime: boolean;
  members: CalEvent[];
}

const pad = (n: number) => String(n).padStart(2, "0");

export const dateKeyOf = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const monthOf = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
export const addDaysTo = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
export const minutesOfDay = (d: Date) => d.getHours() * 60 + d.getMinutes();

/** A real instant as an IST wall-clock Date. */
export function toIstWall(d: Date): Date {
  const s = new Date(d.getTime() + PLATFORM_UTC_OFFSET_MINUTES * 60_000);
  return new Date(s.getUTCFullYear(), s.getUTCMonth(), s.getUTCDate(), s.getUTCHours(), s.getUTCMinutes());
}

export function clockLabel(minutes: number): string {
  const h = Math.floor(minutes / 60) % 24;
  const m = minutes % 60;
  return `${h % 12 === 0 ? 12 : h % 12}${m ? `:${pad(m)}` : ""} ${h < 12 ? "AM" : "PM"}`;
}

export const timeRange = (b: PlanBlock) =>
  b.hasTime ? `${clockLabel(minutesOfDay(b.start))} – ${clockLabel(minutesOfDay(b.end))}` : "Time not set";

export const blockName = (b: PlanBlock) =>
  b.members.length > 1 ? `Group · ${b.members.length} students` : b.members[0].studentName;

export function rangeDays(view: PlannerView, anchor: Date): Date[] {
  if (view === "day") return [anchor];

  if (view === "month") {
    const y = anchor.getFullYear();
    const m = anchor.getMonth();
    const total = new Date(y, m + 1, 0).getDate();
    return Array.from({ length: total }, (_, i) => new Date(y, m, i + 1));
  }

  const first = view === "week" ? addDaysTo(anchor, -anchor.getDay()) : anchor;
  return Array.from({ length: view === "week" ? 7 : AGENDA_DAYS }, (_, i) => addDaysTo(first, i));
}

export function shiftAnchor(view: PlannerView, anchor: Date, delta: number): Date {
  if (view === "month") return new Date(anchor.getFullYear(), anchor.getMonth() + delta, 1);
  const step = view === "day" ? 1 : view === "week" ? 7 : AGENDA_DAYS;
  return addDaysTo(anchor, delta * step);
}

export function rangeTitle(view: PlannerView, days: Date[]): string {
  const first = days[0];
  const last = days[days.length - 1];
  const short: Intl.DateTimeFormatOptions = { day: "numeric", month: "short" };

  if (view === "day") {
    return first.toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  }
  if (view === "month") return first.toLocaleDateString("en-IN", { month: "long", year: "numeric" });

  return `${first.toLocaleDateString("en-IN", short)} – ${last.toLocaleDateString("en-IN", { ...short, year: "numeric" })}`;
}

/** Events -> blocks by day. With `mergeGroups`, same course + same time becomes one block. */
export function buildBlocks(events: CalEvent[], mergeGroups: boolean): Map<string, PlanBlock[]> {
  const blocks = new Map<string, PlanBlock>();

  for (const e of events) {
    // Legacy classes (no real instant, no link) are already wall-clock.
    const isInstant = e.kind === "demo" || e.href !== null;
    const start = isInstant ? toIstWall(e.start) : e.start;
    const end = isInstant ? toIstWall(e.end) : e.end;
    const id =
      mergeGroups && e.kind === "class" && e.courseId && e.hasTime
        ? `${e.courseId}-${start.getTime()}-${end.getTime()}`
        : e.id;

    const found = blocks.get(id);
    if (found) found.members.push(e);
    else blocks.set(id, { id, start, end, hasTime: e.hasTime, members: [e] });
  }

  const byDay = new Map<string, PlanBlock[]>();
  for (const b of [...blocks.values()].sort((a, z) => a.start.getTime() - z.start.getTime())) {
    const k = dateKeyOf(b.start);
    byDay.set(k, [...(byDay.get(k) ?? []), b]);
  }
  return byDay;
}

/** End minute within the block's own day (a class running past midnight stops at 24:00). */
export const endMinute = (b: PlanBlock) =>
  dateKeyOf(b.end) === dateKeyOf(b.start) ? minutesOfDay(b.end) : 24 * 60;

/** Ids of timed blocks that overlap another block on the same day. */
export function clashingIds(dayBlocks: PlanBlock[]): Set<string> {
  const ids = new Set<string>();
  const timed = dayBlocks.filter((b) => b.hasTime);

  for (let i = 0; i < timed.length; i++) {
    for (let j = i + 1; j < timed.length; j++) {
      if (minutesOfDay(timed[j].start) < endMinute(timed[i]) && minutesOfDay(timed[i].start) < endMinute(timed[j])) {
        ids.add(timed[i].id);
        ids.add(timed[j].id);
      }
    }
  }
  return ids;
}

/** Side-by-side lanes for overlapping blocks. Input must be sorted by start. */
export function layoutLanes(dayBlocks: PlanBlock[]) {
  const out: { block: PlanBlock; lane: number; lanes: number }[] = [];
  let cluster: { block: PlanBlock; lane: number }[] = [];
  let laneEnds: number[] = [];
  let clusterEnd = -1;

  const flush = () => {
    for (const c of cluster) out.push({ ...c, lanes: laneEnds.length });
    cluster = [];
    laneEnds = [];
  };

  for (const block of dayBlocks.filter((b) => b.hasTime)) {
    const start = minutesOfDay(block.start);
    // Very short classes still take 30 minutes of height, so lanes use that too.
    const end = Math.max(endMinute(block), start + 30);

    if (cluster.length && start >= clusterEnd) flush();

    let lane = laneEnds.findIndex((e) => e <= start);
    if (lane < 0) lane = laneEnds.length;
    laneEnds[lane] = end;
    clusterEnd = cluster.length ? Math.max(clusterEnd, end) : end;
    cluster.push({ block, lane });
  }
  flush();

  return out;
}
