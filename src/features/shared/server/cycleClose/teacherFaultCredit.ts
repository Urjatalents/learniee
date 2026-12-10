import { creditWalletInTx, debitWalletInTx } from "@/features/shared/server/wallet.service";
import { cycleTotals, teacherFaultCreditCount } from "@/features/shared/utils/cycleClose";
import type { SessionStatusValue } from "@/features/shared/utils/sessionOutcome";
import { Prisma, WalletTransactionType } from "@prisma/client";
import "server-only";

/**
 * Patch 6A — the parent's Wallet credit for a class the TEACHER lost.
 *
 * When a teacher no-shows or cancels, a make-up is offered (Part 1C). If none
 * fits inside the 45-day window (or it was never held), the class stays on the
 * record with its strike, the teacher is not paid for it (it never counts), and
 * the parent gets the class's price back as Wallet credit — not cash, same
 * closed-loop Wallet as every other refund (06 #82).
 *
 * `syncTeacherFaultCredit` makes the Wallet match what the cycle's sessions say
 * RIGHT NOW. It is called inside the cycle-close transaction and again when
 * Admin overrides an outcome on a closed cycle, so it is idempotent: it only
 * writes the difference between what is owed and what was already credited for
 * this cycle (tagged `referenceType = CYCLE_TEACHER_FAULT`, `referenceId =
 * cycleId`). Must run under `lockCycle()`.
 *
 * Amount = the cycle's per-session rate (the base price, before GST and
 * charges) × classes owed.
 */

export const TEACHER_FAULT_CREDIT_REF = "CYCLE_TEACHER_FAULT";

export interface TeacherFaultCreditResult {
  parentId: string;
  /** Net change to the Wallet in this call: positive = credited, negative = taken back. */
  change: number;
  /** Classes owed in total for this cycle after this call. */
  owedClasses: number;
  reason: string;
  /** Set when a take-back could not be fully applied (the parent already spent the credit). */
  warning?: string;
}

function money(value: number) {
  return Math.round(value * 100) / 100;
}

export async function syncTeacherFaultCredit(
  tx: Prisma.TransactionClient,
  cycleId: string,
): Promise<TeacherFaultCreditResult | null> {
  const cycle = await tx.enrollmentCycle.findUnique({
    where: { id: cycleId },
    select: {
      cycleNumber: true,
      sessionCount: true,
      ratePerSession: true,
      enrollment: { select: { parentId: true, isLegacy: true } },
    },
  });

  if (!cycle || cycle.enrollment.isLegacy) return null;

  const sessions = await tx.classSession.findMany({
    where: { cycleId },
    select: {
      status: true,
      cancelledByRole: true,
      makeup: { select: { status: true, cancelledByRole: true } },
    },
  });

  const typed = sessions.map((s) => ({
    status: s.status as SessionStatusValue,
    cancelledByRole: s.cancelledByRole,
    makeup: s.makeup
      ? { status: s.makeup.status as SessionStatusValue, cancelledByRole: s.makeup.cancelledByRole }
      : null,
  }));

  const totals = cycleTotals(
    typed.map((s) => ({ status: s.status, hasMakeup: s.makeup !== null })),
    cycle.sessionCount,
  );
  const owedClasses = teacherFaultCreditCount(typed, totals.forfeited);
  const owedAmount = money(owedClasses * Number(cycle.ratePerSession));

  // What this cycle has already put into / taken out of the Wallet.
  const parentId = cycle.enrollment.parentId;
  const past = await tx.walletTransaction.findMany({
    where: {
      referenceType: TEACHER_FAULT_CREDIT_REF,
      referenceId: cycleId,
      wallet: { parentId },
    },
    select: { type: true, amount: true },
  });

  const alreadyCredited = money(
    past.reduce(
      (sum, t) => sum + (t.type === WalletTransactionType.CREDIT ? 1 : -1) * Number(t.amount),
      0,
    ),
  );

  const delta = money(owedAmount - alreadyCredited);

  if (delta === 0) return null;

  const classWord = (n: number) => `${n} class${n === 1 ? "" : "es"}`;

  if (delta > 0) {
    const reason = `Credit for ${classWord(owedClasses)} your teacher missed and that couldn't be made up in time (cycle ${cycle.cycleNumber}).`;

    await creditWalletInTx(tx, {
      parentId,
      amount: delta,
      reason,
      referenceType: TEACHER_FAULT_CREDIT_REF,
      referenceId: cycleId,
    });

    return { parentId, change: delta, owedClasses, reason };
  }

  // Admin changed an outcome so less is owed than was credited: take back what
  // the Wallet still holds of the difference; flag the rest for Admin.
  const wanted = Math.abs(delta);
  const wallet = await tx.wallet.findUnique({
    where: { parentId },
    select: { balance: true },
  });
  const takeBack = money(Math.min(wanted, wallet ? Number(wallet.balance) : 0));
  const reason = `Correction: class credit for cycle ${cycle.cycleNumber} reduced after an Admin decision.`;

  if (takeBack > 0) {
    await debitWalletInTx(tx, {
      parentId,
      amount: takeBack,
      reason,
      referenceType: TEACHER_FAULT_CREDIT_REF,
      referenceId: cycleId,
    });
  }

  return {
    parentId,
    change: -takeBack,
    owedClasses,
    reason,
    warning:
      takeBack < wanted
        ? `Cycle ${cycle.cycleNumber}: ₹${money(wanted - takeBack)} of the class credit could not be taken back because the parent has already spent it — adjust by hand if needed.`
        : undefined,
  };
}
