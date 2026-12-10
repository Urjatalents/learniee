import { isGroupType } from "@/features/courses/utils/groupClass";
import {
    isGroupSession,
    listScheduledGroupMembers,
} from "@/features/shared/server/groupClass.service";
import { loadTeacherFreeTime } from "@/features/shared/server/teacherFreeTime.service";
import { fitsAvailability } from "@/features/shared/utils/availability";
import { freeStartTimes } from "@/features/shared/utils/freeTime";
import { hasCancelNotice } from "@/features/shared/utils/sessionOutcome";
import { DEFAULT_SESSION_LENGTH_MINUTES } from "@/lib/platformConfig";
import {
    compareDates,
    parseDateKey,
    platformWallClockToUtc,
    toDateKey,
    weekdayOf,
    type CalendarDate,
} from "@/lib/platformTime";
import { prisma } from "@/lib/prisma";
import { ClassSessionStatus } from "@prisma/client";
import "server-only";
import {
    ActorRole,
    getRescheduleDeadline,
    limitMessage,
    RescheduleRequestError,
} from './base';

/**
 * Patch 5 — a moved class may only land in time the teacher is FREE
 * (weekly windows minus every held booking, live group, confirmed demo,
 * other scheduled class, approved leave and time already past), worked out
 * live by `teacherFreeTime.service`. The class being moved never blocks
 * its own new time: its enrollment's weekly slot (or, for a group class, the
 * group's own slot) and its own sessions are left out of the check.
 *
 * Checked when a request is proposed and again when it is approved. A teacher
 * who has not set any weekly windows yet is not blocked (nothing to compare
 * against) — the older clash checks still apply to them.
 */

export interface FreeTimeSession {
  id: string;
  teacherId: string;
  enrollmentId: string;
  lengthMinutes: number | null;
  enrollment: { courseId: string; course: { type: string | null } };
}

interface FreeTimeOptions {
  /** Every session that moves together (a group class); defaults to just this one. */
  memberIds?: string[];
  /** Length to fit; defaults to the session's own. */
  lengthMinutes?: number;
  now?: Date;
}

export async function loadRescheduleFreeTimes(
  session: FreeTimeSession,
  date: CalendarDate,
  options: FreeTimeOptions = {},
) {
  const group = isGroupType(session.enrollment.course.type);
  const lengthMinutes =
    options.lengthMinutes ?? session.lengthMinutes ?? DEFAULT_SESSION_LENGTH_MINUTES;

  const { hasWindows, slots } = await loadTeacherFreeTime(session.teacherId, {
    date,
    // A group's students share the group's own block, so that block is the one to ignore.
    excludeEnrollmentId: group ? undefined : session.enrollmentId,
    excludeGroupCourseId: group ? session.enrollment.courseId : undefined,
    excludeSessionIds: options.memberIds ?? [session.id],
    now: options.now,
  });

  return {
    hasWindows,
    lengthMinutes,
    slots,
    times: freeStartTimes(slots, weekdayOf(date), lengthMinutes),
  };
}

/** Throws a 409 `RescheduleRequestError` unless the teacher is free for the whole class at that time. */
export async function assertRescheduleTimeFree(
  session: FreeTimeSession,
  date: CalendarDate,
  time: string,
  options: FreeTimeOptions = {},
) {
  const free = await loadRescheduleFreeTimes(session, date, options);

  if (!free.hasWindows) return;

  if (!fitsAvailability(free.slots, weekdayOf(date), time, free.lengthMinutes)) {
    throw new RescheduleRequestError(
      "The teacher isn't free at that time. Please pick one of the free times offered.",
      409,
    );
  }
}

/**
 * The start times a class can be moved to on one date — what the Parent and
 * Teacher screens offer. Ownership and "still scheduled" are checked here too.
 */
export async function loadRescheduleOptions(input: {
  sessionId: string;
  actorRole: ActorRole;
  actorId: string;
  /** "YYYY-MM-DD" (platform timezone). */
  date: string;
}) {
  const date = parseDateKey(input.date.trim().slice(0, 10));

  if (!date) {
    throw new RescheduleRequestError("Invalid date.");
  }

  const session = await prisma.classSession.findFirst({
    where:
      input.actorRole === "TEACHER"
        ? { id: input.sessionId, teacherId: input.actorId }
        : { id: input.sessionId, parentId: input.actorId },
    include: { enrollment: { select: { courseId: true, course: { select: { type: true } } } } },
  });

  if (!session) {
    throw new RescheduleRequestError("Class session not found, or doesn't belong to you.", 404);
  }

  // Patch 6B: the parent of a held class picks from the same free times.
  const held =
    input.actorRole === "PARENT" && session.status === ClassSessionStatus.PENDING_RESCHEDULE;

  if (session.status !== ClassSessionStatus.SCHEDULED && !held) {
    throw new RescheduleRequestError("This class is no longer scheduled.", 409);
  }

  let options: FreeTimeOptions = {};

  if (isGroupSession(session)) {
    if (input.actorRole === "PARENT") {
      throw new RescheduleRequestError(
        "This is a group class, so only the teacher can move it.",
        409,
      );
    }

    const members = await listScheduledGroupMembers(session);

    options = {
      memberIds: members.map((m) => m.id),
      lengthMinutes: Math.max(...members.map((m) => m.lengthMinutes ?? 0), 0) || undefined,
    };
  }

  // Patch 6A: the last allowed day (day 45), so the screens can show it and
  // block later dates with a clear message instead of offering free times.
  const limit = await getRescheduleDeadline(session);
  const lastDate = limit ? toDateKey(limit.deadline) : null;

  if (limit && compareDates(date, limit.deadline) > 0) {
    return {
      hasWindows: true,
      lengthMinutes: session.lengthMinutes ?? DEFAULT_SESSION_LENGTH_MINUTES,
      times: [] as string[],
      lastDate,
      beyondLimit: true,
      limitMessage: limitMessage(limit),
    };
  }

  const free = await loadRescheduleFreeTimes(session, date, options);

  return {
    /** False = the teacher has no weekly windows yet, so any time is accepted by this check. */
    hasWindows: free.hasWindows,
    lengthMinutes: free.lengthMinutes,
    times: held
      ? free.times.filter((time) =>
          hasCancelNotice(platformWallClockToUtc(date, time), new Date()),
        )
      : free.times,
    lastDate,
    beyondLimit: false,
    limitMessage: null as string | null,
  };
}
