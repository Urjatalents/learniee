import "server-only";

import {
  getRescheduleDeadline,
} from "@/features/shared/server/rescheduleRequest/base";
import { loadRescheduleFreeTimes } from "@/features/shared/server/rescheduleRequest/freeTime";
import { hasCancelNotice } from "@/features/shared/utils/sessionOutcome";
import {
  addDays,
  calendarDateToDate,
  compareDates,
  dateToCalendarDate,
  platformWallClockToUtc,
  toDateKey,
  todayInPlatformTz,
  type CalendarDate,
} from "@/lib/platformTime";
import { prisma } from "@/lib/prisma";
import { ClassSessionStatus, LeaveRequestStatus } from "@prisma/client";

import type { MovedClassesData } from "@/features/parent/types/movedClasses";

/**
 * The leave-held classes of one enrollment plus, for every date up to the
 * last allowed day, the times the teacher is free. Scoped by `parentId`.
 */
export async function getMovedClasses(
  enrollmentId: string,
  parentId: string,
  now: Date = new Date(),
): Promise<MovedClassesData> {
  const held = await prisma.classSession.findMany({
    where: {
      enrollmentId,
      parentId,
      status: ClassSessionStatus.PENDING_RESCHEDULE,
      heldForLeaveAt: { not: null },
    },
    include: { enrollment: { select: { courseId: true, course: { select: { type: true } } } } },
    orderBy: { startsAt: "asc" },
  });

  const today = todayInPlatformTz(now);
  const empty: MovedClassesData = {
    classes: [],
    firstDate: toDateKey(today),
    lastDate: toDateKey(today),
    hasWindows: true,
    days: {},
    takenDates: [],
  };

  if (held.length === 0) return empty;

  const classes: MovedClassesData["classes"] = [];
  let last: CalendarDate = today;

  for (const session of held) {
    const limit = await getRescheduleDeadline(session);
    if (!limit || compareDates(limit.deadline, today) < 0) continue;
    if (compareDates(limit.deadline, last) > 0) last = limit.deadline;

    classes.push({
      sessionId: session.id,
      originalStartsAt: session.startsAt?.toISOString() ?? null,
      lastDate: toDateKey(limit.deadline),
    });
  }

  if (classes.length === 0) return empty;

  const dates: CalendarDate[] = [];
  for (let d = today; compareDates(d, last) <= 0; d = addDays(d, 1)) dates.push(d);

  // One class per enrollment per date, and none while the student is away.
  const [existing, parentLeaves] = await Promise.all([
    prisma.classSession.findMany({
      where: {
        enrollmentId,
        scheduledDate: { gte: calendarDateToDate(today), lte: calendarDateToDate(last) },
      },
      select: { scheduledDate: true },
    }),
    prisma.parentLeave.findMany({
      where: {
        studentId: held[0].studentId,
        status: LeaveRequestStatus.APPROVED,
        endDate: { gte: calendarDateToDate(today) },
      },
      select: { startDate: true, endDate: true },
    }),
  ]);

  const taken = new Set(existing.map((s) => toDateKey(dateToCalendarDate(s.scheduledDate))));
  for (const date of dates) {
    const away = parentLeaves.some(
      (l) =>
        compareDates(date, dateToCalendarDate(l.startDate)) >= 0 &&
        compareDates(date, dateToCalendarDate(l.endDate)) <= 0,
    );
    if (away) taken.add(toDateKey(date));
  }

  const days: Record<string, string[]> = {};
  let hasWindows = true;
  const open = dates.filter((d) => !taken.has(toDateKey(d)));

  // Small batches, so one request doesn't take the whole connection pool.
  for (let i = 0; i < open.length; i += 4) {
    await Promise.all(
      open.slice(i, i + 4).map(async (date) => {
        const free = await loadRescheduleFreeTimes(held[0], date, { now });
        if (!free.hasWindows) hasWindows = false;
        days[toDateKey(date)] = free.times.filter((time) =>
          hasCancelNotice(platformWallClockToUtc(date, time), now),
        );
      }),
    );
  }

  return {
    classes,
    firstDate: toDateKey(today),
    lastDate: toDateKey(last),
    hasWindows,
    days,
    takenDates: [...taken],
  };
}
