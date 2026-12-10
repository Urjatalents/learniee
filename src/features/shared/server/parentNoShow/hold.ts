import { isGroupType } from "@/features/courses/utils/groupClass";
import { getRescheduleDeadline } from "@/features/shared/server/rescheduleRequest/base";
import type { FollowUpSession } from "@/features/shared/server/sessionFollowUp/base";
import { compareDates, todayInPlatformTz } from "@/lib/platformTime";
import {
    ClassSessionStatus,
    CycleStatus,
    EnrollmentStatus,
    OutcomeConfirmation,
    Prisma,
} from "@prisma/client";
import "server-only";

/**
 * Patch 6B — "held for a new date": the class stays PENDING_RESCHEDULE until
 * the parent picks one (`pickNewDate.ts`). Later patches can reuse this: hold
 * with `holdSessionForNewDate`, release with `countHeldSessions`.
 *
 * Parent no-show, once per cycle (Individual classes only — a group class has
 * one shared time, so a single student's seat can't be moved):
 *   first time  warning + parent strike, class held until day 45
 *   after that  the class counts as done and the teacher is paid
 * A waived strike no longer counts, so it gives the allowance back.
 */

export type ParentNoShowResult =
  /** First time: strike recorded, class waiting for a new date. */
  | "HELD"
  /** First time, but no time left to move it: strike recorded, class counts. */
  | "STRIKE_COUNTED"
  /** Already used this cycle's chance: class counts. */
  | "REPEAT_COUNTED"
  /** Group class: unchanged behaviour. */
  | "NOT_APPLICABLE";

export async function holdSessionForNewDate(
  tx: Prisma.TransactionClient,
  sessionId: string,
  fromStatus: ClassSessionStatus,
): Promise<boolean> {
  const result = await tx.classSession.updateMany({
    where: { id: sessionId, status: fromStatus },
    data: {
      status: ClassSessionStatus.PENDING_RESCHEDULE,
      confirmation: null,
      settledAt: null,
      reportedAt: null,
      reportNote: null,
      countersAppliedAt: null,
    },
  });

  return result.count > 0;
}

/**
 * Ends every hold in a cycle: the classes count as done. `settle` = true when
 * nothing is left for the parent to confirm; otherwise the normal 48-hour
 * window starts now. Returns the sessions released.
 */
export async function countHeldSessions(
  tx: Prisma.TransactionClient,
  cycleId: string,
  now: Date,
  settle = false,
): Promise<string[]> {
  const held = await tx.classSession.findMany({
    where: { cycleId, status: ClassSessionStatus.PENDING_RESCHEDULE },
    select: { id: true },
  });
  const ids = held.map((s) => s.id);

  if (ids.length === 0) return ids;

  await tx.classSession.updateMany({
    where: { id: { in: ids }, status: ClassSessionStatus.PENDING_RESCHEDULE },
    data: {
      status: ClassSessionStatus.STUDENT_NO_SHOW,
      resolvedAt: now,
      followUpAppliedAt: now,
      ...(settle ? { confirmation: OutcomeConfirmation.ADMIN_DECIDED, settledAt: now } : {}),
    },
  });

  return ids;
}

/** Runs inside the follow-up transaction, under the cycle lock. */
export async function applyParentNoShow(
  tx: Prisma.TransactionClient,
  session: FollowUpSession,
  now: Date,
): Promise<ParentNoShowResult> {
  if (!session.cycle || !session.startsAt || isGroupType(session.enrollment.course.type)) {
    return "NOT_APPLICABLE";
  }

  const cycleId = session.cycle.id;

  const used = await tx.parentStrike.count({
    where: {
      cycleId,
      waivedAt: null,
      NOT: { classSessionId: session.id, missedStartsAt: session.startsAt },
    },
  });

  if (used > 0) return "REPEAT_COUNTED";

  await tx.parentStrike.createMany({
    data: [
      {
        parentId: session.parentId,
        classSessionId: session.id,
        enrollmentId: session.enrollmentId,
        cycleId,
        missedStartsAt: session.startsAt,
      },
    ],
    skipDuplicates: true,
  });

  const cycle = await tx.enrollmentCycle.findUnique({
    where: { id: cycleId },
    select: { status: true, enrollment: { select: { status: true } } },
  });
  const limit = await getRescheduleDeadline(session);

  const canHold =
    cycle?.status === CycleStatus.OPEN &&
    cycle.enrollment.status === EnrollmentStatus.ACTIVE &&
    limit !== null &&
    compareDates(todayInPlatformTz(now), limit.deadline) <= 0;

  if (canHold && (await holdSessionForNewDate(tx, session.id, session.status))) return "HELD";

  return "STRIKE_COUNTED";
}
