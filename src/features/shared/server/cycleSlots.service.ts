import "server-only";

import {
  ClassSessionStatus,
  DemoBookingStatus,
  LeaveRequestStatus,
  type Prisma,
} from "@prisma/client";

import { isGroupType } from "@/features/courses/utils/groupClass";
import { loadHeldWeeklyBlocks } from "@/features/shared/server/bookingHold.service";
import { DEMO_SESSION_MINUTES } from "@/features/shared/utils/freeTime";

import {
  addDays,
  calendarDateToDate,
  dateToCalendarDate,
  platformWallClockToUtc,
  toDateKey,
  type CalendarDate,
} from "@/lib/platformTime";
import type { SlotContext } from "@/features/shared/utils/makeupSlots";

/**
 * Database side of the "next free slot" search (Part 1C). The rule
 * itself is the pure `findNextFreeSlot` in `utils/makeupSlots.ts`;
 * this file only loads what it needs, using the caller's transaction
 * client so the read and the write that follows see the same state.
 */

/**
 * Locks one cycle row for the rest of the transaction. Everything
 * that adds a session to a cycle or closes it takes this lock first,
 * so a cycle can't close in the gap between "teacher cancelled" and
 * "make-up created", and two follow-ups can't pick the same slot.
 * The lock is released when the transaction ends.
 */
export async function lockCycle(tx: Prisma.TransactionClient, cycleId: string) {
  await tx.$queryRaw`SELECT "id" FROM "EnrollmentCycle" WHERE "id" = ${cycleId} FOR UPDATE`;
}

export interface LoadSlotContextInput {
  enrollmentId: string;
  teacherId: string;
  studentId: string;
  /** Calendar range the search may use, inclusive. */
  from: CalendarDate;
  to: CalendarDate;
  /** A session being moved — it must not block its own new slot. */
  excludeSessionId?: string;
  /** Patch 9: also require the slot to be inside the teacher's weekly availability. */
  checkWindows?: boolean;
  /**
   * Patch 9: "HH:mm" of the class being placed. For a group course, the other
   * members' sessions at this same time are the same class, not a clash.
   */
  groupClassTime?: string;
}

export async function loadSlotContext(
  tx: Prisma.TransactionClient,
  input: LoadSlotContextInput,
): Promise<SlotContext> {
  const excludeId = input.excludeSessionId ? { id: { not: input.excludeSessionId } } : {};

  // Every date this enrollment already has a session on (a cancelled
  // session still holds its date — one session per enrollment per date).
  const sameEnrollment = await tx.classSession.findMany({
    where: {
      enrollmentId: input.enrollmentId,
      scheduledDate: { gte: calendarDateToDate(input.from), lte: calendarDateToDate(input.to) },
      ...excludeId,
    },
    select: { scheduledDate: true },
  });

  // Approved leave overlapping the range. Leave dates are saved as
  // plain dates (host TZ=UTC, see 06 #52), so the query is widened by a
  // day each side and the exact comparison is done on calendar dates.
  const leaveRows = await tx.leaveRequest.findMany({
    where: {
      teacherId: input.teacherId,
      status: LeaveRequestStatus.APPROVED,
      endDate: { gte: calendarDateToDate(addDays(input.from, -1)) },
      startDate: { lte: calendarDateToDate(addDays(input.to, 1)) },
    },
    select: { startDate: true, endDate: true },
  });

  const enrollment = await tx.enrollment.findUnique({
    where: { id: input.enrollmentId },
    select: { courseId: true, course: { select: { type: true } } },
  });
  const group = isGroupType(enrollment?.course.type);

  // Patch 11: the child's own leave. A group class has one shared time, so a
  // single student's leave never moves or limits it.
  const parentLeaveRows = group
    ? []
    : await tx.parentLeave.findMany({
        where: {
          studentId: input.studentId,
          status: LeaveRequestStatus.APPROVED,
          endDate: { gte: calendarDateToDate(addDays(input.from, -1)) },
          startDate: { lte: calendarDateToDate(addDays(input.to, 1)) },
        },
        select: { startDate: true, endDate: true },
      });

  // Other classes of this teacher or this student that could clash.
  const busyRows = await tx.classSession.findMany({
    where: {
      status: ClassSessionStatus.SCHEDULED,
      OR: [{ teacherId: input.teacherId }, { studentId: input.studentId }],
      startsAt: { lt: platformWallClockToUtc(addDays(input.to, 1), "00:00") },
      endsAt: { gt: platformWallClockToUtc(input.from, "00:00") },
      ...excludeId,
    },
    select: {
      startsAt: true,
      endsAt: true,
      scheduledTime: true,
      enrollment: { select: { courseId: true } },
    },
  });

  // Patch 5: a lost class is never placed on another student's time. The
  // teacher's weekly time held by other bookings and live groups (this
  // enrollment's own slot, or its own group's slot, left out) and their
  // confirmed demos count as busy, exactly as in free-time (Patch 1).
  const [heldBlocks, demoRows] = await Promise.all([
    loadHeldWeeklyBlocks(tx, input.teacherId, {
      excludeEnrollmentId: group ? undefined : input.enrollmentId,
      excludeGroupCourseId: group ? enrollment?.courseId : undefined,
    }),
    tx.demoBooking.findMany({
      where: {
        teacherId: input.teacherId,
        status: DemoBookingStatus.CONFIRMED,
        scheduledAt: {
          gte: platformWallClockToUtc(input.from, "00:00"),
          lt: platformWallClockToUtc(addDays(input.to, 1), "00:00"),
        },
      },
      select: { scheduledAt: true },
    }),
  ]);

  const demoBusy = demoRows.flatMap((row) =>
    row.scheduledAt
      ? [
          {
            startsAt: row.scheduledAt,
            endsAt: new Date(row.scheduledAt.getTime() + DEMO_SESSION_MINUTES * 60_000),
          },
        ]
      : [],
  );

  const windows = input.checkWindows
    ? await tx.teacherAvailability.findMany({
        where: { teacherId: input.teacherId },
        select: { dayOfWeek: true, startTime: true, endTime: true },
      })
    : undefined;

  const sameGroupClass = (row: (typeof busyRows)[number]) =>
    group &&
    input.groupClassTime !== undefined &&
    row.scheduledTime === input.groupClassTime &&
    row.enrollment.courseId === enrollment?.courseId;

  return {
    windows,
    heldBlocks,
    occupiedDateKeys: new Set(
      sameEnrollment.map((row) => toDateKey(dateToCalendarDate(row.scheduledDate))),
    ),
    leaves: [...leaveRows, ...parentLeaveRows].map((row) => ({
      start: dateToCalendarDate(row.startDate),
      end: dateToCalendarDate(row.endDate),
    })),
    busy: [
      ...busyRows.flatMap((row) =>
        row.startsAt && row.endsAt && !sameGroupClass(row)
          ? [{ startsAt: row.startsAt, endsAt: row.endsAt }]
          : [],
      ),
      ...demoBusy,
    ],
  };
}
