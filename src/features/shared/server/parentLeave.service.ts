import "server-only";

import { LeaveRequestStatus } from "@prisma/client";

import {
  finishParentLeaveShift,
  previewParentLeaveImpact,
  shiftForParentLeaveInTx,
  type ParentLeaveImpact,
  type ShiftOutcome,
} from "@/features/shared/server/leaveShift.service";
import {
  notifyParentLeaveResponded,
  notifyParentLeaveSubmitted,
} from "@/features/shared/server/notificationTriggers.service";
import { isEmergencyLeave, isLeaveTooLong } from "@/features/shared/utils/leaveRules";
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
 * Parent leave for one child (Patch 11), with Admin approval (Patch 12).
 *
 * Same flow as a teacher's `LeaveRequest`: the parent asks (PENDING), Admin
 * approves or rejects, and the parent can withdraw while it is still PENDING.
 * The same 7-day cap and 45-day check apply: a request is refused while any
 * class has no free slot inside its 45-day window, and Admin can still approve
 * such a leave with an override (those classes are then excused). The child's
 * classes move only when Admin approves, in the same transaction as the
 * approval. Group classes are never moved.
 */

export class ParentLeaveError extends Error {
  status: number;
  /** Machine-readable reason the UI can act on (e.g. `NEEDS_OVERRIDE`). */
  code?: string;

  constructor(message: string, status = 400, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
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

/** Rolls the approval back, carrying the classes that don't fit. */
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

const OPEN_STATUSES = [LeaveRequestStatus.PENDING, LeaveRequestStatus.APPROVED];

function studentLabel(s: { firstName: string; visibleName: string | null }) {
  return s.visibleName?.trim() || s.firstName;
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
          select: { id: true, firstName: true, visibleName: true },
        })
      : null;

  if (!student) throw new ParentLeaveError("Student not found.", 404);

  const startDate = calendarDateToDate(start);
  const endDate = calendarDateToDate(end);

  async function findOverlap() {
    return prisma.parentLeave.findFirst({
      where: {
        studentId: student!.id,
        status: { in: OPEN_STATUSES },
        startDate: { lte: endDate },
        endDate: { gte: startDate },
      },
      select: { startDate: true, endDate: true, status: true },
    });
  }

  function overlapError(o: NonNullable<Awaited<ReturnType<typeof findOverlap>>>) {
    return new ParentLeaveError(
      `These dates overlap a ${o.status === LeaveRequestStatus.APPROVED ? "approved" : "pending"} leave (${formatLeaveDate(o.startDate)} to ${formatLeaveDate(o.endDate)}). Withdraw it first or choose other dates.`,
      409,
    );
  }

  const early = await findOverlap();
  if (early) throw overlapError(early);

  // 45-day check: refused while any class has no free slot inside its window.
  let impact: ParentLeaveImpact;

  try {
    impact = await previewParentLeaveImpact({ studentId: student.id, startDate, endDate });
  } catch (err) {
    console.error("Parent leave impact check failed:", err);
    throw new ParentLeaveError(
      "We couldn't check your classes right now. Please try again in a moment.",
      503,
    );
  }

  if (impact.blocked.length > 0) {
    const one = impact.blocked.length === 1;

    throw new ParentLeaveError(
      `This leave can't be requested yet: ${one ? "this class has" : "these classes have"} no free slot inside the ${SESSION_POLICY.completionWindowDays}-day window — ${await describeBlocked(impact.blocked)}. Choose other dates, or reschedule or cancel ${one ? "it" : "them"} first.`,
      409,
      "LEAVE_CLASSES_CANNOT_FIT",
    );
  }

  let leave;

  try {
    leave = await prisma.$transaction(async (tx) => {
      // One request per child at a time (keeps the overlap check true).
      await tx.$queryRaw`SELECT "id" FROM "Student" WHERE "id" = ${student.id} FOR NO KEY UPDATE`;

      const overlapping = await tx.parentLeave.findFirst({
        where: {
          studentId: student.id,
          status: { in: OPEN_STATUSES },
          startDate: { lte: endDate },
          endDate: { gte: startDate },
        },
        select: { startDate: true, endDate: true, status: true },
      });

      if (overlapping) throw overlapError(overlapping);

      return tx.parentLeave.create({
        data: {
          parentId: input.parentId,
          studentId: student.id,
          startDate,
          endDate,
          reason,
          status: LeaveRequestStatus.PENDING,
        },
      });
    });
  } catch (err) {
    if (err instanceof ParentLeaveError) throw err;

    console.error("Parent leave create failed:", err);
    throw new ParentLeaveError("We couldn't save your leave request right now. Please try again.", 503);
  }

  await notifyParentLeaveSubmitted({
    studentName: studentLabel(student),
    emergency: isEmergencyLeave(leave.startDate, leave.createdAt),
  });

  return { leave };
}

/** Every leave request this parent has raised, newest first. */
export function listParentLeaves(parentId: string) {
  return prisma.parentLeave.findMany({
    where: { parentId },
    orderBy: { createdAt: "desc" },
    include: { student: { select: { firstName: true, visibleName: true } } },
    take: 100,
  });
}

/** The parent withdraws their own still-pending request. */
export async function cancelParentLeave(input: { leaveId: string; parentId: string }) {
  const leave = await prisma.parentLeave.findUnique({ where: { id: input.leaveId } });

  if (!leave || leave.parentId !== input.parentId) {
    throw new ParentLeaveError("Leave request not found, or doesn't belong to you.", 404);
  }

  // Conditional update: Admin may have decided it a moment ago.
  const { count } = await prisma.parentLeave.updateMany({
    where: { id: leave.id, status: LeaveRequestStatus.PENDING },
    data: { status: LeaveRequestStatus.CANCELLED, respondedAt: new Date() },
  });

  if (count === 0) {
    throw new ParentLeaveError(
      "This request has already been responded to and can't be withdrawn.",
      409,
    );
  }

  return prisma.parentLeave.findUniqueOrThrow({
    where: { id: leave.id },
    include: { student: { select: { firstName: true, visibleName: true } } },
  });
}

