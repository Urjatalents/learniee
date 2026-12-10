import { logActivity } from "@/features/shared/server/activityLog.service";
import { lockCycle } from "@/features/shared/server/cycleSlots.service";
import { notifyNewDatePicked } from "@/features/shared/server/notificationTriggers.service";
import { lapseHeldClass } from "@/features/shared/server/parentNoShow/nobodyShows";
import {
    assertNotOnTeacherLeave,
    assertValidTime,
    getRescheduleDeadline,
    limitMessage,
    RescheduleRequestError,
} from "@/features/shared/server/rescheduleRequest/base";
import { assertRescheduleTimeFree } from "@/features/shared/server/rescheduleRequest/freeTime";
import { hasCancelNotice } from "@/features/shared/utils/sessionOutcome";
import { SESSION_POLICY } from "@/lib/platformConfig";
import {
    calendarDateToDate,
    compareDates,
    parseDateKey,
    platformWallClockToUtc,
} from "@/lib/platformTime";
import { prisma } from "@/lib/prisma";
import { ClassSessionStatus, CycleStatus, Prisma } from "@prisma/client";
import "server-only";

/**
 * Patch 6B/6C — the parent picks the new date of a held class (a missed class,
 * or an Individual class nobody joined). No teacher
 * approval: only time the teacher is free is accepted, at least
 * `cancelNoticeHours` ahead and on or before the cycle's last day. The same
 * session row moves and goes back to SCHEDULED with a clean slate.
 */
export async function pickNewDate(input: {
  sessionId: string;
  parentId: string;
  /** "YYYY-MM-DD" and "HH:mm", platform timezone. */
  date: string;
  time: string;
  now?: Date;
}): Promise<void> {
  const now = input.now ?? new Date();

  const session = await prisma.classSession.findFirst({
    where: { id: input.sessionId, parentId: input.parentId },
    include: { enrollment: { select: { courseId: true, course: { select: { type: true } } } } },
  });

  if (!session) {
    throw new RescheduleRequestError("Class session not found, or doesn't belong to you.", 404);
  }

  if (
    session.status !== ClassSessionStatus.PENDING_RESCHEDULE ||
    !session.cycleId ||
    !session.lengthMinutes
  ) {
    throw new RescheduleRequestError("This class isn't waiting for a new date.", 409);
  }

  // Patch 6C: a held "nobody joined" class has to be moved before the next
  // class starts; if that time is up it is cancelled here rather than moved.
  if (session.cancelledByRole === "SYSTEM" && (await lapseHeldClass(session.id, now))) {
    throw new RescheduleRequestError(
      "The time to pick a new date has passed, so this class was cancelled.",
      409,
    );
  }

  const date = parseDateKey(input.date.trim().slice(0, 10));
  const time = assertValidTime(input.time);

  if (!date || !time) {
    throw new RescheduleRequestError("Pick a new date and time.");
  }

  const startsAt = platformWallClockToUtc(date, time);
  const endsAt = new Date(startsAt.getTime() + session.lengthMinutes * 60_000);

  if (!hasCancelNotice(startsAt, now)) {
    throw new RescheduleRequestError(
      `Pick a time at least ${SESSION_POLICY.cancelNoticeHours} hours from now.`,
      409,
    );
  }

  const limit = await getRescheduleDeadline(session);

  if (limit && compareDates(date, limit.deadline) > 0) {
    throw new RescheduleRequestError(limitMessage(limit), 409);
  }

  const scheduledDate = calendarDateToDate(date);

  await assertNotOnTeacherLeave(session.teacherId, scheduledDate);
  await assertRescheduleTimeFree(session, date, time, { now });

  const cycleId = session.cycleId;

  try {
    await prisma.$transaction(
      async (tx) => {
        await lockCycle(tx, cycleId);

        const cycle = await tx.enrollmentCycle.findUnique({
          where: { id: cycleId },
          select: { status: true },
        });

        if (cycle?.status !== CycleStatus.OPEN) {
          throw new RescheduleRequestError("This cycle has closed.", 409);
        }

        const clash = await tx.classSession.findFirst({
          where: {
            id: { not: session.id },
            status: ClassSessionStatus.SCHEDULED,
            OR: [{ teacherId: session.teacherId }, { studentId: session.studentId }],
            startsAt: { lt: endsAt },
            endsAt: { gt: startsAt },
          },
          select: { id: true },
        });

        if (clash) {
          throw new RescheduleRequestError("That time is no longer free. Pick another.", 409);
        }

        const moved = await tx.classSession.updateMany({
          where: { id: session.id, status: ClassSessionStatus.PENDING_RESCHEDULE },
          data: {
            status: ClassSessionStatus.SCHEDULED,
            scheduledDate,
            scheduledTime: time,
            startsAt,
            endsAt,
            teacherStartedAt: null,
            teacherEndedAt: null,
            studentJoinedAt: null,
            resolvedAt: null,
            overlapSeconds: null,
            followUpAppliedAt: null,
            countersAppliedAt: null,
            confirmation: null,
            settledAt: null,
            teacherSummary: null,
            teacherSummaryAt: null,
            reminderSentAt: null,
            // Patch 6C: a held "nobody joined" class is a normal class again,
            // and is only ever offered a new date once.
            cancelledAt: null,
            cancelledByRole: null,
            cancelReason: null,
            newDatePickedAt: now,
            // A fresh Meet room for the new time.
            meetSpaceName: null,
            meetingUri: null,
            meetCohostEmail: null,
            meetCohostConfirmedAt: null,
            meetCohostCheckedAt: null,
            meetCohostAttempts: 0,
            meetCohostError: null,
            meetOrganizerEmail: null,
            meetOrganizerAssignedAt: null,
          },
        });

        if (moved.count === 0) {
          throw new RescheduleRequestError("This class isn't waiting for a new date.", 409);
        }
      },
      { timeout: 15_000 },
    );
  } catch (err) {
    // One class per enrollment per date.
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      throw new RescheduleRequestError(
        "There is already a class of this course on that date. Pick a different date.",
        409,
      );
    }

    throw err;
  }

  await logActivity({
    action: "SESSION_NEW_DATE_PICKED",
    actorRole: "PARENT",
    actorId: input.parentId,
    description: "Parent picked a new date for a missed class.",
    metadata: {
      sessionId: session.id,
      enrollmentId: session.enrollmentId,
      cycleId,
      newStartsAt: startsAt.toISOString(),
    },
  });

  await notifyNewDatePicked(session.id);
}
