import "server-only";

import { lockCycle } from "@/features/shared/server/cycleSlots.service";
import { notifyWalletCredited } from "@/features/shared/server/notificationTriggers.service";
import { creditWalletInTx } from "@/features/shared/server/wallet.service";
import { prisma } from "@/lib/prisma";
import { CycleCloseReason, CycleStatus, EnrollmentStatus, type Prisma } from "@prisma/client";

/**
 * Instant refund of a PAID enrollment that never started (Dec 2026).
 *
 * ONE reusable function. It ends the enrollment and credits the Parent's
 * Wallet with everything they paid (`Enrollment.amountPaid` — base, GST,
 * international surcharge and UPI charge, wallet part included) in the same
 * transaction, so an enrollment can never end without the credit or be
 * credited twice. No Admin step.
 *
 * Called on:
 *   - TEACHER_REJECT  : the Teacher rejects            -> REJECTED
 *   - PARENT_DECLINE  : the Parent declines a change   -> CANCELLED
 *   - TIMEOUT         : nobody answered in time        -> CANCELLED
 *   - SLOT_TAKEN      : another parent's payment took the same slot first -> CANCELLED
 *
 * Every other refund (after classes started, wrong charge, Admin reject, ...)
 * still goes through a refund request that Admin decides.
 */

export type InstantRefundTrigger =
  | "TEACHER_REJECT"
  | "PARENT_DECLINE"
  | "TIMEOUT"
  | "SLOT_TAKEN";

/** `WalletTransaction.referenceType` of these credits; `referenceId` is the enrollment id. */
export const INSTANT_REFUND_REFERENCE_TYPE = "ENROLLMENT_INSTANT_REFUND";

const REASON_TEXT: Record<InstantRefundTrigger, string> = {
  TEACHER_REJECT: "the teacher declined your enrollment",
  PARENT_DECLINE: "you declined the teacher's proposed change",
  TIMEOUT: "your enrollment was not approved in time",
  SLOT_TAKEN: "the time you picked was booked by another student first",
};

export interface InstantRefundInput {
  enrollmentId: string;
  trigger: InstantRefundTrigger;
  /** The enrollment is only refunded while it is still in one of these statuses. */
  allowedStatuses: EnrollmentStatus[];
  /** Extra condition the row must still meet (guards a sweep against a late reply). */
  onlyIf?: Prisma.EnrollmentWhereInput;
  /** Teacher's reason (TEACHER_REJECT only). */
  rejectionReason?: string | null;
}

export interface InstantRefundResult {
  /** The enrollment after the change. */
  enrollment: Awaited<ReturnType<typeof prisma.enrollment.findUniqueOrThrow>>;
  /** Rupees credited (0 if nothing was paid or it was already refunded). */
  amount: number;
  parentId: string;
}

/**
 * Returns `null` when the enrollment is no longer in an allowed status
 * (someone else got there first) — the caller decides what to tell the user.
 */
export async function refundEnrollmentToWallet(
  input: InstantRefundInput,
): Promise<InstantRefundResult | null> {
  const now = new Date();
  const reason = `Enrollment refund — ${REASON_TEXT[input.trigger]}`;

  const result = await prisma.$transaction(
    async (tx) => {
      const claimed = await tx.enrollment.updateMany({
        where: {
          id: input.enrollmentId,
          status: { in: input.allowedStatuses },
          ...(input.onlyIf ?? {}),
        },
        data:
          input.trigger === "TEACHER_REJECT"
            ? {
                status: EnrollmentStatus.REJECTED,
                rejectedBy: "TEACHER",
                rejectionReason: input.rejectionReason?.trim().slice(0, 1000) || null,
              }
            : { status: EnrollmentStatus.CANCELLED },
      });

      if (claimed.count === 0) {
        return null;
      }

      const enrollment = await tx.enrollment.findUniqueOrThrow({
        where: { id: input.enrollmentId },
      });

      // Nothing was taught: close the open cycle with nothing counted and no payout.
      const openCycles = await tx.enrollmentCycle.findMany({
        where: { enrollmentId: enrollment.id, status: CycleStatus.OPEN },
        select: { id: true },
      });

      for (const cycle of openCycles) {
        await lockCycle(tx, cycle.id);
        await tx.enrollmentCycle.updateMany({
          where: { id: cycle.id, status: CycleStatus.OPEN },
          data: {
            status: CycleStatus.CLOSED,
            closedAt: now,
            closeReason: CycleCloseReason.WINDOW_ENDED,
            countedSessionCount: 0,
            forfeitedSessionCount: 0,
            excusedSessionCount: 0,
            payoutReleasedAt: now,
          },
        });
      }

      const amount = Math.round(Number(enrollment.amountPaid) * 100) / 100;

      // Never credit the same enrollment twice.
      const already = await tx.walletTransaction.findFirst({
        where: {
          referenceType: INSTANT_REFUND_REFERENCE_TYPE,
          referenceId: enrollment.id,
        },
        select: { id: true },
      });

      let credited = 0;

      if (!already && amount > 0) {
        await creditWalletInTx(tx, {
          parentId: enrollment.parentId,
          amount,
          reason,
          referenceType: INSTANT_REFUND_REFERENCE_TYPE,
          referenceId: enrollment.id,
        });
        credited = amount;
      }

      return { enrollment, amount: credited, parentId: enrollment.parentId };
    },
    { timeout: 15_000 },
  );

  if (result && result.amount > 0) {
    await notifyWalletCredited(result.parentId, result.amount, reason);
  }

  return result;
}
