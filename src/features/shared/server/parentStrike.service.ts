import "server-only";

import { logActivity } from "@/features/shared/server/activityLog.service";
import { prisma } from "@/lib/prisma";

/**
 * Parent strikes (Patch 6B): written once per missed class by
 * `parentNoShow/hold.ts`. Admin lists and waives them here. A waived strike
 * stays on record but no longer counts, so the parent gets that cycle's
 * one-time allowance back. Waiving does not change the class itself.
 */

export interface ParentStrikeRow {
  id: string;
  parentId: string;
  parentName: string;
  studentName: string;
  courseTitle: string | null;
  missedStartsAt: string;
  recordedAt: string;
  waivedAt: string | null;
  waivedByName: string | null;
  waiveReason: string | null;
}

export class ParentStrikeError extends Error {
  status: number;

  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

const REASON_MIN_LENGTH = 5;
const REASON_MAX_LENGTH = 500;
const MAX_ROWS = 200;

export async function listParentStrikes(): Promise<ParentStrikeRow[]> {
  const rows = await prisma.parentStrike.findMany({
    orderBy: { createdAt: "desc" },
    take: MAX_ROWS,
    include: {
      parent: { select: { firstName: true, lastName: true, visibleName: true } },
      classSession: {
        select: {
          student: { select: { firstName: true, visibleName: true } },
          enrollment: { select: { course: { select: { courseTitle: true } } } },
        },
      },
    },
  });

  return rows.map((row) => ({
    id: row.id,
    parentId: row.parentId,
    parentName:
      row.parent.visibleName?.trim() || `${row.parent.firstName} ${row.parent.lastName}`.trim(),
    studentName:
      row.classSession.student.visibleName?.trim() || row.classSession.student.firstName,
    courseTitle: row.classSession.enrollment.course.courseTitle ?? null,
    missedStartsAt: row.missedStartsAt.toISOString(),
    recordedAt: row.createdAt.toISOString(),
    waivedAt: row.waivedAt?.toISOString() ?? null,
    waivedByName: row.waivedByName,
    waiveReason: row.waiveReason,
  }));
}

export async function waiveParentStrike(input: {
  strikeId: string;
  reason: string;
  admin: { sub: string; name: string | null; email: string | null };
}): Promise<void> {
  const reason = input.reason.replace(/\r\n/g, "\n").trim();

  if (reason.length < REASON_MIN_LENGTH) {
    throw new ParentStrikeError("Please give a short reason for waiving this strike.", 400);
  }

  if (reason.length > REASON_MAX_LENGTH) {
    throw new ParentStrikeError(`Keep the reason under ${REASON_MAX_LENGTH} characters.`, 400);
  }

  const strike = await prisma.parentStrike.findUnique({
    where: { id: input.strikeId },
    select: { id: true, parentId: true, classSessionId: true },
  });

  if (!strike) throw new ParentStrikeError("Strike not found.", 404);

  const result = await prisma.parentStrike.updateMany({
    where: { id: strike.id, waivedAt: null },
    data: {
      waivedAt: new Date(),
      waivedBySub: input.admin.sub,
      waivedByName: input.admin.name,
      waiveReason: reason,
    },
  });

  if (result.count === 0) {
    throw new ParentStrikeError("This strike was already waived.", 409);
  }

  await logActivity({
    action: "PARENT_STRIKE_WAIVED",
    actorRole: "ADMIN",
    actorId: input.admin.sub,
    actorName: input.admin.name,
    actorEmail: input.admin.email,
    description: `Admin waived a parent strike: ${reason}`,
    metadata: {
      strikeId: strike.id,
      parentId: strike.parentId,
      sessionId: strike.classSessionId,
      reason,
    },
  });
}
