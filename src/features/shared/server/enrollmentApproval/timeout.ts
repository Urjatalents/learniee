import "server-only";

import { notifyEnrollmentTimedOut } from "@/features/shared/server/notificationTriggers.service";
import { ENROLLMENT_APPROVAL_POLICY } from "@/lib/platformConfig";
import { prisma } from "@/lib/prisma";
import { EnrollmentStatus } from "@prisma/client";
import { cycleStartHasPassed } from "./base";
import { refundEnrollmentToWallet } from "./instantRefund";

/**
 * Timeout sweep for paid enrollments that are still waiting for approval.
 * An enrollment times out (and is refunded to the Wallet in full) when:
 *   - its cycle's start date has already passed (cycle model; approvals are
 *     blocked until it is revised), in any waiting status; or
 *   - it has waited on the Teacher, or on the Parent's reconfirmation, for
 *     `ENROLLMENT_APPROVAL_POLICY.timeoutDays` since its last update.
 * Idempotent: the refund claims the status, so a repeat run does nothing.
 */

const WAITING: EnrollmentStatus[] = [
  EnrollmentStatus.PENDING_TEACHER_APPROVAL,
  EnrollmentStatus.PENDING_PARENT_RECONFIRMATION,
  EnrollmentStatus.PENDING_ADMIN_APPROVAL,
];

const USER_SIDE: EnrollmentStatus[] = [
  EnrollmentStatus.PENDING_TEACHER_APPROVAL,
  EnrollmentStatus.PENDING_PARENT_RECONFIRMATION,
];

export interface EnrollmentTimeoutResult {
  checked: number;
  refunded: number;
  enrollmentIds: string[];
}

export async function runEnrollmentApprovalTimeout(
  now: Date = new Date(),
): Promise<EnrollmentTimeoutResult> {
  const candidates = await prisma.enrollment.findMany({
    where: { status: { in: WAITING } },
    select: { id: true, status: true, isLegacy: true, cycleStartDate: true, updatedAt: true },
  });

  const limitMs = ENROLLMENT_APPROVAL_POLICY.timeoutDays * 24 * 60 * 60 * 1000;
  const enrollmentIds: string[] = [];

  for (const e of candidates) {
    try {
      const startPassed = !e.isLegacy && cycleStartHasPassed(e);
      const stale = USER_SIDE.includes(e.status) && now.getTime() - e.updatedAt.getTime() >= limitMs;

      if (!startPassed && !stale) {
        continue;
      }

      const refund = await refundEnrollmentToWallet({
        enrollmentId: e.id,
        trigger: "TIMEOUT",
        allowedStatuses: [e.status],
      });

      if (!refund) {
        continue;
      }

      enrollmentIds.push(e.id);
      await notifyEnrollmentTimedOut(e.id, refund.amount);
    } catch (err) {
      // One bad row must never stop the sweep.
      console.error(`Enrollment approval timeout failed for ${e.id}:`, err);
    }
  }

  return { checked: candidates.length, refunded: enrollmentIds.length, enrollmentIds };
}
