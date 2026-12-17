import "server-only";

import { GroupWaitlistStatus, type Prisma } from "@prisma/client";

import { prisma } from "@/lib/prisma";
import {
  GROUP_WAITLIST_OFFER_HOURS,
  ageFitsGroup,
  groupLastRegistrationKey,
  groupRegistrationState,
  isGroupJoinMode,
  isGroupMode,
  isGroupType,
  studentAgeYears,
} from "@/features/courses/utils/groupClass";
import { SEAT_HOLDING_STATUSES, isStudentInGroup } from "@/features/parent/server/enrollment/group";
import { GROUP_CLOSED_JOIN_MESSAGE } from "@/features/courses/utils/groupContinue";
import { isGroupClosing, isGroupContinued } from "@/features/shared/server/groupContinue.service";
import {
  notifyGroupWaitlistOfferExpired,
  notifyGroupWaitlistSeatOffered,
} from "@/features/shared/server/notificationTriggers.service";

/**
 * Group waitlist (Patch 4C).
 *
 * A group is "full" when seats taken + seats held for an offer reach the
 * Teacher's size. Parents may then queue, up to the Teacher's waitlist limit
 * (2 to 5). When a seat opens, the oldest WAITING row becomes OFFERED for
 * `GROUP_WAITLIST_OFFER_HOURS`; that seat is held for them (enrollment pricing
 * counts it as taken for everyone else). If the offer runs out the row is
 * EXPIRED and the next parent is offered the seat.
 *
 * Same "many triggers, one idempotent writer" pattern as the session flow:
 * `advanceGroupWaitlist()` is safe to call any number of times, and is called
 * from the 15-minute cron, when a parent opens the course, and after a parent
 * joins or leaves. It takes a per-course advisory lock so two callers never
 * offer the same seat twice.
 */

const ACTIVE: GroupWaitlistStatus[] = [GroupWaitlistStatus.WAITING, GroupWaitlistStatus.OFFERED];

export class GroupWaitlistError extends Error {
  status: number;

  constructor(message: string, status = 400) {
    super(message);
    this.name = "GroupWaitlistError";
    this.status = status;
  }
}

type Tx = Prisma.TransactionClient;

