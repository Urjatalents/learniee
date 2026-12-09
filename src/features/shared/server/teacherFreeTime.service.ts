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
  type CalendarDate,
} from "@/lib/platformTime";
import { getTeacherAvailability } from "@/features/shared/server/teacherAvailability.service";
import { sessionLengthForCourse } from "@/features/shared/utils/sessionLength";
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

/** Enrollments that still hold their weekly slot. Ended / refused ones free it. */
const HOLDING_ENROLLMENT_STATUSES = [
  "PENDING_APPROVAL",
  "APPROVED",
  "ACTIVE",
  "PENDING_TEACHER_APPROVAL",
  "PENDING_PARENT_RECONFIRMATION",
  "PENDING_ADMIN_APPROVAL",
] as const;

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
  /** Test hook / clock override. */
  now?: Date;
}

async function loadWeeklyBlocks(
  teacherId: string,
  excludeEnrollmentId?: string,
): Promise<WeeklyBusyBlock[]> {
  const [enrollments, groups] = await Promise.all([
    prisma.enrollment.findMany({
      where: {
        teacherId,
        status: { in: [...HOLDING_ENROLLMENT_STATUSES] },
        scheduleTime: { not: null },
        ...(excludeEnrollmentId ? { id: { not: excludeEnrollmentId } } : {}),
      },
      select: {
        scheduleDays: true,
        scheduleTime: true,
        sessionLengthMinutes: true,
        course: { select: { duration: true } },
      },
    }),
    // A live group class holds its slot even before the first student joins.
    prisma.course.findMany({
      where: { teacherId, status: "APPROVED", groupTime: { not: null } },
      select: { groupDays: true, groupTime: true, groupEndDate: true, duration: true },
    }),
  ]);

  const blocks: WeeklyBusyBlock[] = [];

  for (const e of enrollments) {
    if (!e.scheduleTime || e.scheduleDays.length === 0) continue;

    blocks.push({
      days: e.scheduleDays,
      startTime: e.scheduleTime,
      // Cycle enrollments lock their length; older ones fall back to the course.
      lengthMinutes: e.sessionLengthMinutes ?? sessionLengthForCourse(e.course?.duration),
    });
  }

  const today = calendarDateToDate(todayInPlatformTz());

  for (const g of groups) {
    if (!g.groupTime || g.groupDays.length === 0) continue;
    if (g.groupEndDate && g.groupEndDate < today) continue;

    blocks.push({
      days: g.groupDays,
      startTime: g.groupTime,
      lengthMinutes: sessionLengthForCourse(g.duration),
    });
  }

  return blocks;
}

/** Minute ranges (since IST midnight of `date`) taken by one-off things on that date. */
async function loadDateSpecificRanges(
  teacherId: string,
  date: CalendarDate,
  now: Date,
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

  const blocks = await loadWeeklyBlocks(teacherId, options.excludeEnrollmentId);

  if (!options.date) {
    return { hasWindows: true, slots: subtractWeeklyBusy(windows, blocks) };
  }

  const day = weekdayOf(options.date);
  const weekly = subtractWeeklyBusy(windows, blocks);
  const { onLeave, ranges } = await loadDateSpecificRanges(
    teacherId,
    options.date,
    options.now ?? new Date(),
  );

  if (onLeave) return { hasWindows: true, slots: [] };

  return { hasWindows: true, slots: subtractRangesFromDay(weekly, day, ranges) };
}

/** Free windows only — the shape the booking screens already understand. */
export async function getTeacherFreeTime(
  teacherId: string,
  options: FreeTimeOptions = {},
): Promise<AvailabilitySlot[]> {
  return (await loadTeacherFreeTime(teacherId, options)).slots;
}
