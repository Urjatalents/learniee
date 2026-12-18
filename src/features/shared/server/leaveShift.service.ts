import "server-only";

import { prisma } from "@/lib/prisma";
import {
  Prisma,
  ClassSessionStatus,
  CycleStatus,
  LeaveRequestStatus,
  RescheduleRequestStatus,
} from "@prisma/client";

import {
  addDays,
  calendarDateToDate,
  compareDates,
  dateToCalendarDate,
  isValidTimeOfDay,
  todayInPlatformTz,
  type CalendarDate,
} from "@/lib/platformTime";
import {
  cycleDeadlineDate,
  excusedMakeupDeadlineDate,
  extendedDeadlineForLeave,
} from "@/features/shared/utils/cyclePlan";
import { minutesToTime } from "@/features/shared/utils/availability";
import { findNextFreeSlot, type FreeSlot } from "@/features/shared/utils/makeupSlots";
import { DEFAULT_SESSION_LENGTH_MINUTES, SESSION_POLICY } from "@/lib/platformConfig";
import { lockCycle, loadSlotContext } from "@/features/shared/server/cycleSlots.service";
import { isGroupType } from "@/features/courses/utils/groupClass";
import { findEndOfPlanSlot } from "@/features/shared/server/endOfPlanSlot.service";
import { holdSessionForLeave } from "@/features/shared/server/leaveHold/hold";
import {
  notifyLeaveHoldAdminFlag,
  notifyParentLeaveToTeacher,
  notifySessionsMovedForLeave,
  type LeaveShiftNotice,
} from "@/features/shared/server/notificationTriggers.service";
import { logActivity } from "@/features/shared/server/activityLog.service";
import { closePendingRescheduleRequests } from "@/features/shared/server/rescheduleRequest/close";
import { runSessionFollowUps } from "@/features/shared/server/sessionFollowUp.service";
import { hasCancelNotice } from "@/features/shared/utils/sessionOutcome";

/**
 * Teacher leave, Part 1C §2: when Admin approves a leave, the
 * teacher's not-yet-started cycle sessions that fall inside it are
 * moved inside each cycle's 45-day window, and the parents are told.
 * Patch 9: on a weekly plan (repeating weekdays) a class moves to the
 * END of the plan — same weekday and time, checked against the
 * teacher's free time. Patch 10: on a hand-picked-dates cycle the class is HELD
 * instead — it stays pending and the PARENT picks the new date (any teacher-free
 * of day, any free date up to day 45, Patch 6B's pick-a-date step), with
 * reminders and an Admin flag (`leaveHold/hold.ts`). A session that has no
 * free slot inside its window is marked EXCUSED (Phase 2.1): no strike (the leave was
 * approved), not counted, not forfeited, and written already settled
 * so the parent's 48-hour window and the payout never wait on it. The
 * cycle gets an extended deadline (Phase 2.2) and the normal follow-up
 * then looks for a make-up slot after the leave; if none fits it is
 * dropped (Phase 2.3).
 *
 * Idempotent and repairable: a moved session is no longer inside the
 * leave, so running this again finds nothing to do. The sweep re-runs
 * it for every approved leave that has not ended, which covers a
 * request that died half-way. Legacy sessions (no `cycleId`) are left
 * alone, as is anything already started, joined, or over.
 *
 * Leave dates are saved as plain dates (UTC midnight of a platform
 * calendar date, see `leaveRequest.service.ts`) and are read here as
 * calendar dates.
 *
 * Phase 1: a class under the cancel-notice window (4 h) is not
 * shifted; it follows the normal teacher cancel rules. Pending
 * reschedule requests touching the leave are closed (and both sides
 * told) before anything moves.
 */

export interface ShiftOutcome {
  sessionId: string;
  enrollmentId: string;
  kind: "MOVED" | "EXCUSED" | "HELD";
  from: Date;
  to: Date | null;
  /** Patch 9: moved to the end of a weekly plan. */
  toEnd?: boolean;
  /** Patch 10 (HELD): the last day the parent may pick. */
  lastDay?: CalendarDate;
}

/** Whose leave is moving the classes (Patch 11 adds the parent's). */
interface LeaveSource {
  by: "TEACHER" | "PARENT";
  id: string | null;
}

const PENDING_RESCHEDULE: RescheduleRequestStatus[] = [
  RescheduleRequestStatus.PENDING_TEACHER_APPROVAL,
  RescheduleRequestStatus.PENDING_PARENT_APPROVAL,
];

