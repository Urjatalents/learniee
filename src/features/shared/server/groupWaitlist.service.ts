import "server-only";

import { NotificationRecipientRole, NotificationType } from "@prisma/client";

import {
  ageFitsGroup,
  groupBookingFromCourse,
  groupRegistrationState,
  isGroupType,
  studentAgeYears,
} from "@/features/courses/utils/groupClass";
import { countGroupSeats, isStudentInGroup, SEAT_HOLDING_STATUSES } from "@/features/parent/server/enrollment/group";
import { isGroupClosing } from "@/features/shared/server/groupContinue.service";
import { createNotification } from "@/features/shared/server/notification.service";
import { displayName } from "@/features/shared/utils/displayName";
import { prisma } from "@/lib/prisma";

/**
 * Group-class waitlist.
 *
 * Children queue in the order they joined. When a seat is free, the first in
 * line gets it held for WAITLIST_HOLD_HOURS; if they don't enroll in time
 * they leave the queue and the next one is offered the seat. Nobody outside
 * the queue can take a seat that is owed to it.
 *
 * The queue is brought up to date by `refreshWaitlist`, called when a parent
 * looks at or acts on it, at order creation, and by a 15-minute cron sweep.
 */

export const WAITLIST_HOLD_HOURS = 48;
const HOLD_MS = WAITLIST_HOLD_HOURS * 60 * 60 * 1000;

const QUEUE_ORDER = [{ createdAt: "asc" as const }, { id: "asc" as const }];

export class WaitlistError extends Error {
  status: number;

  constructor(message: string, status = 409) {
    super(message);
    this.status = status;
  }
}

async function loadCourse(courseId: string) {
  return prisma.course.findUnique({
    where: { id: courseId },
    select: {
      id: true,
      courseTitle: true,
      status: true,
      type: true,
      price: true,
      groupMaxStudents: true,
      groupWaitlistMax: true,
      groupDays: true,
      groupTime: true,
      groupMode: true,
      groupJoinMode: true,
      groupStartDate: true,
      groupEndDate: true,
      groupAgeMin: true,
      groupAgeMax: true,
      groupRegStartDate: true,
      groupRegEndDate: true,
    },
  });
}

type WaitlistCourse = NonNullable<Awaited<ReturnType<typeof loadCourse>>>;

/** True while new students may still register and the group isn't closing. */
async function isJoinable(course: WaitlistCourse): Promise<boolean> {
  if (course.status !== "APPROVED") return false;

  const booking = groupBookingFromCourse({ ...course, price: Number(course.price) });

  if (!booking) return false;
  if (groupRegistrationState(booking.regStartDate, booking.lastRegistrationDate) !== "OPEN") return false;

  return !(await isGroupClosing(course.id));
}

async function notifyParent(parentId: string, title: string, message: string, link: string) {
  try {
    await createNotification({
      recipientId: parentId,
      recipientRole: NotificationRecipientRole.PARENT,
      type: NotificationType.GENERIC,
      title,
      message,
      link,
    });
  } catch (error) {
    console.error("Waitlist notification error:", error);
  }
}

/** Drops enrolled / expired entries and offers free seats to the front of the queue. */
export async function refreshWaitlist(courseId: string): Promise<void> {
  const entries = await prisma.groupWaitlistEntry.findMany({
    where: { courseId },
    select: { id: true, parentId: true, studentId: true, offeredAt: true },
  });

  if (entries.length === 0) return;

  const course = await loadCourse(courseId);

  if (!course || course.groupMaxStudents == null) return;

  const title = course.courseTitle ?? "your group class";
  const link = (studentId: string) => `/parent/courses/${courseId}?mode=enroll&studentId=${studentId}`;

  // Children who now hold a seat are no longer waiting.
  await prisma.groupWaitlistEntry.deleteMany({
    where: {
      courseId,
      student: { enrollments: { some: { courseId, status: { in: SEAT_HOLDING_STATUSES } } } },
    },
  });

  const cutoff = new Date(Date.now() - HOLD_MS);

  for (const entry of entries) {
    if (!entry.offeredAt || entry.offeredAt >= cutoff) continue;

    const removed = await prisma.groupWaitlistEntry.deleteMany({
      where: { id: entry.id, offeredAt: { lt: cutoff } },
    });

    if (removed.count === 1 && !(await isStudentInGroup(courseId, entry.studentId))) {
      await notifyParent(
        entry.parentId,
        "Held seat expired",
        `The seat held in ${title} wasn't taken in time, so your child has left the waitlist.`,
        link(entry.studentId),
      );
    }
  }

  if (!(await isJoinable(course))) return;

  const free = Math.max(course.groupMaxStudents - (await countGroupSeats(courseId)), 0);
  const queue = await prisma.groupWaitlistEntry.findMany({
    where: { courseId },
    orderBy: QUEUE_ORDER,
    select: { id: true, parentId: true, studentId: true, offeredAt: true },
  });

  for (const [index, entry] of queue.entries()) {
    if (index >= free) {
      // The seat went away again (e.g. smaller group size): stop the clock.
      if (entry.offeredAt) {
        await prisma.groupWaitlistEntry.updateMany({ where: { id: entry.id }, data: { offeredAt: null } });
      }
      continue;
    }

    if (entry.offeredAt) continue;

    // Conditional update: concurrent refreshes notify only once.
    const claimed = await prisma.groupWaitlistEntry.updateMany({
      where: { id: entry.id, offeredAt: null },
      data: { offeredAt: new Date() },
    });

    if (claimed.count === 1) {
      await notifyParent(
        entry.parentId,
        "A seat is open",
        `A seat is being held for your child in ${title}. Enroll within ${WAITLIST_HOLD_HOURS} hours.`,
        link(entry.studentId),
      );
    }
  }
}

