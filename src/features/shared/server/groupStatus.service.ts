import "server-only";

import { GroupContinuationDecision } from "@prisma/client";

import type { GroupHeadline, GroupRunState, TeacherGroupStatus } from "@/features/courses/utils/groupStatus";
import {
  groupLastRegistrationKey,
  groupRegistrationState,
  isGroupJoinMode,
  isGroupMode,
} from "@/features/courses/utils/groupClass";
import { countGroupSeats, countHeldWaitlistOffers } from "@/features/parent/server/enrollment/group";
import { isGroupClosing, isGroupContinued } from "@/features/shared/server/groupContinue.service";
import {
  getGroupWaitlistCounts,
  getWaitlistWindowForCourse,
} from "@/features/shared/server/groupWaitlist.service";
import { toDateKey, todayInPlatformTz } from "@/lib/platformTime";
import { prisma } from "@/lib/prisma";

/**
 * Where a group class stands, for the Teacher's group page: is registration
 * running, how full is it, is the waitlist open, is the group running yet and
 * has the Teacher answered "continue?". Read-only; every number is worked out
 * from the same rules the Parent's booking uses, so the two never disagree.
 */

const day = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : null);

export async function getTeacherGroupStatus(courseId: string): Promise<TeacherGroupStatus | null> {
  const course = await prisma.course.findUnique({
    where: { id: courseId },
    select: {
      id: true,
      status: true,
      groupDays: true,
      groupMode: true,
      groupJoinMode: true,
      groupKind: true,
      groupStartDate: true,
      groupEndDate: true,
      groupRegStartDate: true,
      groupRegEndDate: true,
      groupMaxStudents: true,
      groupWaitlistLimit: true,
    },
  });

  if (!course) return null;

  const todayKey = toDateKey(todayInPlatformTz());
  const recurring = course.groupKind === "RECURRING";

  const [closing, continued, taken, held, counts, window, pending, seatsForRun] = await Promise.all([
    isGroupClosing(courseId),
    isGroupContinued(courseId),
    countGroupSeats(courseId),
    countHeldWaitlistOffers(courseId),
    getGroupWaitlistCounts([courseId]),
    getWaitlistWindowForCourse(courseId),
    recurring
      ? prisma.groupContinuation.findFirst({
          where: { courseId, decision: GroupContinuationDecision.PENDING },
          select: { id: true },
        })
      : Promise.resolve(null),
    prisma.enrollment.count({ where: { courseId, status: "ACTIVE" } }),
  ]);

  const regStart = day(course.groupRegStartDate);
  const lastRegistration = groupLastRegistrationKey({
    days: course.groupDays,
    mode: isGroupMode(course.groupMode) ? course.groupMode : null,
    joinMode: isGroupJoinMode(course.groupJoinMode) ? course.groupJoinMode : null,
    startDate: day(course.groupStartDate),
    endDate: day(course.groupEndDate),
    regEndDate: day(course.groupRegEndDate),
  });
  const registration = groupRegistrationState(regStart, lastRegistration);

  const max = course.groupMaxStudents ?? null;
  const full = max !== null && taken + held >= max;

  const startDate = day(course.groupStartDate);
  const endDate = day(course.groupEndDate);
  let runState: GroupRunState;

  if (endDate && todayKey > endDate) runState = "ENDED";
  else if (startDate ? todayKey >= startDate : seatsForRun > 0) runState = "RUNNING";
  else runState = "NOT_STARTED";

  let headline: GroupHeadline;

  if (course.status !== "APPROVED") headline = "NOT_APPROVED";
  else if (closing) headline = "CLOSING";
  else if (registration === "NOT_OPEN") headline = "REGISTRATION_NOT_OPEN";
  else if (registration === "CLOSED" && !continued) headline = "REGISTRATION_CLOSED";
  else headline = "REGISTRATION_ONGOING";

  return {
    headline,
    registration: { state: registration, opensOn: regStart, closesOn: lastRegistration },
    seats: { taken, held, max, full },
    waitlist: {
      limit: course.groupWaitlistLimit ?? null,
      queued: counts.get(courseId)?.count ?? 0,
      open: window.open,
      reopened: window.reopened,
    },
    run: { state: runState, startDate, endDate, recurring },
    continuation: !recurring ? null : closing ? "CLOSING" : pending ? "PENDING" : continued ? "CONTINUING" : null,
  };
}
