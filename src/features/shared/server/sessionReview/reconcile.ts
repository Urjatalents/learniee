import { syncTeacherFaultCredit } from "@/features/shared/server/cycleClose/teacherFaultCredit";
import { lockCycle } from "@/features/shared/server/cycleSlots.service";
import { notifyWalletCredited } from "@/features/shared/server/notificationTriggers.service";
import { reconcileLedgerEntryForClosedCycle } from "@/features/shared/server/tuitionLedger.service";
import { cycleTotals } from "@/features/shared/utils/cycleClose";
import type { SessionStatusValue } from "@/features/shared/utils/sessionOutcome";
import { prisma } from "@/lib/prisma";
import {
    CycleStatus
} from "@prisma/client";
import "server-only";

const NOTHING_DONE: {
  warnings: string[];
  credit: Awaited<ReturnType<typeof syncTeacherFaultCredit>>;
} = { warnings: [], credit: null };

/**
 * A decision changed how many sessions of an already-CLOSED cycle
 * count: brings the cycle's counted / forfeited totals in line, and —
 * ONLY if this cycle's payout already released (Part 2B) — corrects
 * its existing ledger row too (see `reconcileLedgerEntryForClosedCycle`
 * for exactly what is and isn't touched). If the payout hasn't
 * released yet, the corrected total is left for `releaseClosedCyclePayout()`
 * (called right after this by the caller) to read once the cycle is
 * fully settled — writing a ledger row here would skip that gate.
 * Returns warnings.
 */
export async function reconcileClosedCycle(cycleId: string): Promise<string[]> {
  const { warnings, credit } = await prisma.$transaction(
    async (tx) => {
      await lockCycle(tx, cycleId);

      const cycle = await tx.enrollmentCycle.findUnique({
        where: { id: cycleId },
        include: {
          enrollment: {
            select: {
              id: true,
              parentId: true,
              teacherId: true,
              studentId: true,
              courseId: true,
              dueDate: true,
              isLegacy: true,
            },
          },
        },
      });

      if (!cycle || cycle.status !== CycleStatus.CLOSED || cycle.enrollment.isLegacy) {
        return NOTHING_DONE;
      }

      const sessions = await tx.classSession.findMany({
        where: { cycleId },
        select: { status: true, makeup: { select: { id: true } } },
      });

      // Phase 2.3: excused classes without a make-up are neither
      // counted nor forfeited.
      const totals = cycleTotals(
        sessions.map((s) => ({
          status: s.status as SessionStatusValue,
          hasMakeup: s.makeup !== null,
        })),
        cycle.sessionCount,
      );
      const counted = totals.counted;

      if (
        counted !== (cycle.countedSessionCount ?? 0) ||
        totals.excused !== (cycle.excusedSessionCount ?? 0)
      ) {
        await tx.enrollmentCycle.update({
          where: { id: cycleId },
          data: {
            countedSessionCount: counted,
            forfeitedSessionCount: totals.forfeited,
            excusedSessionCount: totals.excused,
          },
        });
      }

      // Patch 6A: an Admin decision can change which lost classes are the
      // teacher's fault, so the parent's class credit is brought in line too
      // (credits the difference, or takes back what is still in the Wallet).
      const faultCredit = await syncTeacherFaultCredit(tx, cycleId);
      const creditWarnings = faultCredit?.warning ? [faultCredit.warning] : [];

      // Payout not released yet — nothing more to do here; the
      // caller's follow-up `releaseClosedCyclePayout()` call will
      // pick up this corrected total once the cycle is fully settled.
      if (!cycle.payoutReleasedAt) return { warnings: creditWarnings, credit: faultCredit };

      const ledger = await reconcileLedgerEntryForClosedCycle(tx, {
        enrollment: cycle.enrollment,
        cycle: {
          cycleNumber: cycle.cycleNumber,
          ratePerSession: cycle.ratePerSession,
          price: cycle.price,
          sessionCount: cycle.sessionCount,
        },
        countedSessions: counted,
      });

      const warnings: string[] = [...creditWarnings];

      if (ledger === "LOCKED") {
        warnings.push(
          `Cycle ${cycle.cycleNumber} had already closed and its payout has moved past Verification, so the ledger amount was NOT changed. It now counts ${counted} session${counted === 1 ? "" : "s"} — adjust the payout by hand.`,
        );
      }

      return { warnings, credit: faultCredit };
    },
    { timeout: 15_000 },
  );

  if (credit && credit.change > 0) {
    await notifyWalletCredited(credit.parentId, credit.change, credit.reason);
  }

  return warnings;
}
