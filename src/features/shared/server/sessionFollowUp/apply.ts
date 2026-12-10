import { logActivity } from "@/features/shared/server/activityLog.service";
import { isGroupType } from "@/features/courses/utils/groupClass";
import { lockCycle } from "@/features/shared/server/cycleSlots.service";
import { lockGroupClass } from "@/features/shared/server/groupClass.service";
import { recomputeEnrollmentCounters } from "@/features/shared/server/classSession.service";
import { applyParentNoShow, type ParentNoShowResult } from "@/features/shared/server/parentNoShow/hold";
import {
    applyNobodyShows,
    hasFreeTimeToMove,
    isIndividualNobodyShows,
    type NobodyShowsResult,
} from "@/features/shared/server/parentNoShow/nobodyShows";
import { holdPickBy } from "@/features/shared/server/parentNoShow/pickBy";
import { notifySessionFollowUp } from "@/features/shared/server/notificationTriggers.service";
import {
    planSessionFollowUp,
    type SessionFollowUpPlan,
    type SessionStatusValue
} from "@/features/shared/utils/sessionOutcome";
import { prisma } from "@/lib/prisma";
import {
    ClassSessionStatus,
    CycleStatus,
    OutcomeConfirmation,
    Prisma,
    TeacherStrikeReason,
} from "@prisma/client";
import "server-only";
import { AppliedFollowUp, FollowUpRetryLater, FollowUpSession, type RepeatStrikeHit } from './base';
import { createMakeup } from './makeup';
import { alertAdminTeacherNoShow } from './teacherNoShowAlert';
import { checkParentRepeatStrike, checkTeacherRepeatStrike } from './repeatStrike';

