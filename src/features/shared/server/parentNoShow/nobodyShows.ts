import { isGroupType } from "@/features/courses/utils/groupClass";
import { logActivity } from "@/features/shared/server/activityLog.service";
import { closeCycleIfDue } from "@/features/shared/server/cycleClose.service";
import { lockCycle } from "@/features/shared/server/cycleSlots.service";
import { notifyHeldClassCancelled } from "@/features/shared/server/notificationTriggers.service";
import {
    holdSessionForNewDate,
    isNobodyShowsHold,
} from "@/features/shared/server/parentNoShow/hold";
import { holdPickBy } from "@/features/shared/server/parentNoShow/pickBy";
import { getRescheduleDeadline } from "@/features/shared/server/rescheduleRequest/base";
import {
    loadRescheduleFreeTimes,
    type FreeTimeSession,
} from "@/features/shared/server/rescheduleRequest/freeTime";
import type { FollowUpSession } from "@/features/shared/server/sessionFollowUp/base";
import { hasCancelNotice } from "@/features/shared/utils/sessionOutcome";
import {
    addDays,
    compareDates,
    parseDateKey,
    platformWallClockToUtc,
    todayInPlatformTz,
} from "@/lib/platformTime";
import { prisma } from "@/lib/prisma";
import { ClassSessionStatus, CycleStatus, EnrollmentStatus, Prisma } from "@prisma/client";
import "server-only";

/**
 * Patch 6C — "nobody shows" (nobody joined an Individual class).
 *
 * Instead of a make-up, the class is HELD: the parent is asked to pick a new
 * date, any time up to the cycle's day 45, before the enrollment's next class
 * starts (`holdPickBy`). It reuses Patch 6B's pick-a-date step and hold.
 *
 *   parent picks in time           the class moves and is held on the new date
 *   no pick before the next class  cancelled: the parent is charged, the
 *   no free time fits, no time     teacher isn't paid (it never counts, and
 *   left, or already offered once  isn't teacher fault, so no Wallet credit)
 *
 * No strike for either side. Group classes keep the make-up rule (one shared
 * time, a single student's seat can't be moved).
 *
 * A held nobody-shows class is `PENDING_RESCHEDULE` with `cancelledByRole =
 * SYSTEM` (kept from the nobody-joined outcome); that pair is the marker.
 */

export type NobodyShowsResult = "HELD" | "CANCELLED" | "NOT_APPLICABLE";

/** Individual, cycle-model "nobody joined" session — the only kind this patch changes. */
export function isIndividualNobodyShows(session: FollowUpSession): boolean {
  return (
    session.status === ClassSessionStatus.CANCELLED &&
    session.cancelledByRole === "SYSTEM" &&
    session.cycleId !== null &&
    session.startsAt !== null &&
    !isGroupType(session.enrollment.course.type)
  );
}

/** Safety bound on the day-by-day search (day 45 plus an extended deadline fits well inside). */
const MAX_SEARCH_DAYS = 120;

/**
 * True when the teacher has at least one free time the parent could still
 * pick (at least the cancel notice away, on or before the last allowed day).
 * Runs before the follow-up transaction so the day-by-day queries never sit
 * inside it. A teacher with no weekly windows blocks nothing.
 */
export async function hasFreeTimeToMove(
  session: FreeTimeSession & { cycleId: string | null },
  now: Date,
): Promise<boolean> {
  const limit = await getRescheduleDeadline(session);

  if (!limit) return false;

  let day = todayInPlatformTz(now);

  for (let i = 0; i < MAX_SEARCH_DAYS && compareDates(day, limit.deadline) <= 0; i += 1) {
    const free = await loadRescheduleFreeTimes(session, day, { now });

    if (!free.hasWindows) return true;

    if (free.times.some((time) => hasCancelNotice(platformWallClockToUtc(day, time), now))) {
      return true;
    }

    day = addDays(day, 1);
  }

  return false;
}

/**
 * Runs inside the follow-up transaction, under the cycle lock, after the
 * follow-up claim. `freeTimeExists` comes from `hasFreeTimeToMove`, computed
 * beforehand.
 */
