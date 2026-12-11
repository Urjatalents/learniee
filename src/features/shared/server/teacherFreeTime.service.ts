import "server-only";

import { ClassSessionStatus, DemoBookingStatus, LeaveRequestStatus } from "@prisma/client";

import { prisma } from "@/lib/prisma";
import {
  addDays,
  calendarDateToDate,
  platformWallClockToUtc,
  todayInPlatformTz,
  weekdayOf,
  compareDates,
  daysInMonth,
  toDateKey,
  type CalendarDate,
} from "@/lib/platformTime";
import { getTeacherAvailability } from "@/features/shared/server/teacherAvailability.service";
import { loadHeldWeeklyBlocks } from "@/features/shared/server/bookingHold.service";
import type { AvailabilitySlot } from "@/features/shared/utils/availability";
import {
  DEMO_SESSION_MINUTES,
  subtractRangesFromDay,
  subtractWeeklyBusy,
  type MinuteRange,
  type WeeklyBusyBlock,
} from "@/features/shared/utils/freeTime";

/**
 * A teacher's FREE time = their weekly availability windows minus the
 * classes already booked in them (length counted: a 4–5 PM class inside
 * a 4–8 PM window leaves 5–8 PM).
 *
 * Worked out live from the bookings on every call and never stored, so
 * it cannot drift out of step with them. Parents see only this (never the
 * raw windows) when booking a demo or enrolling.
 *
 * Two views:
 *  - weekly (no `date`): the repeating week, minus every standing class —
 *    enrollments still holding a slot, and the teacher's live group classes.
 *  - one date (`date`): that weekday only, minus the standing classes AND
 *    what is specific to the day: confirmed demos, scheduled sessions
 *    (make-ups, moved classes), approved leave, and any time already past.
 */

export interface TeacherFreeTime {
  /** Has the teacher set any weekly windows at all? (Tells "not set up" apart from "fully booked".) */
  hasWindows: boolean;
  /** Free windows, sorted by day then start. */
  slots: AvailabilitySlot[];
}

export interface FreeTimeOptions {
  /** Work out one calendar date (IST) instead of the repeating week. */
  date?: CalendarDate;
  /** Ignore this enrollment's own slot (a teacher revising it, say). */
  excludeEnrollmentId?: string;
  /** Ignore this group course's own weekly block (its students moving a class of it). */
  excludeGroupCourseId?: string;
  /** Classes being moved: they must not block their own new time. */
  excludeSessionIds?: string[];
  /** Test hook / clock override. */
  now?: Date;
}

async function loadWeeklyBlocks(
  teacherId: string,
  excludeEnrollmentId?: string,
  excludeGroupCourseId?: string,
): Promise<WeeklyBusyBlock[]> {
  // One shared rule (Patch 2): held bookings + live group classes.
  return loadHeldWeeklyBlocks(prisma, teacherId, { excludeEnrollmentId, excludeGroupCourseId });
}

/** Minute ranges (since IST midnight of `date`) taken by one-off things on that date. */
async function loadDateSpecificRanges(
  teacherId: string,
  date: CalendarDate,
  now: Date,
  excludeSessionIds: string[] = [],
): Promise<{ onLeave: boolean; ranges: MinuteRange[] }> {
  const dayStart = platformWallClockToUtc(date, "00:00");
  const dayEnd = platformWallClockToUtc(addDays(date, 1), "00:00");
  const dayKey = calendarDateToDate(date);

  const [leave, demos, sessions] = await Promise.all([
    prisma.leaveRequest.findFirst({
      where: {
        teacherId,
        status: LeaveRequestStatus.APPROVED,
        startDate: { lte: dayKey },
        endDate: { gte: dayKey },
      },
      select: { id: true },
    }),
    prisma.demoBooking.findMany({
      where: {
        teacherId,
        status: DemoBookingStatus.CONFIRMED,
        scheduledAt: { gte: dayStart, lt: dayEnd },
      },
      select: { scheduledAt: true },
    }),
    prisma.classSession.findMany({
      where: {
        teacherId,
        status: ClassSessionStatus.SCHEDULED,
        ...(excludeSessionIds.length > 0 ? { id: { notIn: excludeSessionIds } } : {}),
        startsAt: { lt: dayEnd },
        endsAt: { gt: dayStart },
      },
      select: { startsAt: true, endsAt: true },
    }),
  ]);

  const toMinutes = (d: Date) => Math.round((d.getTime() - dayStart.getTime()) / 60_000);
  const ranges: MinuteRange[] = [];

  for (const d of demos) {
    if (!d.scheduledAt) continue;
    const s = toMinutes(d.scheduledAt);
    ranges.push([s, s + DEMO_SESSION_MINUTES]);
  }

  for (const s of sessions) {
    if (!s.startsAt || !s.endsAt) continue;
    ranges.push([Math.max(0, toMinutes(s.startsAt)), Math.min(24 * 60, toMinutes(s.endsAt))]);
  }

  // Time that has already gone today can't be booked.
  const today = todayInPlatformTz(now);
  if (compareDates(date, today) === 0) {
    ranges.push([0, Math.ceil(toMinutes(now))]);
  } else if (compareDates(date, today) < 0) {
    ranges.push([0, 24 * 60]);
  }

  return { onLeave: !!leave, ranges };
}