export async function applyApprovedLeaveToSessions(
  leaveRequestId: string,
  now: Date = new Date(),
): Promise<{ moved: number; excused: number; held: number }> {
  const leave = await prisma.leaveRequest.findUnique({ where: { id: leaveRequestId } });

  if (!leave || leave.status !== LeaveRequestStatus.APPROVED) {
    return { moved: 0, excused: 0, held: 0 };
  }

  const leaveStart = dateToCalendarDate(leave.startDate);
  const leaveEnd = dateToCalendarDate(leave.endDate);

  const affected = await prisma.classSession.findMany({
    where: {
      teacherId: leave.teacherId,
      cycleId: { not: null },
      status: ClassSessionStatus.SCHEDULED,
      teacherStartedAt: null,
      studentJoinedAt: null,
      startsAt: { gte: new Date(now.getTime() + SESSION_POLICY.cancelNoticeHours * 3_600_000) },
      scheduledDate: { gte: calendarDateToDate(leaveStart), lte: calendarDateToDate(leaveEnd) },
    },
    select: { id: true },
    orderBy: { startsAt: "asc" },
  });

  // Phase 1.2: before anything moves, close every pending reschedule
  // request that this leave makes moot — for a class inside the leave,
  // or asking for a slot inside it — and tell both sides. Idempotent.
  try {
    await closePendingRescheduleRequests(
      {
        teacherId: leave.teacherId,
        OR: [
          { classSessionId: { in: affected.map((a) => a.id) } },
          {
            proposedDate: {
              gte: calendarDateToDate(leaveStart),
              lte: calendarDateToDate(leaveEnd),
            },
          },
        ],
      },
      "TEACHER_LEAVE",
      now,
    );
  } catch (err) {
    console.error(`Closing reschedule requests for leave ${leaveRequestId} failed:`, err);
  }

  const outcomes: ShiftOutcome[] = [];

  for (const { id } of affected) {
    try {
      const outcome = await shiftOneSession(id, leaveStart, leaveEnd, now, {
        by: "TEACHER",
        id: leave.id,
      });
      if (outcome) outcomes.push(outcome);
    } catch (err) {
      // One session failing (say, a slot taken a moment ago) must
      // not stop the rest; the sweep retries it.
      console.error(`Leave shift failed for session ${id}:`, err);
    }
  }

  for (const notice of groupByEnrollment(outcomes)) {
    await notifySessionsMovedForLeave(notice);
  }

  const moved = outcomes.filter((o) => o.kind === "MOVED").length;
  const held = outcomes.filter((o) => o.kind === "HELD").length;
  const excused = outcomes.length - moved - held;

  if (outcomes.length > 0) {
    await logActivity({
      action: "SESSION_MOVED_FOR_LEAVE",
      actorRole: "SYSTEM",
      description: `Teacher leave approved: ${moved} class(es) moved, ${held} waiting for the parent's new date, ${excused} excused (no free slot in the 45-day window).`,
      metadata: { leaveRequestId, teacherId: leave.teacherId, moved, held, excused },
    });
  }

  // Patch 10: flag Admin once for the classes now waiting on parents.
  if (held > 0) {
    await notifyLeaveHoldAdminFlag({
      teacherId: leave.teacherId,
      count: held,
      leaveStart,
      leaveEnd,
    });
  }

  // Phase 2.2: look for each excused class's make-up now (after the
  // leave, possibly past day 45). Never throws; the sweep repairs
  // anything this misses (`repairPendingFollowUps`).
  for (const outcome of outcomes) {
    if (outcome.kind === "EXCUSED") await runSessionFollowUps(outcome.sessionId, now);
  }

  return { moved, excused, held };
}

/** One notice per enrollment, listing what happened to each class. */
function groupByEnrollment(outcomes: ShiftOutcome[]): LeaveShiftNotice[] {
  const byEnrollment = new Map<string, LeaveShiftNotice>();

  for (const outcome of outcomes) {
    const notice = byEnrollment.get(outcome.enrollmentId) ?? {
      enrollmentId: outcome.enrollmentId,
      moved: [],
      excused: [],
      held: [],
    };

    if (outcome.kind === "HELD" && outcome.lastDay) {
      notice.held?.push({ from: outcome.from, lastDay: outcome.lastDay });
    } else if (outcome.kind === "MOVED" && outcome.to) {
      notice.moved.push({ from: outcome.from, to: outcome.to, toEnd: outcome.toEnd });
    } else {
      notice.excused.push(outcome.from);
    }

    byEnrollment.set(outcome.enrollmentId, notice);
  }

  return [...byEnrollment.values()];
}