export async function applyNobodyShows(
  tx: Prisma.TransactionClient,
  session: FollowUpSession,
  now: Date,
  freeTimeExists: boolean,
): Promise<NobodyShowsResult> {
  if (!isIndividualNobodyShows(session) || !session.cycle || !session.startsAt) {
    return "NOT_APPLICABLE";
  }

  // Offered once only: a class that already got its new date and still had
  // nobody on it is simply cancelled.
  if (session.newDatePickedAt || !freeTimeExists) return "CANCELLED";

  const cycle = await tx.enrollmentCycle.findUnique({
    where: { id: session.cycle.id },
    select: { status: true, enrollment: { select: { status: true } } },
  });
  const limit = await getRescheduleDeadline(session);
  const next = await tx.classSession.findFirst({
    where: {
      enrollmentId: session.enrollmentId,
      id: { not: session.id },
      status: ClassSessionStatus.SCHEDULED,
      startsAt: { gt: session.startsAt },
    },
    orderBy: { startsAt: "asc" },
    select: { startsAt: true },
  });

  const canHold =
    cycle?.status === CycleStatus.OPEN &&
    cycle.enrollment.status === EnrollmentStatus.ACTIVE &&
    limit !== null &&
    compareDates(todayInPlatformTz(now), limit.deadline) <= 0 &&
    // The next class has to be still ahead, or there is nothing to be asked "before".
    (next === null || next.startsAt === null || next.startsAt.getTime() > now.getTime());

  if (canHold && (await holdSessionForNewDate(tx, session.id, session.status))) return "HELD";

  return "CANCELLED";
}

/** True when the parent's time to pick has run out (next class started, or day 45 passed). */
async function holdIsDue(
  session: { id: string; cycleId: string | null; enrollmentId: string; startsAt: Date | null },
  now: Date,
): Promise<boolean> {
  const { nextClassAt, lastDay } = await holdPickBy(session);

  if (nextClassAt && nextClassAt.getTime() <= now.getTime()) return true;

  const last = parseDateKey(lastDay);

  if (last) return compareDates(todayInPlatformTz(now), last) > 0;

  return false;
}

/**
 * Cancels one held nobody-shows class whose time ran out. Safe to repeat (a
 * conditional update); returns true only for the call that cancelled it.
 */
export async function lapseHeldClass(sessionId: string, now: Date = new Date()): Promise<boolean> {
  const session = await prisma.classSession.findUnique({
    where: { id: sessionId },
    select: {
      id: true,
      status: true,
      cancelledByRole: true,
      cycleId: true,
      enrollmentId: true,
      startsAt: true,
    },
  });

  if (!session || !session.cycleId || !isNobodyShowsHold(session)) return false;

  if (!(await holdIsDue(session, now))) return false;

  const cycleId = session.cycleId;

  const changed = await prisma.$transaction(
    async (tx) => {
      await lockCycle(tx, cycleId);

      const result = await tx.classSession.updateMany({
        where: {
          id: session.id,
          status: ClassSessionStatus.PENDING_RESCHEDULE,
          cancelledByRole: "SYSTEM",
        },
        data: {
          status: ClassSessionStatus.CANCELLED,
          cancelledAt: now,
          resolvedAt: now,
          followUpAppliedAt: now,
          cancelReason: "Nobody joined, and no new date was picked in time.",
        },
      });

      return result.count > 0;
    },
    { timeout: 15_000 },
  );

  if (!changed) return false;

  await logActivity({
    action: "CLASS_SESSION_OUTCOME",
    actorRole: "SYSTEM",
    description:
      "Held class cancelled: no new date was picked in time. The parent is charged and the teacher is not paid for it.",
    metadata: { sessionId: session.id, enrollmentId: session.enrollmentId, cycleId },
  });

  await notifyHeldClassCancelled(session.id);

  // The cycle may have been waiting only on this class.
  await closeCycleIfDue(cycleId, now);

  return true;
}

/**
 * Sweep / read-time step: cancels every held nobody-shows class whose time ran
 * out. `enrollmentIds` limits it to what a read is about to list.
 */
export async function lapseDueHeldClasses(
  now: Date = new Date(),
  scope: { enrollmentIds?: string[] } = {},
): Promise<number> {
  if (scope.enrollmentIds && scope.enrollmentIds.length === 0) return 0;

  const held = await prisma.classSession.findMany({
    where: {
      status: ClassSessionStatus.PENDING_RESCHEDULE,
      cancelledByRole: "SYSTEM",
      cycleId: { not: null },
      ...(scope.enrollmentIds ? { enrollmentId: { in: scope.enrollmentIds } } : {}),
    },
    select: { id: true },
    take: 200,
  });

  let lapsed = 0;

  for (const { id } of held) {
    try {
      if (await lapseHeldClass(id, now)) lapsed += 1;
    } catch (err) {
      console.error(`Held-class lapse failed for session ${id}:`, err);
    }
  }

  return lapsed;
}
