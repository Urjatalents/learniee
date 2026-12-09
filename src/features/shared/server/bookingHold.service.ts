import "server-only";

import type { Prisma } from "@prisma/client";

import { prisma } from "@/lib/prisma";
import {
  addDays,
  calendarDateToDate,
  todayInPlatformTz,
} from "@/lib/platformTime";
import { isGroupType } from "@/features/courses/utils/groupClass";
import { sessionLengthForCourse } from "@/features/shared/utils/sessionLength";
import { WEEKDAY_LABELS_FULL } from "@/features/shared/utils/weekdays";
import type { WeeklyBusyBlock } from "@/features/shared/utils/freeTime";
import {
  BOOKING_HOLD_GRACE_DAYS,
  HOLDING_ENROLLMENT_STATUSES,
  SETTLED_HOLDING_STATUSES,
  slotConflictDays,
} from "@/features/shared/utils/bookingHold";

/**
 * Booking hold lifecycle (Patch 2) — see `utils/bookingHold.ts` for the rules.
 *
 * An enrollment holds its weekly slot while BOTH are true:
 *   1. its status is one of `HOLDING_ENROLLMENT_STATUSES`
 *      (rejected / cancelled / lapsed / completed — which is also what a full
 *      refund leaves behind — release it), and
 *   2. its latest cycle ended no more than `BOOKING_HOLD_GRACE_DAYS` ago.
 *      A renewal adds a newer cycle, so the hold carries on by itself.
 *      Old (legacy) enrollments have no cycles and use `dueDate` instead.
 *
 * Free time (Patch 1) and every clash check read the SAME rule from here.
 */

type Db = Prisma.TransactionClient | typeof prisma;

/** Where-clause for "this enrollment currently holds its slot". Compose it inside `AND`. */
export function holdingEnrollmentWhere(now: Date = new Date()): Prisma.EnrollmentWhereInput {
  // A DATE column holds the IST calendar date as UTC midnight.
  const cutoff = calendarDateToDate(
    addDays(todayInPlatformTz(now), -BOOKING_HOLD_GRACE_DAYS),
  );

  return {
    status: { in: [...HOLDING_ENROLLMENT_STATUSES] },
    OR: [
      { cycles: { some: { endDate: { gte: cutoff } } } },
      { cycles: { none: {} }, dueDate: { gte: cutoff } },
    ],
  };
}

/**
 * The weekly blocks a teacher's held bookings take up: every enrollment that
 * still holds a slot, plus the teacher's live group classes.
 */
export async function loadHeldWeeklyBlocks(
  db: Db,
  teacherId: string,
  options: {
    excludeEnrollmentId?: string;
    /** Only bookings that beat this one: already approved, or paid earlier. */
    onlyBeating?: { id: string; createdAt: Date };
    now?: Date;
  } = {},
): Promise<WeeklyBusyBlock[]> {
  const and: Prisma.EnrollmentWhereInput[] = [holdingEnrollmentWhere(options.now)];

  if (options.onlyBeating) {
    const { id, createdAt } = options.onlyBeating;

    and.push({
      OR: [
        { status: { in: [...SETTLED_HOLDING_STATUSES] } },
        { createdAt: { lt: createdAt } },
        { createdAt, id: { lt: id } },
      ],
    });
  }

  const [enrollments, groups] = await Promise.all([
    db.enrollment.findMany({
      where: {
        teacherId,
        scheduleTime: { not: null },
        ...(options.excludeEnrollmentId ? { id: { not: options.excludeEnrollmentId } } : {}),
        AND: and,
      },
      select: {
        scheduleDays: true,
        scheduleTime: true,
        sessionLengthMinutes: true,
        course: { select: { duration: true } },
      },
    }),
    // A live group class holds its slot even before the first student joins.
    db.course.findMany({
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

  const today = calendarDateToDate(todayInPlatformTz(options.now));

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

/**
 * Serialises everyone who is booking, approving or renewing a slot for one
 * teacher. Call it FIRST inside a transaction, then run the clash check and the
 * write — the lock is released when the transaction ends, so two parents can't
 * both pass the check for the same slot.
 */
export async function lockTeacherSlots(tx: Prisma.TransactionClient, teacherId: string) {
  const key = `teacher-slots:${teacherId}`;

  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${key}))`;
}

export class SlotConflictError extends Error {
  days: number[];

  constructor(days: number[]) {
    const names = days.map((d) => WEEKDAY_LABELS_FULL[d]).join(", ");

    super(
      `That time is already booked by another student${names ? ` on ${names}` : ""}.`,
    );
    this.days = days;
  }
}

export interface SlotCheckInput {
  teacherId: string;
  courseId: string;
  scheduleDays: number[];
  scheduleTime: string | null;
  /** Locked session length, when the enrollment has one. */
  lengthMinutes?: number | null;
  /** The enrollment being checked (renewal / approval) — it never clashes with itself. */
  excludeEnrollmentId?: string;
  /** Approval: only bookings that were approved, or paid earlier, can block this one. */
  onlyBeating?: { id: string; createdAt: Date };
}

/**
 * Returns the weekdays on which the requested slot overlaps another held
 * booking (empty = free). A group class is skipped: every student of a group
 * shares the group's one slot by design.
 */
export async function findSlotConflict(db: Db, input: SlotCheckInput): Promise<number[]> {
  if (!input.scheduleTime || input.scheduleDays.length === 0) return [];

  const course = await db.course.findUnique({
    where: { id: input.courseId },
    select: { type: true, duration: true },
  });

  if (!course || isGroupType(course.type)) return [];

  const held = await loadHeldWeeklyBlocks(db, input.teacherId, {
    excludeEnrollmentId: input.excludeEnrollmentId,
    onlyBeating: input.onlyBeating,
  });

  return slotConflictDays(held, {
    days: input.scheduleDays,
    startTime: input.scheduleTime,
    lengthMinutes: input.lengthMinutes ?? sessionLengthForCourse(course.duration),
  });
}

/** Throws `SlotConflictError` when the slot is taken. */
export async function assertSlotFree(db: Db, input: SlotCheckInput) {
  const days = await findSlotConflict(db, input);

  if (days.length > 0) {
    throw new SlotConflictError(days);
  }
}