function shiftOneSession(
  sessionId: string,
  leaveStart: CalendarDate,
  leaveEnd: CalendarDate,
  now: Date,
  source: LeaveSource,
): Promise<ShiftOutcome | null> {
  return prisma.$transaction(
    (tx) => shiftOneSessionInTx(tx, sessionId, leaveStart, leaveEnd, now, source),
    { timeout: 15_000 },
  );
}

async function shiftOneSessionInTx(
  tx: Prisma.TransactionClient,
  sessionId: string,
  leaveStart: CalendarDate,
  leaveEnd: CalendarDate,
  now: Date,
  source: LeaveSource,
): Promise<ShiftOutcome | null> {
  const byParent = source.by === "PARENT";
  const first = await tx.classSession.findUnique({
    where: { id: sessionId },
    select: { cycleId: true },
  });

  if (!first?.cycleId) return null;

  await lockCycle(tx, first.cycleId);

  // Re-read under the lock: the state may have changed since the
  // list was loaded (started, cancelled, already moved).
  const session = await tx.classSession.findUnique({
    where: { id: sessionId },
    include: {
      enrollment: {
        select: {
          scheduleTime: true,
          sessionLengthMinutes: true,
          isLegacy: true,
          course: { select: { type: true } },
        },
      },
      cycle: {
        select: {
          startDate: true,
          endDate: true,
          customDates: true,
          status: true,
          extendedDeadline: true,
        },
      },
      makeupFor: { select: { status: true } },
    },
  });

  if (
    !session ||
    !session.cycle ||
    session.enrollment.isLegacy ||
    session.status !== ClassSessionStatus.SCHEDULED ||
    session.teacherStartedAt !== null ||
    session.studentJoinedAt !== null ||
    !session.startsAt ||
    !session.endsAt ||
    // Phase 1.6: under the notice window it can't be shifted.
    !hasCancelNotice(session.startsAt, now) ||
    // Patch 11: one student's leave can't move a group class.
    (byParent && isGroupType(session.enrollment.course.type))
  ) {
    return null;
  }

  const currentDate = dateToCalendarDate(session.scheduledDate);

  if (compareDates(currentDate, leaveStart) < 0 || compareDates(currentDate, leaveEnd) > 0) {
    return null;
  }

  const time = session.scheduledTime;
  const lengthMinutes =
    session.lengthMinutes ??
    session.enrollment.sessionLengthMinutes ??
    DEFAULT_SESSION_LENGTH_MINUTES;

  const cycleStart = dateToCalendarDate(session.cycle.startDate);

  // The make-up of an excused class may sit past day 45; it may also be
  // moved inside that longer window. Everything else stops at day 45.
  const deadline =
    session.makeupFor?.status === ClassSessionStatus.EXCUSED
      ? excusedMakeupDeadlineDate(
          cycleStart,
          session.cycle.extendedDeadline
            ? dateToCalendarDate(session.cycle.extendedDeadline)
            : null,
        )
      : cycleDeadlineDate(cycleStart);
  const today = todayInPlatformTz(now);
  const dayAfterCurrent = addDays(currentDate, 1);
  const earliest = compareDates(today, dayAfterCurrent) > 0 ? today : dayAfterCurrent;

  let slot: FreeSlot | null = null;
  // Patch 10: a hand-picked-dates class waits for the parent's new date.
  let hold = false;

  // Patch 9: no hand-picked dates = the classes repeat weekly.
  const weeklyPlan = session.cycle.customDates.length === 0;
  const canMove = session.cycle.status === CycleStatus.OPEN && isValidTimeOfDay(time);
  const handPicked = !weeklyPlan && !isGroupType(session.enrollment.course.type);

  if (canMove && weeklyPlan) {
    const cycleEnd = dateToCalendarDate(session.cycle.endDate);

    slot = await findEndOfPlanSlot(tx, {
      enrollmentId: session.enrollmentId,
      teacherId: session.teacherId,
      studentId: session.studentId,
      originalDate: currentDate,
      time,
      lengthMinutes,
      after: compareDates(leaveEnd, cycleEnd) > 0 ? leaveEnd : cycleEnd,
      deadline,
      excludeSessionId: session.id,
      extraLeave: { start: leaveStart, end: leaveEnd },
      now,
    });
  } else if (canMove && handPicked) {
    // Patch 10: the parent may pick any day from today to the deadline at the
    // SAME time of day. Hold the class only if at least one such time is free
    // (any weekday); otherwise it has no slot and is excused, as before.
    const from = todayInPlatformTz(now);

    if (compareDates(from, deadline) <= 0) {
      const context = await loadSlotContext(tx, {
        enrollmentId: session.enrollmentId,
        teacherId: session.teacherId,
        studentId: session.studentId,
        from,
        to: deadline,
        excludeSessionId: session.id,
        checkWindows: true,
        groupClassTime: time,
      });

      context.leaves = [...context.leaves, { start: leaveStart, end: leaveEnd }];

      // The parent chooses the time too, so any teacher-free time will do.
      hold = Array.from({ length: 48 }, (_, i) => minutesToTime(i * 30)).some(
        (candidate) =>
          findNextFreeSlot({
            now,
            earliest: from,
            deadline,
            scheduleDays: [0, 1, 2, 3, 4, 5, 6],
            time: candidate,
            lengthMinutes,
            context,
          }) !== null,
      );
    }
  } else if (canMove && compareDates(earliest, deadline) <= 0) {
    const context = await loadSlotContext(tx, {
      enrollmentId: session.enrollmentId,
      teacherId: session.teacherId,
      studentId: session.studentId,
      from: earliest,
      to: deadline,
      excludeSessionId: session.id,
    });

    // The leave being applied (or previewed) counts even if it is
    // not saved as APPROVED yet.
    context.leaves = [...context.leaves, { start: leaveStart, end: leaveEnd }];

    // The teacher's own schedule days come from the enrollment.
    const enrollment = await tx.enrollment.findUniqueOrThrow({
      where: { id: session.enrollmentId },
      select: { scheduleDays: true },
    });

    slot = findNextFreeSlot({
      now,
      earliest,
      deadline,
      scheduleDays: enrollment.scheduleDays,
      time,
      lengthMinutes,
      context,
    });
  }

  // Any pending reschedule request for this session is now moot. (For a
  // parent leave they are closed after the commit, so both sides are told.)
  if (!byParent) {
    await tx.rescheduleRequest.updateMany({
      where: { classSessionId: session.id, status: { in: PENDING_RESCHEDULE } },
      data: { status: RescheduleRequestStatus.CANCELLED, respondedAt: now },
    });
  }

  // Patch 10: held — stays pending, the parent picks (`pickNewDate`).
  if (hold) {
    // If the class changed under us (nothing should, we hold the cycle lock),
    // leave it for the next run rather than excusing it.
    if (!(await holdSessionForLeave(tx, session.id, source, now))) return null;

    return {
      sessionId: session.id,
      enrollmentId: session.enrollmentId,
      kind: "HELD" as const,
      from: session.startsAt,
      to: null,
      lastDay: deadline,
    };
  }

  if (slot) {
    await tx.classSession.update({
      where: { id: session.id },
      data: {
        scheduledDate: calendarDateToDate(slot.date),
        startsAt: slot.startsAt,
        endsAt: slot.endsAt,
        ...(byParent
          ? {}
          : {
              movedForLeaveId: source.id,
              movedFromStartsAt: session.movedFromStartsAt ?? session.startsAt,
            }),
      },
    });

    return {
      sessionId: session.id,
      enrollmentId: session.enrollmentId,
      kind: "MOVED" as const,
      from: session.startsAt,
      to: slot.startsAt,
      toEnd: weeklyPlan,
    };
  }

  // No free slot inside the window: EXCUSED. No strike, not counted, not
  // forfeited. Written already settled so the 48-hour parent window and
  // the cycle payout don't wait on it. `followUpAppliedAt` stays null on
  // purpose: the follow-up (make-up after the leave) runs next, and the
  // cycle does not close until it has placed or dropped this class.
  await tx.classSession.update({
    where: { id: session.id },
    data: {
      status: ClassSessionStatus.EXCUSED,
      cancelledAt: now,
      cancelledByRole: "SYSTEM",
      cancelReason: byParent
        ? "Student on leave and no free slot fits inside the cycle's 45-day window."
        : "Teacher on approved leave and no free slot fits inside the cycle's 45-day window.",
      ...(byParent ? { heldForParentLeaveId: source.id } : {}),
      settledAt: now,
    },
  });

  // Phase 2.2: open the cycle's extended window (never shortens it).
  const wanted = extendedDeadlineForLeave(cycleStart, leaveEnd);
  const existing = session.cycle.extendedDeadline
    ? dateToCalendarDate(session.cycle.extendedDeadline)
    : null;

  if (!existing || compareDates(wanted, existing) > 0) {
    await tx.enrollmentCycle.update({
      where: { id: session.cycleId! },
      data: { extendedDeadline: calendarDateToDate(wanted) },
    });
  }

  return {
    sessionId: session.id,
    enrollmentId: session.enrollmentId,
    kind: "EXCUSED" as const,
    from: session.startsAt,
    to: null,
  };
}

