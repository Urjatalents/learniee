import { getRescheduleDeadline } from "@/features/shared/server/rescheduleRequest/base";
import { toDateKey } from "@/lib/platformTime";
import { prisma } from "@/lib/prisma";
import { ClassSessionStatus } from "@prisma/client";
import "server-only";

/**
 * Patch 6C — how long the parent has to pick a new date for a held class.
 *
 * They are asked before the enrollment's NEXT class starts; when there is no
 * next class, the limit is the last allowed day of the cycle (day 45).
 */
export interface HoldPickBy {
  /** Start of the next scheduled class of this enrollment, if any. */
  nextClassAt: Date | null;
  /** Last day (YYYY-MM-DD) a new date may be picked for. */
  lastDay: string | null;
}

export async function holdPickBy(session: {
  id: string;
  cycleId: string | null;
  enrollmentId: string;
  startsAt: Date | null;
}): Promise<HoldPickBy> {
  const next = session.startsAt
    ? await prisma.classSession.findFirst({
        where: {
          enrollmentId: session.enrollmentId,
          id: { not: session.id },
          status: ClassSessionStatus.SCHEDULED,
          startsAt: { gt: session.startsAt },
        },
        orderBy: { startsAt: "asc" },
        select: { startsAt: true },
      })
    : null;

  const limit = await getRescheduleDeadline(session);

  return {
    nextClassAt: next?.startsAt ?? null,
    lastDay: limit ? toDateKey(limit.deadline) : null,
  };
}