/** Free time plus whether the teacher has any windows at all. */
export async function loadTeacherFreeTime(
  teacherId: string,
  options: FreeTimeOptions = {},
): Promise<TeacherFreeTime> {
  const windows = await getTeacherAvailability(teacherId);

  if (windows.length === 0) return { hasWindows: false, slots: [] };

  const blocks = await loadWeeklyBlocks(
    teacherId,
    options.excludeEnrollmentId,
    options.excludeGroupCourseId,
  );

  if (!options.date) {
    return { hasWindows: true, slots: subtractWeeklyBusy(windows, blocks) };
  }

  const day = weekdayOf(options.date);
  const weekly = subtractWeeklyBusy(windows, blocks);
  const { onLeave, ranges } = await loadDateSpecificRanges(
    teacherId,
    options.date,
    options.now ?? new Date(),
    options.excludeSessionIds,
  );

  if (onLeave) return { hasWindows: true, slots: [] };

  return { hasWindows: true, slots: subtractRangesFromDay(weekly, day, ranges) };
}

/**
 * Free windows for every date of one month (IST), keyed "YYYY-MM-DD". Same
 * rules as the one-date view, but loaded in one pass for the course calendar.
 */
export async function loadTeacherFreeMonth(
  teacherId: string,
  month: { year: number; month: number },
  now: Date = new Date(),
): Promise<{ hasWindows: boolean; days: Record<string, AvailabilitySlot[]> }> {
  const windows = await getTeacherAvailability(teacherId);
  if (windows.length === 0) return { hasWindows: false, days: {} };

  const first: CalendarDate = { ...month, day: 1 };
  const total = daysInMonth(month.year, month.month);
  const monthStart = platformWallClockToUtc(first, "00:00");
  const monthEnd = platformWallClockToUtc(addDays(first, total), "00:00");

  const [blocks, leaves, demos, sessions] = await Promise.all([
    loadWeeklyBlocks(teacherId),
    prisma.leaveRequest.findMany({
      where: {
        teacherId,
        status: LeaveRequestStatus.APPROVED,
        startDate: { lte: calendarDateToDate(addDays(first, total - 1)) },
        endDate: { gte: calendarDateToDate(first) },
      },
      select: { startDate: true, endDate: true },
    }),
    prisma.demoBooking.findMany({
      where: {
        teacherId,
        status: DemoBookingStatus.CONFIRMED,
        scheduledAt: { gte: monthStart, lt: monthEnd },
      },
      select: { scheduledAt: true },
    }),
    prisma.classSession.findMany({
      where: {
        teacherId,
        status: ClassSessionStatus.SCHEDULED,
        startsAt: { lt: monthEnd },
        endsAt: { gt: monthStart },
      },
      select: { startsAt: true, endsAt: true },
    }),
  ]);

  const taken: Array<[Date, Date]> = [];
  for (const d of demos) {
    if (d.scheduledAt) {
      taken.push([d.scheduledAt, new Date(d.scheduledAt.getTime() + DEMO_SESSION_MINUTES * 60_000)]);
    }
  }
  for (const s of sessions) {
    if (s.startsAt && s.endsAt) taken.push([s.startsAt, s.endsAt]);
  }

  const weekly = subtractWeeklyBusy(windows, blocks);
  const today = todayInPlatformTz(now);
  const days: Record<string, AvailabilitySlot[]> = {};

  for (let i = 0; i < total; i++) {
    const date = addDays(first, i);
    const key = toDateKey(date);
    const dbDate = calendarDateToDate(date);

    if (compareDates(date, today) < 0 || leaves.some((l) => l.startDate <= dbDate && l.endDate >= dbDate)) {
      days[key] = [];
      continue;
    }

    const dayStart = platformWallClockToUtc(date, "00:00").getTime();
    const toMinutes = (d: Date) => Math.round((d.getTime() - dayStart) / 60_000);
    const ranges: MinuteRange[] = [];

    for (const [start, end] of taken) {
      const a = Math.max(0, toMinutes(start));
      const b = Math.min(24 * 60, toMinutes(end));
      if (b > a) ranges.push([a, b]);
    }
    // Time already gone today can't be booked.
    if (compareDates(date, today) === 0) ranges.push([0, toMinutes(now)]);

    days[key] = subtractRangesFromDay(weekly, weekdayOf(date), ranges);
  }

  return { hasWindows: true, days };
}

/** Free windows only — the shape the booking screens already understand. */
export async function getTeacherFreeTime(
  teacherId: string,
  options: FreeTimeOptions = {},
): Promise<AvailabilitySlot[]> {
  return (await loadTeacherFreeTime(teacherId, options)).slots;
}