export interface LeaveImpact {
  /** Classes that will move to a new slot. */
  moving: number;
  /** Patch 10: hand-picked-dates classes that will wait for the parent's new date. */
  holding: number;
  /** Classes with no free slot in their 45-day window: marked excused. */
  excused: number;
  /** Classes under the notice window: left alone, normal teacher cancel rules apply. */
  tooSoon: number;
  /** Patch 7: the classes counted in `excused` (they cannot fit inside their window). */
  blockedClasses: { sessionId: string; enrollmentId: string; startsAt: Date }[];
  /** Patch 8: every class that would be shifted. `to` is null when it has no free slot. */
  shifts: { sessionId: string; from: Date; to: Date | null; held?: boolean }[];
  /** Patch 8: the classes counted in `tooSoon`. */
  tooSoonSessionIds: string[];
}

/** Thrown on purpose to roll back the preview transaction. */
class PreviewRollback extends Error {
  constructor(readonly impact: LeaveImpact) {
    super("preview rollback");
  }
}

/**
 * Phase 1.7: what approving this leave would do, without doing it.
 * Runs the real shift for every affected class inside one transaction
 * (so each class sees the slots the earlier ones took) and then rolls
 * the whole thing back. Nothing is saved and nobody is notified.
 */
export async function previewLeaveImpact(
  leave: { teacherId: string; startDate: Date; endDate: Date },
  now: Date = new Date(),
): Promise<LeaveImpact> {
  const leaveStart = dateToCalendarDate(leave.startDate);
  const leaveEnd = dateToCalendarDate(leave.endDate);

  const base: Prisma.ClassSessionWhereInput = {
    teacherId: leave.teacherId,
    cycleId: { not: null },
    status: ClassSessionStatus.SCHEDULED,
    teacherStartedAt: null,
    studentJoinedAt: null,
    scheduledDate: { gte: calendarDateToDate(leaveStart), lte: calendarDateToDate(leaveEnd) },
  };

  const noticeCutoff = new Date(now.getTime() + SESSION_POLICY.cancelNoticeHours * 3_600_000);

  const tooSoonRows = await prisma.classSession.findMany({
    where: { ...base, startsAt: { gt: now, lt: noticeCutoff } },
    select: { id: true },
    orderBy: { startsAt: "asc" },
  });
  const tooSoonSessionIds = tooSoonRows.map((row) => row.id);
  const tooSoon = tooSoonSessionIds.length;

  const affected = await prisma.classSession.findMany({
    where: { ...base, startsAt: { gte: noticeCutoff } },
    select: { id: true },
    orderBy: { startsAt: "asc" },
  });

  try {
    await prisma.$transaction(
      async (tx) => {
        let moving = 0;
        let holding = 0;
        const blockedClasses: LeaveImpact["blockedClasses"] = [];
        const shifts: LeaveImpact["shifts"] = [];

        for (const { id } of affected) {
          const outcome = await shiftOneSessionInTx(tx, id, leaveStart, leaveEnd, now, {
            by: "TEACHER",
            id: null,
          });
          if (outcome) {
            shifts.push({
              sessionId: outcome.sessionId,
              from: outcome.from,
              to: outcome.to,
              ...(outcome.kind === "HELD" ? { held: true } : {}),
            });
          }
          if (outcome?.kind === "MOVED") moving += 1;
          else if (outcome?.kind === "HELD") holding += 1;
          else if (outcome?.kind === "EXCUSED") {
            blockedClasses.push({
              sessionId: outcome.sessionId,
              enrollmentId: outcome.enrollmentId,
              startsAt: outcome.from,
            });
          }
        }

        throw new PreviewRollback({
          moving,
          holding,
          excused: blockedClasses.length,
          tooSoon,
          blockedClasses,
          shifts,
          tooSoonSessionIds,
        });
      },
      { timeout: 30_000 },
    );
  } catch (err) {
    if (err instanceof PreviewRollback) return err.impact;
    throw err;
  }

  return {
    moving: 0,
    holding: 0,
    excused: 0,
    tooSoon,
    blockedClasses: [],
    shifts: [],
    tooSoonSessionIds,
  };
}

