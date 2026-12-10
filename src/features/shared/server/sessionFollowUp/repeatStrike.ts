import { SESSION_POLICY } from "@/lib/platformConfig";
import { ClassSessionStatus, Prisma } from "@prisma/client";
import "server-only";
import type { RepeatStrikeHit } from "./base";

/**
 * Patch 12 — repeat-strike rule. Counted per cycle, waived strikes ignored.
 *
 *   Teacher: counting TeacherStrike rows on this cycle's classes.
 *   Parent:  the first miss in a cycle is the recorded strike (Patch 6B);
 *            later misses are counted as done and get no strike row, so they
 *            are counted from the STUDENT_NO_SHOW classes without one.
 *
 * Reaching `SESSION_POLICY.repeatStrikeThreshold` returns a hit (the caller
 * alerts Admin and warns the person). Runs inside the follow-up transaction,
 * after the strike is written, so only the request that applied the
 * follow-up ever sees it (no double alerts).
 */
export async function checkTeacherRepeatStrike(
  tx: Prisma.TransactionClient,
  teacherId: string,
  cycleId: string,
): Promise<RepeatStrikeHit | null> {
  const count = await tx.teacherStrike.count({
    where: { teacherId, waivedAt: null, classSession: { cycleId } },
  });

  return count >= SESSION_POLICY.repeatStrikeThreshold ? { kind: "TEACHER", count } : null;
}

export async function checkParentRepeatStrike(
  tx: Prisma.TransactionClient,
  cycleId: string,
): Promise<RepeatStrikeHit | null> {
  const [recorded, repeats] = await Promise.all([
    tx.parentStrike.count({ where: { cycleId, waivedAt: null } }),
    tx.classSession.count({
      where: {
        cycleId,
        status: ClassSessionStatus.STUDENT_NO_SHOW,
        parentStrikes: { none: {} },
      },
    }),
  ]);
  const count = recorded + repeats;

  return count >= SESSION_POLICY.repeatStrikeThreshold ? { kind: "PARENT", count } : null;
}
