import { logActivity } from "@/features/shared/server/activityLog.service";
import { closeCycleIfDue } from "@/features/shared/server/cycleClose.service";
import { lockCycle } from "@/features/shared/server/cycleSlots.service";
import {
    notifyLeaveHoldExcused,
    notifyLeaveHoldReminder,
} from "@/features/shared/server/notificationTriggers.service";
import { holdSessionForNewDate } from "@/features/shared/server/parentNoShow/hold";
import { getRescheduleDeadline } from "@/features/shared/server/rescheduleRequest/base";
import { runSessionFollowUps } from "@/features/shared/server/sessionFollowUp.service";
import { extendedDeadlineForLeave } from "@/features/shared/utils/cyclePlan";
import {
    LEAVE_HOLD_ADMIN_TIER,
    leaveHoldReminderTier,
} from "@/features/shared/utils/leaveHold";
import {
    calendarDateToDate,
    compareDates,
    dateToCalendarDate,
    daysBetween,
    todayInPlatformTz,
} from "@/lib/platformTime";
import { prisma } from "@/lib/prisma";
import { ClassSessionStatus, Prisma } from "@prisma/client";
import "server-only";

/**
 * Patch 10 — leave: hand-picked-date moves.
 *
 * A class of a hand-picked-dates cycle that falls inside approved teacher
 * leave is HELD (`PENDING_RESCHEDULE` + `heldForLeaveAt`) instead of being
 * moved by the system. The parent picks the new date with Patch 6B's
 * pick-a-date step (`parentNoShow/pickNewDate.ts`): any teacher-free time, any
 * free date up to the cycle's day 45.
 *
 *   parent picks in time      the class is SCHEDULED again on the new date
 *   reminders                 14 / 7 / 3 / 1 days before the last day (parent);
 *                             Admin is flagged from 3 days left
 *   no pick by day 45         EXCUSED: no strike, not counted, not forfeited,
 *                             written settled; the cycle gets its extended
 *                             deadline and the normal make-up search runs
 *   cycle closes / refunded   same result, done by `countHeldSessions`
 *
 * Every step is a conditional update, so the read, the sweep and the cycle
 * close can all trigger it and it still happens once.
 */

/** Runs inside the leave-shift transaction, under the cycle lock. */
export async function holdSessionForLeave(
  tx: Prisma.TransactionClient,
  sessionId: string,
  source: { by: "TEACHER" | "PARENT"; id: string | null },
  now: Date,
): Promise<boolean> {
  const held = await holdSessionForNewDate(tx, sessionId, ClassSessionStatus.SCHEDULED);

  if (!held) return false;

  await tx.classSession.update({
    where: { id: sessionId },
    data: {
      heldForLeaveAt: now,
      // Patch 11: which side's leave holds it.
      heldForLeaveId: source.by === "TEACHER" ? source.id : null,
      heldForParentLeaveId: source.by === "PARENT" ? source.id : null,
      leaveHoldReminderTier: 0,
    },
  });

  return true;
}

const heldSelect = {
  id: true,
  status: true,
  cycleId: true,
  heldForLeaveAt: true,
  heldForLeaveId: true,
  heldForParentLeaveId: true,
  leaveHoldReminderTier: true,
} as const;

/**
 * Excuses one held class whose time ran out (day 45 passed). Safe to repeat;
 * true only for the call that changed it.
 */