export interface ParentLeaveRange {
  id: string;
  studentId: string;
  startDate: Date;
  endDate: Date;
}

/**
 * Patch 11: moves the child's classes that fall inside a parent leave, by the
 * same rules as a teacher leave (weekly plan: to the end of the plan;
 * hand-picked dates: held for a new date; no slot: EXCUSED). Runs inside the
 * caller's transaction so the caller can roll everything back (the 45-day
 * check). Group classes are left alone. Call `finishParentLeaveShift` after
 * the commit.
 */
export async function shiftForParentLeaveInTx(
  tx: Prisma.TransactionClient,
  leave: ParentLeaveRange,
  now: Date,
): Promise<ShiftOutcome[]> {
  const leaveStart = dateToCalendarDate(leave.startDate);
  const leaveEnd = dateToCalendarDate(leave.endDate);

  const affected = await tx.classSession.findMany({
    where: {
      studentId: leave.studentId,
      cycleId: { not: null },
      status: ClassSessionStatus.SCHEDULED,
      teacherStartedAt: null,
      studentJoinedAt: null,
      startsAt: { gte: new Date(now.getTime() + SESSION_POLICY.cancelNoticeHours * 3_600_000) },
      scheduledDate: { gte: calendarDateToDate(leaveStart), lte: calendarDateToDate(leaveEnd) },
    },
    select: { id: true, cycleId: true },
    orderBy: { startsAt: "asc" },
  });

  // Lock every cycle first, in one fixed order, so two requests can't deadlock.
  const cycleIds = [...new Set(affected.flatMap((a) => (a.cycleId ? [a.cycleId] : [])))].sort();

  for (const cycleId of cycleIds) await lockCycle(tx, cycleId);

  const outcomes: ShiftOutcome[] = [];

  for (const { id } of affected) {
    const outcome = await shiftOneSessionInTx(tx, id, leaveStart, leaveEnd, now, {
      by: "PARENT",
      id: leave.id,
    });
    if (outcome) outcomes.push(outcome);
  }

  return outcomes;
}