export async function applySessionFollowUp(sessionId: string, now: Date): Promise<void> {
  const session = await prisma.classSession.findUnique({
    where: { id: sessionId },
    include: {
      enrollment: {
        select: {
          isLegacy: true,
          scheduleDays: true,
          scheduleTime: true,
          sessionLengthMinutes: true,
          courseId: true,
          course: { select: { type: true } },
        },
      },
      cycle: { select: { id: true, startDate: true, status: true, extendedDeadline: true } },
    },
  });

  if (!session || !session.cycle || session.enrollment.isLegacy || session.followUpAppliedAt) {
    return;
  }

  const plan = planSessionFollowUp(
    session.status as SessionStatusValue,
    session.cancelledByRole,
  );

  if (!plan) return;

  // Patch 6B: a reported no-show waits for Admin's decision before any strike.
  if (
    session.status === ClassSessionStatus.STUDENT_NO_SHOW &&
    session.confirmation === OutcomeConfirmation.REPORTED &&
    session.settledAt === null
  ) {
    return;
  }

  // Patch 6C: "nobody joined" on an Individual class is held for a new date
  // when the teacher has free time left; looked up here, outside the transaction.
  const freeTimeExists = isIndividualNobodyShows(session)
    ? await hasFreeTimeToMove(session, now)
    : false;

  let applied: AppliedFollowUp | null;

  try {
    applied = await prisma.$transaction(
      (tx) => applyInTransaction(tx, session, plan, now, freeTimeExists),
      { timeout: 15_000 },
    );
  } catch (err) {
    if (err instanceof FollowUpRetryLater) {
      // Rolled back on purpose (e.g. another request took the slot at
      // the same moment). The claim was rolled back with it, so the
      // sweep retries the whole follow-up.
      return;
    }

    throw err;
  }

  // Someone else applied it first.
  if (!applied) return;

  const outcome = notificationOutcome(session, plan);
  const pickBy = applied.nobodyShows === "HELD" ? await holdPickBy(session) : null;

  await notifySessionFollowUp({
    sessionId: session.id,
    outcome,
    makeupStartsAt: applied.makeupStartsAt,
    makeupWanted: applied.makeupWanted,
    strikeRecorded: applied.strikeRecorded,
    repeatStrike: applied.repeatStrike,
    parentNoShow: applied.parentNoShow,
    nobodyShows: applied.nobodyShows,
    pickByAt: pickBy?.nextClassAt ?? null,
    pickByDay: pickBy?.lastDay ?? null,
  });

  if (applied.nobodyShows === "HELD") {
    await logActivity({
      action: "CLASS_SESSION_OUTCOME",
      actorRole: "SYSTEM",
      description:
        "Nobody joined: the class is held until the parent picks a new date (before the next class, within 45 days).",
      metadata: {
        sessionId: session.id,
        enrollmentId: session.enrollmentId,
        cycleId: session.cycle.id,
      },
    });
  }

  if (applied.parentNoShow === "HELD" || applied.parentNoShow === "STRIKE_COUNTED") {
    await logActivity({
      action: "PARENT_STRIKE_RECORDED",
      actorRole: "SYSTEM",
      description:
        applied.parentNoShow === "HELD"
          ? "Parent strike recorded for a missed class; it is held until the parent picks a new date."
          : "Parent strike recorded for a missed class; no time left to move it, so it counts.",
      metadata: {
        sessionId: session.id,
        enrollmentId: session.enrollmentId,
        parentId: session.parentId,
        cycleId: session.cycle.id,
      },
    });
  }

  // A held class no longer counts, so take it back out of the progress.
  if (applied.parentNoShow === "HELD") {
    await recomputeEnrollmentCounters(session.enrollmentId);
  }

  if (applied.makeupSessionId) {
    await logActivity({
      action: "SESSION_MAKEUP_CREATED",
      actorRole: "SYSTEM",
      description: `Make-up class scheduled for a ${outcome.toLowerCase().replace(/_/g, " ")} session.`,
      metadata: {
        sessionId: session.id,
        makeupSessionId: applied.makeupSessionId,
        enrollmentId: session.enrollmentId,
        cycleId: session.cycle.id,
        makeupStartsAt: applied.makeupStartsAt?.toISOString() ?? null,
      },
    });
  } else if (applied.makeupWanted) {
    await logActivity({
      action: "CLASS_SESSION_OUTCOME",
      actorRole: "SYSTEM",
      description:
        session.status === ClassSessionStatus.EXCUSED
          ? "Excused class: no make-up slot fits after the leave; it is dropped (not counted, not forfeited)."
          : "No make-up slot fits inside the cycle's 45-day window; the class stays uncounted.",
      metadata: { sessionId: session.id, enrollmentId: session.enrollmentId },
    });
  }

  if (applied.repeatStrike) {
    await logActivity({
      action:
        applied.repeatStrike.kind === "TEACHER"
          ? "TEACHER_STRIKE_RECORDED"
          : "PARENT_STRIKE_RECORDED",
      actorRole: "SYSTEM",
      description: `Repeat strikes: ${applied.repeatStrike.count} ${applied.repeatStrike.kind.toLowerCase()} strikes in one cycle. Admin alerted.`,
      metadata: {
        repeatStrike: true,
        sessionId: session.id,
        enrollmentId: session.enrollmentId,
        cycleId: session.cycle.id,
        teacherId: session.teacherId,
        parentId: session.parentId,
        count: applied.repeatStrike.count,
      },
    });
  }

  // Patch 13: Admin hears about a single teacher no-show right away.
  if (plan.alertAdmin && applied.strikeRecorded) {
    await alertAdminTeacherNoShow(session.id);
  }

  if (applied.strikeRecorded) {
    await logActivity({
      action: "TEACHER_STRIKE_RECORDED",
      actorRole: "SYSTEM",
      description: `Teacher strike recorded (${plan.strike?.toLowerCase().replace(/_/g, " ")}).`,
      metadata: {
        sessionId: session.id,
        teacherId: session.teacherId,
        reason: plan.strike,
      },
    });
  }
}
function notificationOutcome(session: FollowUpSession, plan: SessionFollowUpPlan) {
  if (session.status === ClassSessionStatus.STUDENT_NO_SHOW) return "STUDENT_NO_SHOW" as const;
  if (session.status === ClassSessionStatus.TEACHER_NO_SHOW) return "TEACHER_NO_SHOW" as const;
  if (session.status === ClassSessionStatus.EXCUSED) return "EXCUSED" as const;
  if (plan.strike === "TEACHER_CANCELLED") return "TEACHER_CANCELLED" as const;

  return "NOBODY_JOINED" as const;
}
/**
 * Group class: true when another student's session of this same class
 * already carries the strike. Takes the group lock first so two students'
 * follow-ups (each in its own transaction) can't both decide they are first.
 * Always false for an Individual class.
 */
