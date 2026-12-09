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
import { DEMO_SESSION_MINUTES } from "@/features/shared/utils/freeTime";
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

/** Group courses that hold their slot: from creation (in review included). Rejected / inactive / draft release it. */
const HOLDING_GROUP_COURSE_STATUSES = ["UNDER_REVIEW", "APPROVED"] as const;

/**
 * Which of these group courses still hold their slot today:
 *  - one-time group: until its end date has passed;
 *  - recurring group: until the Teacher closes it AND its last paid cycle has
 *    ended (a closed group still holds the time for students mid-cycle).
 * Never stored — worked out from the course, its continuation answers and the
 * students' cycles every time.
 */
async function groupsStillHolding(
  db: Db,
  groups: { id: string; groupEndDate: Date | null; groupKind: string | null }[],
  today: Date,
): Promise<Set<string>> {
  const holding = new Set<string>();
  const recurring: string[] = [];

  for (const g of groups) {
    if (g.groupEndDate) {
      if (g.groupEndDate >= today) holding.add(g.id);
    } else if (g.groupKind === "RECURRING") {
      recurring.push(g.id);
    } else {
      // No end date and not recurring (older group): holds until it is closed.
      holding.add(g.id);
    }
  }

  if (recurring.length === 0) return holding;

  const closed = await db.groupContinuation.findMany({
    where: { courseId: { in: recurring }, decision: "CLOSE" },
    select: { courseId: true },
    distinct: ["courseId"],
  });
  const closedIds = new Set(closed.map((c) => c.courseId));

  for (const id of recurring) {
    if (!closedIds.has(id)) {
      holding.add(id);
      continue;
    }

    const lastCycle = await db.enrollmentCycle.findFirst({
      where: { enrollment: { courseId: id }, endDate: { gte: today } },
      select: { id: true },
    });

    if (lastCycle) holding.add(id);
  }

  return holding;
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
    /** Leave this group course's own block out (its students moving or making up a class of it). */
    excludeGroupCourseId?: string;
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
        course: { select: { duration: true, type: true } },
      },
    }),
    // A group holds its slot from the moment it is created (still in review
    // counts) until it ends — see `groupStillHolds`. One block per course.
    db.course.findMany({
      where: {
        teacherId,
        status: { in: [...HOLDING_GROUP_COURSE_STATUSES] },
        groupTime: { not: null },
      },
      select: {
        id: true,
        groupDays: true,
        groupTime: true,
        groupEndDate: true,
        groupKind: true,
        duration: true,
      },
    }),
  ]);

  const blocks: WeeklyBusyBlock[] = [];

  for (const e of enrollments) {
    // A group student's slot is the group's own slot, held once per course
    // by the group block below — never once per student.
    if (isGroupType(e.course?.type)) continue;
    if (!e.scheduleTime || e.scheduleDays.length === 0) continue;

    blocks.push({
      days: e.scheduleDays,
      startTime: e.scheduleTime,
      // Cycle enrollments lock their length; older ones fall back to the course.
      lengthMinutes: e.sessionLengthMinutes ?? sessionLengthForCourse(e.course?.duration),
    });
  }

  const today = calendarDateToDate(todayInPlatformTz(options.now));

  const stillHolding = await groupsStillHolding(db, groups, today);

  for (const g of groups) {
    if (!g.groupTime || g.groupDays.length === 0) continue;
    if (!stillHolding.has(g.id)) continue;
    if (g.id === options.excludeGroupCourseId) continue;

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

export interface GroupSlotInput {
  teacherId: string;
  days: number[];
  /** "HH:mm", IST. */
  time: string;
  lengthMinutes: number;
  /** One-time group: only demos inside these dates (IST, "YYYY-MM-DD") can clash. Recurring: both null. */
  startDate?: string | null;
  endDate?: string | null;
}

/**
 * A new group takes its slot at creation, so it must sit in time that is
 * still free: not inside another held booking or group (weekly), and not on
 * top of a demo already confirmed on one of its days. Call it inside a
 * transaction that has taken `lockTeacherSlots`. Throws `SlotConflictError`.
 */
export async function assertGroupSlotFree(db: Db, input: GroupSlotInput) {
  const held = await loadHeldWeeklyBlocks(db, input.teacherId);
  const days = slotConflictDays(held, {
    days: input.days,
    startTime: input.time,
    lengthMinutes: input.lengthMinutes,
  });

  if (days.length > 0) throw new SlotConflictError(days);

  const [hh, mm] = input.time.split(":").map(Number);
  const start = hh * 60 + mm;
  const end = start + input.lengthMinutes;

  const demos = await db.demoBooking.findMany({
    where: {
      teacherId: input.teacherId,
      status: "CONFIRMED",
      scheduledAt: { gte: new Date() },
    },
    select: { scheduledAt: true },
  });

  const demoDays = new Set<number>();

  for (const d of demos) {
    if (!d.scheduledAt) continue;

    // Weekday + wall-clock in IST (UTC+5:30), never server time.
    const ist = new Date(d.scheduledAt.getTime() + 330 * 60_000);
    const dateKey = ist.toISOString().slice(0, 10);

    if (input.startDate && dateKey < input.startDate) continue;
    if (input.endDate && dateKey > input.endDate) continue;

    const day = ist.getUTCDay();
    const dStart = ist.getUTCHours() * 60 + ist.getUTCMinutes();

    if (input.days.includes(day) && dStart < end && dStart + DEMO_SESSION_MINUTES > start) {
      demoDays.add(day);
    }
  }

  if (demoDays.size > 0) {
    throw new SlotConflictError([...demoDays].sort((a, b) => a - b));
  }
}