/** Thrown on purpose to roll back a parent-leave preview. */
class ParentPreviewRollback extends Error {
  constructor(readonly outcomes: ShiftOutcome[]) {
    super("parent leave preview rollback");
  }
}

export interface ParentLeaveImpact {
  moving: number;
  holding: number;
  excused: number;
  /** Classes that have no free slot inside their 45-day window. */
  blocked: ShiftOutcome[];
}

/**
 * Patch 12: what a parent leave would do, without doing it. Runs the real
 * shift inside a transaction that is always rolled back.
 */
export async function previewParentLeaveImpact(
  leave: Omit<ParentLeaveRange, "id">,
  now: Date = new Date(),
): Promise<ParentLeaveImpact> {
  let outcomes: ShiftOutcome[];

  try {
    await prisma.$transaction(
      async (tx) => {
        throw new ParentPreviewRollback(
          await shiftForParentLeaveInTx(tx, { ...leave, id: "preview" }, now),
        );
      },
      { timeout: 30_000 },
    );
    outcomes = [];
  } catch (err) {
    if (!(err instanceof ParentPreviewRollback)) throw err;
    outcomes = err.outcomes;
  }

  const blocked = outcomes.filter((o) => o.kind === "EXCUSED");

  return {
    moving: outcomes.filter((o) => o.kind === "MOVED").length,
    holding: outcomes.filter((o) => o.kind === "HELD").length,
    excused: blocked.length,
    blocked,
  };
}

/**
 * Patch 11: everything that follows a committed parent-leave shift — close the
 * reschedule requests it makes moot, tell the parent and teachers, flag Admin
 * for held classes, log it and look for make-ups. Never throws.
 */