export async function lapseHeldLeaveClass(
  sessionId: string,
  now: Date = new Date(),
): Promise<boolean> {
  const session = await prisma.classSession.findUnique({
    where: { id: sessionId },
    select: heldSelect,
  });

  if (
    !session ||
    !session.cycleId ||
    !session.heldForLeaveAt ||
    session.status !== ClassSessionStatus.PENDING_RESCHEDULE
  ) {
    return false;
  }

  const limit = await getRescheduleDeadline(session);

  if (!limit || compareDates(todayInPlatformTz(now), limit.deadline) <= 0) return false;

  const cycleId = session.cycleId;

  const byParent = session.heldForParentLeaveId !== null;
  const leave = session.heldForParentLeaveId
    ? await prisma.parentLeave.findUnique({
        where: { id: session.heldForParentLeaveId },
        select: { endDate: true },
      })
    : session.heldForLeaveId
      ? await prisma.leaveRequest.findUnique({
          where: { id: session.heldForLeaveId },
          select: { endDate: true },
        })
      : null;

  const changed = await prisma.$transaction(
    async (tx) => {
      await lockCycle(tx, cycleId);

      const result = await tx.classSession.updateMany({
        where: {
          id: session.id,
          status: ClassSessionStatus.PENDING_RESCHEDULE,
          heldForLeaveAt: { not: null },
        },
        data: {
          status: ClassSessionStatus.EXCUSED,
          cancelledAt: now,
          cancelledByRole: "SYSTEM",
          cancelReason: byParent
            ? "Student on leave, and no new date was picked within the cycle's 45 days."
            : "Teacher on approved leave, and no new date was picked within the cycle's 45 days.",
          // Excused classes are written already settled (see leaveShift.service.ts).
          settledAt: now,
        },
      });

      if (result.count === 0) return false;

      const cycle = await tx.enrollmentCycle.findUnique({
        where: { id: cycleId },
        select: { startDate: true, extendedDeadline: true },
      });

      if (cycle) {
        const cycleStart = dateToCalendarDate(cycle.startDate);
        const wanted = extendedDeadlineForLeave(
          cycleStart,
          leave ? dateToCalendarDate(leave.endDate) : limit.deadline,
        );
        const existing = cycle.extendedDeadline ? dateToCalendarDate(cycle.extendedDeadline) : null;

        if (!existing || compareDates(wanted, existing) > 0) {
          await tx.enrollmentCycle.update({
            where: { id: cycleId },
            data: { extendedDeadline: calendarDateToDate(wanted) },
          });
        }
      }

      return true;
    },
    { timeout: 15_000 },
  );

  if (!changed) return false;

  await logActivity({
    action: "CLASS_SESSION_OUTCOME",
    actorRole: "SYSTEM",
    description:
      "Class held for leave excused: no new date was picked in time. It is not counted and not held against the parent; a make-up is looked for.",
    metadata: {
      sessionId: session.id,
      cycleId,
      heldForLeaveId: session.heldForLeaveId,
      heldForParentLeaveId: session.heldForParentLeaveId,
    },
  });

  await notifyLeaveHoldExcused(session.id);

  // The excused class's make-up (after the leave), then the cycle close.
  await runSessionFollowUps(session.id, now);
  await closeCycleIfDue(cycleId, now);

  return true;
}

/**
 * Sweep / read-time step: excuses every held leave class whose time ran out.
 * `enrollmentIds` limits it to what a read is about to list.
 */
export async function lapseDueLeaveHolds(
  now: Date = new Date(),
  scope: { enrollmentIds?: string[] } = {},
): Promise<number> {
  if (scope.enrollmentIds && scope.enrollmentIds.length === 0) return 0;

  const held = await prisma.classSession.findMany({
    where: {
      status: ClassSessionStatus.PENDING_RESCHEDULE,
      heldForLeaveAt: { not: null },
      cycleId: { not: null },
      ...(scope.enrollmentIds ? { enrollmentId: { in: scope.enrollmentIds } } : {}),
    },
    select: { id: true },
    take: 200,
  });

  let lapsed = 0;

  for (const { id } of held) {
    try {
      if (await lapseHeldLeaveClass(id, now)) lapsed += 1;
    } catch (err) {
      console.error(`Leave-hold lapse failed for session ${id}:`, err);
    }
  }

  return lapsed;
}

/**
 * Sweep step: reminds the parent of every class still waiting for a new date
 * (14 / 7 / 3 / 1 days before the last day — only the highest tier reached is
 * sent) and, from `LEAVE_HOLD_ADMIN_TIER` on, flags Admin. Each tier is
 * claimed with a conditional update, so a repeat run never double-sends.
 */
export async function sendLeaveHoldReminders(now: Date = new Date()): Promise<number> {
  const held = await prisma.classSession.findMany({
    where: {
      status: ClassSessionStatus.PENDING_RESCHEDULE,
      heldForLeaveAt: { not: null },
      cycleId: { not: null },
    },
    select: heldSelect,
    take: 200,
  });

  let sent = 0;

  for (const session of held) {
    try {
      const limit = await getRescheduleDeadline(session);

      if (!limit) continue;

      const daysLeft = daysBetween(todayInPlatformTz(now), limit.deadline);

      // Past the last day: the lapse step handles it.
      if (daysLeft < 0) continue;

      const tier = leaveHoldReminderTier(daysLeft);

      if (tier <= session.leaveHoldReminderTier) continue;

      const claimed = await prisma.classSession.updateMany({
        where: {
          id: session.id,
          status: ClassSessionStatus.PENDING_RESCHEDULE,
          leaveHoldReminderTier: { lt: tier },
        },
        data: { leaveHoldReminderTier: tier },
      });

      if (claimed.count === 0) continue;

      await notifyLeaveHoldReminder(session.id, {
        daysLeft,
        lastDay: limit.deadline,
        flagAdmin: tier >= LEAVE_HOLD_ADMIN_TIER && session.leaveHoldReminderTier < LEAVE_HOLD_ADMIN_TIER,
      });

      sent += 1;
    } catch (err) {
      console.error(`Leave-hold reminder failed for session ${session.id}:`, err);
    }
  }

  return sent;
}