/** Cron: brings every non-empty waitlist up to date. */
export async function sweepGroupWaitlists(): Promise<void> {
  const rows = await prisma.groupWaitlistEntry.findMany({
    distinct: ["courseId"],
    select: { courseId: true },
  });

  for (const row of rows) {
    try {
      await refreshWaitlist(row.courseId);
    } catch (error) {
      console.error(`Waitlist sweep error (course ${row.courseId}):`, error);
    }
  }
}

/** Why this child can't take a seat right now, or null when they can. */
export async function getGroupSeatProblem(
  courseId: string,
  maxStudents: number | null,
  studentId: string,
): Promise<string | null> {
  if (maxStudents == null) return null;

  await refreshWaitlist(courseId);

  const free = maxStudents - (await countGroupSeats(courseId));

  if (free <= 0) return "This group is full.";

  const queue = await prisma.groupWaitlistEntry.findMany({
    where: { courseId },
    orderBy: QUEUE_ORDER,
    select: { studentId: true },
  });
  const index = queue.findIndex((entry) => entry.studentId === studentId);
  const allowed = index >= 0 ? index < free : queue.length < free;

  return allowed ? null : "The open seats are held for children on the waitlist.";
}

export async function countWaitingByCourse(courseIds: string[]): Promise<Map<string, number>> {
  if (courseIds.length === 0) return new Map();

  const rows = await prisma.groupWaitlistEntry.groupBy({
    by: ["courseId"],
    where: { courseId: { in: courseIds } },
    _count: { _all: true },
  });

  return new Map(rows.map((row) => [row.courseId, row._count._all]));
}

/** Waitlist state of one group, plus where this parent's own children stand. */
export async function getParentWaitlist(parentId: string, courseId: string) {
  await refreshWaitlist(courseId);

  const course = await loadCourse(courseId);

  if (!course || !isGroupType(course.type)) throw new WaitlistError("Group class not found.", 404);

  const [queue, seats] = await Promise.all([
    prisma.groupWaitlistEntry.findMany({
      where: { courseId },
      orderBy: QUEUE_ORDER,
      select: { parentId: true, studentId: true, offeredAt: true },
    }),
    countGroupSeats(courseId),
  ]);

  return {
    max: course.groupWaitlistMax ?? 0,
    waiting: queue.length,
    freeSeats: course.groupMaxStudents == null ? null : Math.max(course.groupMaxStudents - seats, 0),
    mine: queue
      .map((entry, index) => ({ ...entry, position: index + 1 }))
      .filter((entry) => entry.parentId === parentId)
      .map((entry) => ({
        studentId: entry.studentId,
        position: entry.position,
        expiresAt: entry.offeredAt ? new Date(entry.offeredAt.getTime() + HOLD_MS).toISOString() : null,
      })),
  };
}

export async function joinWaitlist(parentId: string, courseId: string, studentId: string) {
  await refreshWaitlist(courseId);

  const course = await loadCourse(courseId);

  if (!course || course.status !== "APPROVED" || !isGroupType(course.type)) {
    throw new WaitlistError("Group class not found.", 404);
  }

  const max = course.groupWaitlistMax ?? 0;

  if (max <= 0 || course.groupMaxStudents == null) {
    throw new WaitlistError("This group has no waitlist.");
  }

  const student = await prisma.student.findFirst({
    where: { id: studentId, parentId },
    select: { id: true, age: true, dateOfBirth: true },
  });

  if (!student) throw new WaitlistError("This child profile doesn't belong to your account.", 404);

  if (!ageFitsGroup(studentAgeYears(student), course.groupAgeMin, course.groupAgeMax)) {
    throw new WaitlistError(`This group is for ages ${course.groupAgeMin}–${course.groupAgeMax}.`);
  }

  if (!(await isJoinable(course))) {
    throw new WaitlistError("Registration for this group isn't open.");
  }

  if (await isStudentInGroup(courseId, studentId)) {
    throw new WaitlistError("This child is already in this group.");
  }

  const seats = await countGroupSeats(courseId);
  const capacity = course.groupMaxStudents;

  // Serialised per course so the limit holds when several parents join at once.
  await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`group-waitlist:${courseId}`}))`;

    const existing = await tx.groupWaitlistEntry.findUnique({
      where: { courseId_studentId: { courseId, studentId } },
      select: { id: true },
    });

    if (existing) throw new WaitlistError("This child is already on the waitlist.");

    const waiting = await tx.groupWaitlistEntry.count({ where: { courseId } });

    if (seats + waiting < capacity) {
      throw new WaitlistError("A seat is available — you can enroll now.");
    }

    if (waiting >= max) throw new WaitlistError("The waitlist is full.");

    await tx.groupWaitlistEntry.create({ data: { courseId, parentId, studentId } });
  });
}

export async function leaveWaitlist(parentId: string, courseId: string, studentId: string) {
  await prisma.groupWaitlistEntry.deleteMany({ where: { courseId, studentId, parentId } });
  await refreshWaitlist(courseId);
}

/** Queue order with child names, for the teacher's group page. */
export async function listTeacherWaitlist(courseId: string) {
  await refreshWaitlist(courseId);

  const rows = await prisma.groupWaitlistEntry.findMany({
    where: { courseId },
    orderBy: QUEUE_ORDER,
    select: {
      id: true,
      offeredAt: true,
      student: { select: { firstName: true, lastName: true, visibleName: true } },
    },
  });

  return rows.map((row) => ({
    id: row.id,
    studentName: displayName(row.student),
    offered: row.offeredAt !== null,
  }));
}