export async function finishParentLeaveShift(
  leave: ParentLeaveRange,
  outcomes: ShiftOutcome[],
  now: Date = new Date(),
): Promise<void> {
  const leaveStart = dateToCalendarDate(leave.startDate);
  const leaveEnd = dateToCalendarDate(leave.endDate);

  try {
    const enrollments = await prisma.enrollment.findMany({
      where: { studentId: leave.studentId },
      select: { id: true, teacherId: true, course: { select: { type: true } } },
    });
    const individual = enrollments.filter((e) => !isGroupType(e.course.type));

    await closePendingRescheduleRequests(
      {
        enrollmentId: { in: individual.map((e) => e.id) },
        OR: [
          { classSessionId: { in: outcomes.map((o) => o.sessionId) } },
          {
            proposedDate: {
              gte: calendarDateToDate(leaveStart),
              lte: calendarDateToDate(leaveEnd),
            },
          },
        ],
      },
      "PARENT_LEAVE",
      now,
    );

    if (outcomes.length === 0) return;

    for (const notice of groupByEnrollment(outcomes)) {
      await notifySessionsMovedForLeave({ ...notice, byParent: true });

      const teacherId = enrollments.find((e) => e.id === notice.enrollmentId)?.teacherId;
      if (!teacherId) continue;

      await notifyParentLeaveToTeacher({ ...notice, teacherId, leaveStart, leaveEnd });

      const held = notice.held?.length ?? 0;

      if (held > 0) {
        await notifyLeaveHoldAdminFlag({
          teacherId,
          count: held,
          leaveStart,
          leaveEnd,
          byParent: true,
        });
      }
    }

    await logActivity({
      action: "SESSION_MOVED_FOR_LEAVE",
      actorRole: "PARENT",
      description: `Parent leave: ${outcomes.filter((o) => o.kind === "MOVED").length} class(es) moved, ${outcomes.filter((o) => o.kind === "HELD").length} waiting for a new date, ${outcomes.filter((o) => o.kind === "EXCUSED").length} excused.`,
      metadata: { parentLeaveId: leave.id, studentId: leave.studentId },
    });

    for (const outcome of outcomes) {
      if (outcome.kind === "EXCUSED") await runSessionFollowUps(outcome.sessionId, now);
    }
  } catch (err) {
    console.error(`Post-shift steps for parent leave ${leave.id} failed:`, err);
  }
}

/**
 * Sweep step (Patch 11): moves classes that appeared inside a parent leave
 * after it was saved (for example a renewal's new cycle).
 */
export async function reapplyParentLeaves(now: Date = new Date()): Promise<number> {
  const today = todayInPlatformTz(now);

  const leaves = await prisma.parentLeave.findMany({
    where: { status: LeaveRequestStatus.APPROVED, endDate: { gte: calendarDateToDate(today) } },
    select: { id: true, studentId: true, startDate: true, endDate: true },
    orderBy: { startDate: "asc" },
    take: 200,
  });

  let changed = 0;

  for (const leave of leaves) {
    try {
      const outcomes = await prisma.$transaction(
        (tx) => shiftForParentLeaveInTx(tx, leave, now),
        { timeout: 30_000 },
      );

      if (outcomes.length > 0) {
        await finishParentLeaveShift(leave, outcomes, now);
        changed += outcomes.length;
      }
    } catch (err) {
      console.error(`Re-applying parent leave ${leave.id} failed:`, err);
    }
  }

  return changed;
}

/**
 * Sweep step: re-applies every approved leave that has not ended yet,
 * so a shift that failed part-way is finished. Cheap when there is
 * nothing to move (one indexed query per leave).
 */
export async function reapplyApprovedLeaves(now: Date = new Date()): Promise<number> {
  const today = todayInPlatformTz(now);

  const leaves = await prisma.leaveRequest.findMany({
    where: {
      status: LeaveRequestStatus.APPROVED,
      endDate: { gte: calendarDateToDate(addDays(today, -1)) },
    },
    select: { id: true },
    orderBy: { startDate: "asc" },
    take: 200,
  });

  let changed = 0;

  for (const { id } of leaves) {
    try {
      const result = await applyApprovedLeaveToSessions(id, now);
      changed += result.moved + result.excused + result.held;
    } catch (err) {
      console.error(`Re-applying leave ${id} failed:`, err);
    }
  }

  return changed;
}
