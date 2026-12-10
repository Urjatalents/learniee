import "server-only";

import { prisma } from "@/lib/prisma";
import { ClassSessionStatus, RescheduleRequestStatus } from "@prisma/client";

import type { LeaveImpact } from "@/features/shared/server/leaveShift.service";
import { cycleDeadlineDate } from "@/features/shared/utils/cyclePlan";
import { displayName } from "@/features/shared/utils/displayName";
import {
  calendarDateToDate,
  compareDates,
  dateToCalendarDate,
  todayInPlatformTz,
} from "@/lib/platformTime";

/**
 * Patch 8: the class-by-class list behind Admin's leave review screen.
 * Read-only. It combines the (rolled back) preview of what approving
 * would do with the classes that were already rescheduled out of the
 * leave dates.
 */

export interface LeaveReviewClass {
  sessionId: string;
  subject: string;
  studentName: string;
  originalDate: Date;
  originalStartsAt: Date | null;
  outcome: "MOVES" | "PICK_DATE" | "NO_SLOT" | "TOO_SOON" | "ALREADY_MOVED";
  newStartsAt: Date | null;
  fitsInWindow: boolean | null;
  windowEndDate: Date | null;
  alreadyRescheduled: boolean;
}

const sessionSelect = {
  id: true,
  scheduledDate: true,
  startsAt: true,
  newDatePickedAt: true,
  enrollment: { select: { subject: true } },
  student: { select: { firstName: true, lastName: true, visibleName: true } },
  cycle: { select: { startDate: true } },
  rescheduleRequests: {
    where: { status: RescheduleRequestStatus.APPROVED },
    select: { originalScheduledDate: true, originalScheduledTime: true },
    orderBy: { respondedAt: "asc" as const },
  },
};

export async function listLeaveReviewClasses(
  leave: { teacherId: string; startDate: Date; endDate: Date },
  impact: LeaveImpact,
): Promise<LeaveReviewClass[]> {
  const affectedIds = [...impact.shifts.map((s) => s.sessionId), ...impact.tooSoonSessionIds];
  const leaveRange = { gte: leave.startDate, lte: leave.endDate };

  const [affected, movedOut] = await Promise.all([
    prisma.classSession.findMany({
      where: { id: { in: affectedIds } },
      select: sessionSelect,
    }),
    // Classes that were inside these dates but have been rescheduled out.
    prisma.classSession.findMany({
      where: {
        teacherId: leave.teacherId,
        cycleId: { not: null },
        status: ClassSessionStatus.SCHEDULED,
        NOT: { scheduledDate: leaveRange },
        rescheduleRequests: {
          some: { status: RescheduleRequestStatus.APPROVED, originalScheduledDate: leaveRange },
        },
      },
      select: sessionSelect,
    }),
  ]);

  type Row = (typeof affected)[number];

  const describe = (row: Row) => {
    const cycleStart = row.cycle ? dateToCalendarDate(row.cycle.startDate) : null;
    const deadline = cycleStart ? cycleDeadlineDate(cycleStart) : null;

    return {
      sessionId: row.id,
      subject: row.enrollment.subject?.trim() || "Class",
      studentName: displayName(row.student),
      windowEndDate: deadline ? calendarDateToDate(deadline) : null,
      fits: (startsAt: Date | null) =>
        startsAt && deadline ? compareDates(todayInPlatformTz(startsAt), deadline) <= 0 : null,
    };
  };

  const byId = new Map(affected.map((row) => [row.id, row]));
  const result: LeaveReviewClass[] = [];

  for (const shift of impact.shifts) {
    const row = byId.get(shift.sessionId);
    if (!row) continue;

    const { fits, ...info } = describe(row);

    result.push({
      ...info,
      originalDate: row.scheduledDate,
      originalStartsAt: shift.from,
      // Patch 10: a hand-picked-dates class waits for the parent's new date
      // (a free time was found inside the 45 days, so it fits).
      outcome: shift.held ? "PICK_DATE" : shift.to ? "MOVES" : "NO_SLOT",
      newStartsAt: shift.to,
      fitsInWindow: shift.held ? true : shift.to ? fits(shift.to) : false,
      alreadyRescheduled: row.rescheduleRequests.length > 0 || row.newDatePickedAt !== null,
    });
  }

  for (const id of impact.tooSoonSessionIds) {
    const row = byId.get(id);
    if (!row) continue;

    const { fits, ...info } = describe(row);

    result.push({
      ...info,
      originalDate: row.scheduledDate,
      originalStartsAt: row.startsAt,
      outcome: "TOO_SOON",
      newStartsAt: null,
      fitsInWindow: fits(null),
      alreadyRescheduled: row.rescheduleRequests.length > 0 || row.newDatePickedAt !== null,
    });
  }

  for (const row of movedOut) {
    // The first approved move away from a date inside the leave.
    const original = row.rescheduleRequests.find(
      (r) => r.originalScheduledDate >= leave.startDate && r.originalScheduledDate <= leave.endDate,
    );
    if (!original) continue;

    const { fits, ...info } = describe(row);

    result.push({
      ...info,
      originalDate: original.originalScheduledDate,
      originalStartsAt: null,
      outcome: "ALREADY_MOVED",
      newStartsAt: row.startsAt,
      fitsInWindow: fits(row.startsAt),
      alreadyRescheduled: true,
    });
  }

  return result.sort((a, b) => a.originalDate.getTime() - b.originalDate.getTime());
}