const adminInclude = {
  student: { select: { firstName: true, visibleName: true } },
  parent: { select: { id: true, firstName: true, lastName: true, visibleName: true, email: true } },
} as const;

/**
 * Every parent leave request, newest first — Admin's full view. Each row
 * carries `isEmergency` and, for PENDING rows, `impact`: how many classes
 * would move, wait for the parent's new date, or be excused for lack of a
 * slot. `impact` is null when it could not be worked out — approval never
 * depends on it.
 */
export async function listParentLeavesForAdmin() {
  const rows = await prisma.parentLeave.findMany({
    include: adminInclude,
    orderBy: { createdAt: "desc" },
    take: 300,
  });

  const now = new Date();
  const result = [];

  // One at a time: each preview takes cycle locks.
  for (const row of rows) {
    let impact: Pick<ParentLeaveImpact, "moving" | "holding" | "excused"> | null = null;

    if (row.status === LeaveRequestStatus.PENDING) {
      try {
        const preview = await previewParentLeaveImpact(row, now);
        impact = { moving: preview.moving, holding: preview.holding, excused: preview.excused };
      } catch (err) {
        console.error(`Parent leave impact preview failed for ${row.id}:`, err);
      }
    }

    result.push({
      ...row,
      isEmergency: isEmergencyLeave(row.startDate, row.createdAt),
      impact,
    });
  }

  return result;
}

/**
 * Admin approves or rejects a still-PENDING parent leave — terminal either way.
 * Approving saves the status and moves the child's classes in ONE transaction.
 * It is refused (409 `NEEDS_OVERRIDE`) while any class can't fit inside its
 * 45-day window, unless `override` is set; an override excuses those classes
 * (a make-up is looked for after the leave).
 */
export async function respondToParentLeave(input: {
  leaveId: string;
  decision: "APPROVE" | "REJECT";
  adminNote?: string | null;
  override?: boolean;
}) {
  const leave = await prisma.parentLeave.findUnique({
    where: { id: input.leaveId },
    include: adminInclude,
  });

  if (!leave) throw new ParentLeaveError("Leave request not found.", 404);

  if (leave.status !== LeaveRequestStatus.PENDING) {
    throw new ParentLeaveError("This request isn't pending anymore.", 409);
  }

  const adminNote = input.adminNote?.trim().slice(0, MAX_REASON_LENGTH) || null;
  const now = new Date();
  const studentName = studentLabel(leave.student);

  if (input.decision === "REJECT") {
    const { count } = await prisma.parentLeave.updateMany({
      where: { id: leave.id, status: LeaveRequestStatus.PENDING },
      data: { status: LeaveRequestStatus.REJECTED, adminNote, respondedAt: now },
    });

    if (count === 0) throw new ParentLeaveError("This request isn't pending anymore.", 409);

    await notifyParentLeaveResponded({
      parentId: leave.parentId,
      studentName,
      approved: false,
      adminNote,
    });

    return { ...leave, status: LeaveRequestStatus.REJECTED, adminNote, respondedAt: now, overrideUsed: false };
  }

  let outcomes: ShiftOutcome[];

  try {
    outcomes = await prisma.$transaction(
      async (tx) => {
        // Same lock as when the request was made, so two decisions can't interleave.
        await tx.$queryRaw`SELECT "id" FROM "Student" WHERE "id" = ${leave.studentId} FOR NO KEY UPDATE`;

        const { count } = await tx.parentLeave.updateMany({
          where: { id: leave.id, status: LeaveRequestStatus.PENDING },
          data: { status: LeaveRequestStatus.APPROVED, adminNote, respondedAt: now },
        });

        if (count === 0) throw new ParentLeaveError("This request isn't pending anymore.", 409);

        const moved = await shiftForParentLeaveInTx(tx, leave, now);
        const blocked = moved.filter((o) => o.kind === "EXCUSED");

        // 45-day check: nothing is approved while a class has no slot, unless overridden.
        if (blocked.length > 0 && !input.override) throw new BlockedRollback(blocked);

        return moved;
      },
      { timeout: 30_000 },
    );
  } catch (err) {
    if (err instanceof ParentLeaveError) throw err;

    if (err instanceof BlockedRollback) {
      const n = err.blocked.length;

      throw new ParentLeaveError(
        `${n} ${n === 1 ? "class has" : "classes have"} no free slot inside the ${SESSION_POLICY.completionWindowDays}-day window. Approve with an override to excuse ${n === 1 ? "it" : "them"}.`,
        409,
        "NEEDS_OVERRIDE",
      );
    }

    console.error(`Approving parent leave ${leave.id} failed:`, err);
    throw new ParentLeaveError("Couldn't approve this leave right now. Please try again.", 503);
  }

  // The approval is saved; a failure in these follow-up steps must not undo it
  // (the daily sweep re-applies approved parent leaves).
  await finishParentLeaveShift(leave, outcomes, now);

  await notifyParentLeaveResponded({
    parentId: leave.parentId,
    studentName,
    approved: true,
  });

  return {
    ...leave,
    status: LeaveRequestStatus.APPROVED,
    adminNote,
    respondedAt: now,
    overrideUsed: input.override === true && outcomes.some((o) => o.kind === "EXCUSED"),
  };
}