async function groupClassAlreadyStruck(
  tx: Prisma.TransactionClient,
  session: FollowUpSession,
): Promise<boolean> {
  if (!isGroupType(session.enrollment.course.type) || !session.startsAt) return false;

  await lockGroupClass(tx, session.enrollment.courseId, session.startsAt);

  const existing = await tx.teacherStrike.findFirst({
    where: {
      teacherId: session.teacherId,
      classSessionId: { not: session.id },
      classSession: {
        startsAt: session.startsAt,
        enrollment: { courseId: session.enrollment.courseId },
      },
    },
    select: { id: true },
  });

  return existing !== null;
}
async function applyInTransaction(
  tx: Prisma.TransactionClient,
  session: FollowUpSession,
  plan: SessionFollowUpPlan,
  now: Date,
  freeTimeExists: boolean,
): Promise<AppliedFollowUp | null> {
  const cycle = session.cycle!;

  // Serialise with anything else that adds a session to this cycle
  // or closes it.
  await lockCycle(tx, cycle.id);

  // The claim: only the request that flips this from null does the work.
  const claim = await tx.classSession.updateMany({
    where: { id: session.id, followUpAppliedAt: null, status: session.status },
    data: { followUpAppliedAt: now },
  });

  if (claim.count === 0) return null;

  let makeupStartsAt: Date | null = null;
  let makeupSessionId: string | null = null;
  let makeupWanted = false;

  // Patch 6C: an Individual "nobody joined" class is held for a new date (or
  // cancelled) instead of getting a make-up.
  const nobodyShows: NobodyShowsResult = await applyNobodyShows(tx, session, now, freeTimeExists);

  if (plan.makeup && nobodyShows === "NOT_APPLICABLE") {
    makeupWanted = true;

    const freshCycle = await tx.enrollmentCycle.findUniqueOrThrow({
      where: { id: cycle.id },
      select: { status: true, startDate: true, extendedDeadline: true },
    });

    const alreadyHasMakeup = await tx.classSession.findUnique({
      where: { makeupForSessionId: session.id },
      select: { id: true, startsAt: true },
    });

    if (alreadyHasMakeup) {
      makeupSessionId = alreadyHasMakeup.id;
      makeupStartsAt = alreadyHasMakeup.startsAt;
    } else if (freshCycle.status === CycleStatus.OPEN) {
      const created = await createMakeup(
        tx,
        session,
        freshCycle.startDate,
        now,
        // Phase 2.2: only an excused class's make-up may go past day 45.
        session.status === ClassSessionStatus.EXCUSED ? freshCycle.extendedDeadline : null,
      );

      if (created) {
        makeupSessionId = created.id;
        makeupStartsAt = created.startsAt;
      }
    }
  }

  let strikeRecorded = false;

  // Group class: the class was lost once, so the teacher gets ONE strike for
  // it — not one per student.
  const strikeAlreadyHeld = plan.strike ? await groupClassAlreadyStruck(tx, session) : false;

  if (plan.strike && !strikeAlreadyHeld) {
    const result = await tx.teacherStrike.createMany({
      data: [
        {
          teacherId: session.teacherId,
          classSessionId: session.id,
          enrollmentId: session.enrollmentId,
          reason:
            plan.strike === "TEACHER_NO_SHOW"
              ? TeacherStrikeReason.TEACHER_NO_SHOW
              : TeacherStrikeReason.TEACHER_CANCELLED,
        },
      ],
      skipDuplicates: true,
    });

    strikeRecorded = result.count > 0;
  }

  const parentNoShow: ParentNoShowResult | null =
    session.status === ClassSessionStatus.STUDENT_NO_SHOW
      ? await applyParentNoShow(tx, session, now)
      : null;

  // Patch 12: repeat-strike rule (teacher strike just written, or a parent miss).
  let repeatStrike: RepeatStrikeHit | null = null;

  if (strikeRecorded) {
    repeatStrike = await checkTeacherRepeatStrike(tx, session.teacherId, cycle.id);
  } else if (parentNoShow && parentNoShow !== "NOT_APPLICABLE") {
    repeatStrike = await checkParentRepeatStrike(tx, cycle.id);
  }

  return {
    repeatStrike,
    parentNoShow,
    nobodyShows,
    plan,
    makeupStartsAt,
    makeupWanted: makeupWanted && makeupSessionId === null,
    strikeRecorded,
    makeupSessionId,
  };
}
