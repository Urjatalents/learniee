import {
  fitsAvailability,
  minutesToTime,
  timeToMinutes,
  type AvailabilitySlot,
} from "@/features/shared/utils/availability";

/**
 * Free-time maths (pure, no database) — a teacher's weekly windows minus
 * the classes already booked in them. Never stored: the server works it
 * out from the live data every time it is asked, so it cannot drift.
 * Times are platform-timezone (IST) wall-clock "HH:mm"; `dayOfWeek` 0 = Sunday.
 */

/** Length of a demo, used when a demo is checked against free time. */
export const DEMO_SESSION_MINUTES = 60;

/**
 * Smallest leftover worth showing. The shortest class a teacher can offer
 * is 30 minutes, so a shorter gap can never hold one.
 */
export const MIN_FREE_WINDOW_MINUTES = 30;

/** A repeating weekly class: it holds `lengthMinutes` from `startTime` on each listed weekday. */
export interface WeeklyBusyBlock {
  days: number[];
  startTime: string;
  lengthMinutes: number;
}

/** [start, end) in minutes since midnight. */
export type MinuteRange = [number, number];

/**
 * Cuts every busy range out of the windows. Windows come back sorted,
 * and any leftover shorter than `minLength` is dropped.
 */
export function subtractRanges(
  windows: MinuteRange[],
  busy: MinuteRange[],
  minLength = MIN_FREE_WINDOW_MINUTES,
): MinuteRange[] {
  const sortedBusy = busy
    .filter(([s, e]) => e > s)
    .sort((a, b) => a[0] - b[0]);

  const free: MinuteRange[] = [];

  for (const [wStart, wEnd] of [...windows].sort((a, b) => a[0] - b[0])) {
    let cursor = wStart;

    for (const [bStart, bEnd] of sortedBusy) {
      if (bEnd <= cursor) continue;
      if (bStart >= wEnd) break;

      if (bStart > cursor) free.push([cursor, bStart]);
      cursor = Math.max(cursor, bEnd);

      if (cursor >= wEnd) break;
    }

    if (cursor < wEnd) free.push([cursor, wEnd]);
  }

  return free.filter(([s, e]) => e - s >= minLength);
}

/** The busy minute ranges that a set of weekly blocks takes up on one weekday. */
export function busyRangesForDay(blocks: WeeklyBusyBlock[], dayOfWeek: number): MinuteRange[] {
  const ranges: MinuteRange[] = [];

  for (const block of blocks) {
    if (!block.days.includes(dayOfWeek)) continue;

    const start = timeToMinutes(block.startTime);
    if (start == null || block.lengthMinutes <= 0) continue;

    ranges.push([start, start + block.lengthMinutes]);
  }

  return ranges;
}

/**
 * A teacher's weekly windows with the booked classes taken out.
 * Example: a 4–5 PM class inside a 4–8 PM window leaves 5–8 PM.
 */
export function subtractWeeklyBusy(
  slots: AvailabilitySlot[],
  blocks: WeeklyBusyBlock[],
): AvailabilitySlot[] {
  const result: AvailabilitySlot[] = [];

  for (let day = 0; day <= 6; day++) {
    const windows: MinuteRange[] = [];

    for (const slot of slots) {
      if (slot.dayOfWeek !== day) continue;
      const a = timeToMinutes(slot.startTime);
      const b = timeToMinutes(slot.endTime);
      if (a != null && b != null && b > a) windows.push([a, b]);
    }

    if (windows.length === 0) continue;

    for (const [s, e] of subtractRanges(windows, busyRangesForDay(blocks, day))) {
      result.push({ dayOfWeek: day, startTime: minutesToTime(s), endTime: minutesToTime(e) });
    }
  }

  return result;
}

/** Free windows of one weekday after cutting out extra busy minute ranges (demos, one-off classes, "already past"). */
export function subtractRangesFromDay(
  slots: AvailabilitySlot[],
  dayOfWeek: number,
  busy: MinuteRange[],
): AvailabilitySlot[] {
  const windows: MinuteRange[] = [];

  for (const slot of slots) {
    if (slot.dayOfWeek !== dayOfWeek) continue;
    const a = timeToMinutes(slot.startTime);
    const b = timeToMinutes(slot.endTime);
    if (a != null && b != null && b > a) windows.push([a, b]);
  }

  return subtractRanges(windows, busy).map(([s, e]) => ({
    dayOfWeek,
    startTime: minutesToTime(s),
    endTime: minutesToTime(e),
  }));
}

/** A weekly time that a booked class is sitting in. */
export interface HeldTime {
  dayOfWeek: number;
  startTime: string;
  endTime: string;
}

function isCovered(windows: MinuteRange[], [s, e]: MinuteRange): boolean {
  const sorted = [...windows].sort((a, b) => a[0] - b[0]);
  let cursor = s;

  for (const [a, b] of sorted) {
    if (b <= cursor) continue;
    if (a > cursor) return false;
    cursor = b;
    if (cursor >= e) return true;
  }

  return cursor >= e;
}

function windowsForDay(slots: AvailabilitySlot[], day: number): MinuteRange[] {
  const out: MinuteRange[] = [];

  for (const slot of slots) {
    if (slot.dayOfWeek !== day) continue;
    const a = timeToMinutes(slot.startTime);
    const b = timeToMinutes(slot.endTime);
    if (a != null && b != null && b > a) out.push([a, b]);
  }

  return out;
}

/**
 * Booked classes that sit inside the OLD weekly windows but would fall
 * outside the NEW ones. Empty = the edit is safe. A class that was never
 * inside the old windows is ignored, so old data can't block an unrelated edit.
 */
export function heldTimesRemoved(
  oldSlots: AvailabilitySlot[],
  newSlots: AvailabilitySlot[],
  blocks: WeeklyBusyBlock[],
): HeldTime[] {
  const found = new Map<string, HeldTime>();

  for (let day = 0; day <= 6; day++) {
    const before = windowsForDay(oldSlots, day);
    const after = windowsForDay(newSlots, day);

    for (const range of busyRangesForDay(blocks, day)) {
      if (!isCovered(before, range) || isCovered(after, range)) continue;

      const key = `${day}-${range[0]}-${range[1]}`;
      found.set(key, {
        dayOfWeek: day,
        startTime: minutesToTime(range[0]),
        endTime: minutesToTime(Math.min(range[1], 24 * 60 - 1)),
      });
    }
  }

  return [...found.values()];
}

/** Gap between the start times offered when a class is moved. */
export const RESCHEDULE_START_STEP_MINUTES = 30;

/**
 * Start times ("HH:mm") on one weekday at which a class of `lengthMinutes`
 * fits completely inside a free window. Used to offer a moved class only
 * times the teacher is really free.
 */
export function freeStartTimes(
  slots: AvailabilitySlot[],
  dayOfWeek: number,
  lengthMinutes: number,
  stepMinutes = RESCHEDULE_START_STEP_MINUTES,
): string[] {
  const times: string[] = [];

  for (let m = 0; m < 24 * 60; m += stepMinutes) {
    const time = minutesToTime(m);

    if (fitsAvailability(slots, dayOfWeek, time, lengthMinutes)) times.push(time);
  }

  return times;
}
