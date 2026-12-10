import "server-only";

import {
  finishParentLeaveShift,
  shiftForParentLeaveInTx,
  type ShiftOutcome,
} from "@/features/shared/server/leaveShift.service";
import { isLeaveTooLong } from "@/features/shared/utils/leaveRules";
import { SESSION_POLICY } from "@/lib/platformConfig";
import {
  calendarDateToDate,
  compareDates,
  formatPlatformTime,
  parseDateKey,
  todayInPlatformTz,
} from "@/lib/platformTime";
import { prisma } from "@/lib/prisma";

/**
 * Patch 11: parent leave for one child. Same 7-day cap and 45-day check as a
 * teacher leave, and the same move rules, but with no approval step: the leave
 * is saved and the classes move in ONE transaction, which is rolled back if any
 * class can't fit inside its 45-day window. Group classes are not moved.
 */

export class ParentLeaveError extends Error {
  status: number;

  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

const MAX_REASON_LENGTH = 500;

function formatLeaveDate(d: Date): string {
  return d.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

/** Rolls the transaction back, carrying the classes that don't fit. */
class BlockedRollback extends Error {
  constructor(readonly blocked: ShiftOutcome[]) {
    super("parent leave blocked");
  }
}

async function describeBlocked(blocked: ShiftOutcome[]): Promise<string> {
  const shown = blocked.slice(0, 5);
  const rows = await prisma.enrollment.findMany({
    where: { id: { in: shown.map((b) => b.enrollmentId) } },
    select: { id: true, subject: true },
  });
  const subjectById = new Map(rows.map((r) => [r.id, r.subject?.trim() || "Class"]));
  const text = shown
    .map((b) => `${subjectById.get(b.enrollmentId) ?? "Class"} on ${formatPlatformTime(b.from, true)}`)
    .join("; ");

  return blocked.length > shown.length ? `${text}; and ${blocked.length - shown.length} more` : text;
}

export async function createParentLeave(input: {
  parentId: string;
  studentId: string;
  startDate: string;
  endDate: string;
  reason: string;
}) {
  const reason = typeof input.reason === "string" ? input.reason.trim() : "";

  if (!reason) throw new ParentLeaveError("A reason is required.");

  if (reason.length > MAX_REASON_LENGTH) {
    throw new ParentLeaveError(`Reason must be ${MAX_REASON_LENGTH} characters or fewer.`);
  }

  const start = parseDateKey(typeof input.startDate === "string" ? input.startDate.slice(0, 10) : null);
  const end = parseDateKey(typeof input.endDate === "string" ? input.endDate.slice(0, 10) : null);

  if (!start || !end) throw new ParentLeaveError("Pick valid start and end dates.");

  if (compareDates(start, todayInPlatformTz()) < 0) {
    throw new ParentLeaveError("Start date can't be in the past.");
  }

  if (compareDates(end, start) < 0) {
    throw new ParentLeaveError("End date can't be before the start date.");
  }

  if (isLeaveTooLong(start, end)) {
    throw new ParentLeaveError(
      `Leave can be at most ${SESSION_POLICY.maxLeaveDays} days at a time. Split it into shorter requests.`,
    );
  }

  const student =
    typeof input.studentId === "string"
      ? await prisma.student.findFirst({
          where: { id: input.studentId, parentId: input.parentId },
          select: { id: true },
        })
      : null;

  if (!student) throw new ParentLeaveError("Student not found.", 404);

  const startDate = calendarDateToDate(start);
  const endDate = calendarDateToDate(end);
  const now = new Date();

  let result;

  try {
    result = await prisma.$transaction(
      async (tx) => {
        // One leave request per child at a time (keeps the overlap check true).
        await tx.$queryRaw`SELECT "id" FROM "Student" WHERE "id" = ${student.id} FOR NO KEY UPDATE`;

        const overlapping = await tx.parentLeave.findFirst({
          where: {
            studentId: student.id,
            startDate: { lte: endDate },
            endDate: { gte: startDate },
          },
          select: { startDate: true, endDate: true },
        });

        if (overlapping) {
          throw new ParentLeaveError(
            `These dates overlap a leave already saved (${formatLeaveDate(overlapping.startDate)} to ${formatLeaveDate(overlapping.endDate)}).`,
            409,
          );
        }

        const leave = await tx.parentLeave.create({
          data: { parentId: input.parentId, studentId: student.id, startDate, endDate, reason },
        });

        const outcomes = await shiftForParentLeaveInTx(tx, leave, now);
        const blocked = outcomes.filter((o) => o.kind === "EXCUSED");

        // 45-day check: nothing is saved while any class has no free slot.
        if (blocked.length > 0) throw new BlockedRollback(blocked);

        return { leave, outcomes };
      },
      { timeout: 30_000 },
    );
  } catch (err) {
    if (err instanceof ParentLeaveError) throw err;

    if (err instanceof BlockedRollback) {
      const one = err.blocked.length === 1;

      throw new ParentLeaveError(
        `This leave can't be saved: ${one ? "this class has" : "these classes have"} no free slot inside the ${SESSION_POLICY.completionWindowDays}-day window — ${await describeBlocked(err.blocked)}. Choose other dates, or reschedule or cancel ${one ? "it" : "them"} first.`,
        409,
      );
    }

    console.error("Parent leave failed:", err);
    throw new ParentLeaveError("We couldn't save your leave right now. Please try again.", 503);
  }

  await finishParentLeaveShift(result.leave, result.outcomes, now);

  return {
    leave: result.leave,
    moved: result.outcomes.filter((o) => o.kind === "MOVED").length,
    held: result.outcomes.filter((o) => o.kind === "HELD").length,
  };
}

/** Every leave this parent has saved, newest first. */
export function listParentLeaves(parentId: string) {
  return prisma.parentLeave.findMany({
    where: { parentId },
    orderBy: { createdAt: "desc" },
    include: { student: { select: { firstName: true, visibleName: true } } },
    take: 100,
  });
}