async function lockCourseWaitlist(tx: Tx, courseId: string) {
  const key = `group-waitlist:${courseId}`;

  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${key}))`;
}

const dayKey = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);

interface RegistrationCourse {
  groupDays: number[];
  groupMode: string | null;
  groupJoinMode: string | null;
  groupStartDate: Date | null;
  groupEndDate: Date | null;
  groupRegStartDate: Date | null;
  groupRegEndDate: Date | null;
}

/** Same registration rule the enrollment uses (window + "day before the last 4 classes"). */
function isRegistrationOpen(course: RegistrationCourse): boolean {
  return (
    groupRegistrationState(
      dayKey(course.groupRegStartDate),
      groupLastRegistrationKey({
        days: course.groupDays,
        mode: isGroupMode(course.groupMode) ? course.groupMode : null,
        joinMode: isGroupJoinMode(course.groupJoinMode) ? course.groupJoinMode : null,
        startDate: dayKey(course.groupStartDate),
        endDate: dayKey(course.groupEndDate),
        regEndDate: dayKey(course.groupRegEndDate),
      }),
    ) === "OPEN"
  );
}

export interface WaitlistWindow {
  /** The waitlist can be joined and seats can be offered. */
  open: boolean;
  /** Open only because the Teacher continued the group, after registration ended. */
  reopened: boolean;
}

/**
 * The waitlist exists only while registration is open. Once the registration
 * period is over it is closed; it opens again only when the Teacher chooses to
 * continue the (recurring) group. A closed group never has a waitlist.
 */
export async function getWaitlistWindow(course: RegistrationCourse & { id: string }): Promise<WaitlistWindow> {
  if (await isGroupClosing(course.id)) return { open: false, reopened: false };

  if (isRegistrationOpen(course)) return { open: true, reopened: false };

  const reopened = await isGroupContinued(course.id);

  return { open: reopened, reopened };
}

/** Same as `getWaitlistWindow`, loading the course first. */
export async function getWaitlistWindowForCourse(courseId: string): Promise<WaitlistWindow> {
  const course = await prisma.course.findUnique({
    where: { id: courseId },
    select: {
      id: true,
      groupDays: true,
      groupMode: true,
      groupJoinMode: true,
      groupStartDate: true,
      groupEndDate: true,
      groupRegStartDate: true,
      groupRegEndDate: true,
    },
  });

  return course ? getWaitlistWindow(course) : { open: false, reopened: false };
}

/* ── Counts for course cards / detail ───────────────────────────────── */

export interface GroupWaitlistCounts {
  /** Parents queued (waiting or holding an offer). */
  count: number;
  /** Seats held right now for an unexpired offer. */
  offered: number;
}

/** Waitlist numbers per group course: two batched queries. */
export async function getGroupWaitlistCounts(courseIds: string[]): Promise<Map<string, GroupWaitlistCounts>> {
  const result = new Map<string, GroupWaitlistCounts>();

  if (courseIds.length === 0) return result;

  const now = new Date();
  const [queued, offered] = await Promise.all([
    prisma.groupWaitlistEntry.groupBy({
      by: ["courseId"],
      where: { courseId: { in: courseIds }, status: { in: ACTIVE } },
      _count: { _all: true },
    }),
    prisma.groupWaitlistEntry.groupBy({
      by: ["courseId"],
      where: { courseId: { in: courseIds }, status: GroupWaitlistStatus.OFFERED, offerExpiresAt: { gt: now } },
      _count: { _all: true },
    }),
  ]);

  for (const id of courseIds) result.set(id, { count: 0, offered: 0 });
  for (const row of queued) result.get(row.courseId)!.count = row._count._all;
  for (const row of offered) result.get(row.courseId)!.offered = row._count._all;

  return result;
}

export interface MyWaitlistEntry {
  studentId: string;
  status: "WAITING" | "OFFERED";
  /** 1 = first in line. */
  position: number;
  /** ISO time; only for OFFERED. */
  offerExpiresAt: string | null;
}

/** This parent's children on the course's waitlist (live rows only), with their place in line. */
export async function getMyWaitlistEntries(parentId: string, courseId: string): Promise<MyWaitlistEntry[]> {
  const rows = await prisma.groupWaitlistEntry.findMany({
    where: { courseId, status: { in: ACTIVE } },
    orderBy: [{ joinedAt: "asc" }, { id: "asc" }],
    select: { studentId: true, parentId: true, status: true, offerExpiresAt: true },
  });

  return rows
    .map((row, index) => ({ row, position: index + 1 }))
    .filter(({ row }) => row.parentId === parentId)
    .map(({ row, position }) => ({
      studentId: row.studentId,
      status: row.status as "WAITING" | "OFFERED",
      position,
      offerExpiresAt: row.offerExpiresAt ? row.offerExpiresAt.toISOString() : null,
    }));
}

/* ── Advancing the queue ────────────────────────────────────────────── */

interface PendingNotice {
  kind: "OFFERED" | "EXPIRED";
  parentId: string;
  studentId: string;
  studentName: string;
  expiresAt: Date | null;
}

/**
 * Expires lapsed offers, marks anyone who has taken a seat as ENROLLED, and
 * offers every free seat to the next parents in line. Idempotent.
 */
export async function advanceGroupWaitlist(courseId: string, now: Date = new Date()): Promise<void> {
  const course = await prisma.course.findUnique({
    where: { id: courseId },
    select: {
      id: true,
      type: true,
      status: true,
      courseTitle: true,
      groupMaxStudents: true,
      groupWaitlistLimit: true,
      groupDays: true,
      groupMode: true,
      groupJoinMode: true,
      groupStartDate: true,
      groupEndDate: true,
      groupRegStartDate: true,
      groupRegEndDate: true,
    },
  });

  if (!course || !isGroupType(course.type) || course.status !== "APPROVED") return;

  if (course.groupMaxStudents == null) return;

  const max = course.groupMaxStudents;
  // Closed after the registration period; open again only if the Teacher continues the group.
  const { open: waitlistOpen } = await getWaitlistWindow(course);
  const canOffer = waitlistOpen;
  const notices: PendingNotice[] = [];

  await prisma.$transaction(async (tx) => {
    await lockCourseWaitlist(tx, courseId);

    const entries = await tx.groupWaitlistEntry.findMany({
      where: { courseId, status: { in: ACTIVE } },
      orderBy: [{ joinedAt: "asc" }, { id: "asc" }],
      include: { student: { select: { firstName: true } } },
    });

    if (entries.length === 0) return;

    // Anyone who already holds a seat has taken it (or got one another way).
    const seated = await tx.enrollment.findMany({
      where: {
        courseId,
        studentId: { in: entries.map((e) => e.studentId) },
        status: { in: SEAT_HOLDING_STATUSES },
      },
      select: { studentId: true },
    });
    const seatedIds = new Set(seated.map((e) => e.studentId));

    const waiting: typeof entries = [];
    let heldOffers = 0;

    for (const entry of entries) {
      if (seatedIds.has(entry.studentId)) {
        await tx.groupWaitlistEntry.update({
          where: { id: entry.id },
          data: { status: GroupWaitlistStatus.ENROLLED },
        });
        continue;
      }

      // The waitlist is closed: everyone still in line is released (nobody can be offered a seat).
      if (!waitlistOpen) {
        await tx.groupWaitlistEntry.update({
          where: { id: entry.id },
          data: { status: GroupWaitlistStatus.CANCELLED, offerExpiresAt: null },
        });
        continue;
      }

      if (entry.status === GroupWaitlistStatus.OFFERED) {
        if (entry.offerExpiresAt && entry.offerExpiresAt > now) {
          heldOffers += 1;
        } else {
          await tx.groupWaitlistEntry.update({
            where: { id: entry.id },
            data: { status: GroupWaitlistStatus.EXPIRED },
          });
          notices.push({
            kind: "EXPIRED",
            parentId: entry.parentId,
            studentId: entry.studentId,
            studentName: entry.student.firstName,
            expiresAt: null,
          });
        }
        continue;
      }

      waiting.push(entry);
    }

    if (!canOffer || waiting.length === 0) return;

    const seats = await tx.enrollment.count({
      where: { courseId, status: { in: SEAT_HOLDING_STATUSES } },
    });
    const free = max - seats - heldOffers;

    if (free <= 0) return;

    const expiresAt = new Date(now.getTime() + GROUP_WAITLIST_OFFER_HOURS * 3_600_000);

    for (const entry of waiting.slice(0, free)) {
      await tx.groupWaitlistEntry.update({
        where: { id: entry.id },
        data: { status: GroupWaitlistStatus.OFFERED, offeredAt: now, offerExpiresAt: expiresAt },
      });
      notices.push({
        kind: "OFFERED",
        parentId: entry.parentId,
        studentId: entry.studentId,
        studentName: entry.student.firstName,
        expiresAt,
      });
    }
  });

  // After the commit: a notification failure must never undo an offer.
  for (const n of notices) {
    if (n.kind === "OFFERED" && n.expiresAt) {
      await notifyGroupWaitlistSeatOffered({
        parentId: n.parentId,
        courseId,
        studentId: n.studentId,
        studentName: n.studentName,
        courseTitle: course.courseTitle,
        expiresAt: n.expiresAt,
      });
    } else if (n.kind === "EXPIRED") {
      await notifyGroupWaitlistOfferExpired({
        parentId: n.parentId,
        courseId,
        studentName: n.studentName,
        courseTitle: course.courseTitle,
      });
    }
  }
}

/** Cron + safety net: advance every group that has anyone queued. */
export async function runGroupWaitlistSweep(now: Date = new Date()): Promise<{ courses: number }> {
  const rows = await prisma.groupWaitlistEntry.findMany({
    where: { status: { in: ACTIVE } },
    distinct: ["courseId"],
    select: { courseId: true },
  });

  for (const row of rows) {
    try {
      await advanceGroupWaitlist(row.courseId, now);
    } catch (error) {
      console.error("Group waitlist sweep failed for course", row.courseId, error);
    }
  }

  return { courses: rows.length };
}

/** Lazy trigger for page reads: never throws, never blocks the response on failure. */
export async function advanceGroupWaitlistSafely(courseId: string): Promise<void> {
  try {
    await advanceGroupWaitlist(courseId);
  } catch (error) {
    console.error("Group waitlist advance failed:", error);
  }
}

/* ── Parent actions ─────────────────────────────────────────────────── */

export async function joinGroupWaitlist(parentId: string, courseId: string, studentId: string) {
  const course = await prisma.course.findFirst({
    where: { id: courseId, status: "APPROVED" },
    select: {
      id: true,
      type: true,
      groupMaxStudents: true,
      groupWaitlistLimit: true,
      groupDays: true,
      groupMode: true,
      groupJoinMode: true,
      groupStartDate: true,
      groupEndDate: true,
      groupRegStartDate: true,
      groupRegEndDate: true,
      groupAgeMin: true,
      groupAgeMax: true,
    },
  });

  if (!course || !isGroupType(course.type)) {
    throw new GroupWaitlistError("Group class not found.", 404);
  }

  if (course.groupMaxStudents == null || course.groupWaitlistLimit == null) {
    throw new GroupWaitlistError("This group doesn't have a waitlist.", 409);
  }

  const student = await prisma.student.findFirst({
    where: { id: studentId, parentId },
    select: { id: true, age: true, dateOfBirth: true },
  });

  if (!student) {
    throw new GroupWaitlistError("This child profile doesn't belong to your account.", 404);
  }

  if (await isGroupClosing(courseId)) {
    throw new GroupWaitlistError(GROUP_CLOSED_JOIN_MESSAGE, 409);
  }

  if (!(await getWaitlistWindow({ ...course, id: courseId })).open) {
    throw new GroupWaitlistError(
      "The waitlist is closed because registration for this group has ended. It opens again only if the teacher continues the group.",
      409,
    );
  }

  if (!ageFitsGroup(studentAgeYears(student), course.groupAgeMin, course.groupAgeMax)) {
    throw new GroupWaitlistError(
      `This group is for ages ${course.groupAgeMin}–${course.groupAgeMax}, so this child can't join.`,
      409,
    );
  }

  if (await isStudentInGroup(courseId, studentId)) {
    throw new GroupWaitlistError("This child is already in this group.", 409);
  }

  // Hand any free seat to the people already in line before deciding anything.
  await advanceGroupWaitlist(courseId);

  const limit = course.groupWaitlistLimit;
  const max = course.groupMaxStudents;

  await prisma.$transaction(async (tx) => {
    await lockCourseWaitlist(tx, courseId);

    const now = new Date();
    const [seats, heldOffers, queued, existing] = await Promise.all([
      tx.enrollment.count({ where: { courseId, status: { in: SEAT_HOLDING_STATUSES } } }),
      tx.groupWaitlistEntry.count({
        where: { courseId, status: GroupWaitlistStatus.OFFERED, offerExpiresAt: { gt: now } },
      }),
      tx.groupWaitlistEntry.count({ where: { courseId, status: { in: ACTIVE } } }),
      tx.groupWaitlistEntry.findUnique({ where: { courseId_studentId: { courseId, studentId } } }),
    ]);

    if (existing && ACTIVE.includes(existing.status)) {
      throw new GroupWaitlistError("This child is already on the waitlist.", 409);
    }

    if (seats + heldOffers < max) {
      throw new GroupWaitlistError("A seat is free right now — you can enroll directly.", 409);
    }

    if (queued >= limit) {
      throw new GroupWaitlistError("The waitlist is full.", 409);
    }

    if (existing) {
      await tx.groupWaitlistEntry.update({
        where: { id: existing.id },
        data: {
          parentId,
          status: GroupWaitlistStatus.WAITING,
          joinedAt: now,
          offeredAt: null,
          offerExpiresAt: null,
        },
      });
    } else {
      await tx.groupWaitlistEntry.create({
        data: { courseId, parentId, studentId, status: GroupWaitlistStatus.WAITING, joinedAt: now },
      });
    }
  });

  return getMyWaitlistEntries(parentId, courseId);
}

export async function leaveGroupWaitlist(parentId: string, courseId: string, studentId: string) {
  const result = await prisma.groupWaitlistEntry.updateMany({
    where: { courseId, studentId, parentId, status: { in: ACTIVE } },
    data: { status: GroupWaitlistStatus.CANCELLED, offerExpiresAt: null },
  });

  if (result.count === 0) {
    throw new GroupWaitlistError("This child isn't on the waitlist.", 404);
  }

  // A released offer goes to the next parent in line.
  await advanceGroupWaitlistSafely(courseId);

  return getMyWaitlistEntries(parentId, courseId);
}
