import "server-only";

import { notifyEnrollmentTimedOut } from "@/features/shared/server/notificationTriggers.service";
import { ENROLLMENT_APPROVAL_POLICY } from "@/lib/platformConfig";
import { prisma } from "@/lib/prisma";
import { EnrollmentStatus } from "@prisma/client";
import { cycleStartHasPassed } from "./base";
import {
  TEACHER_CHANGE_STATUSES,
  expireEnrollmentChange,
  parentChangeDeadline,
  teacherChangeDeadline,
} from "./dateTimeChange";
import { refundEnrollmentToWallet } from "./instantRefund";

/**
 * Timeout sweep for paid enrollments that are still waiting for approval.
 * An enrollment times out (and is refunded to the Wallet in full) when:
 *   - its cycle's start date has already passed (cycle model; approvals are
 *     blocked until it is revised), in any waiting status; or
 *   - it has waited on the Teacher, or on the Parent's reconfirmation, for
 *     `ENROLLMENT_APPROVAL_POLICY.timeoutDays` since its last update.
 *
 * Date/time change (Dec 2026) adds two 48-hour limits, checked first and
 * swept every 15 minutes (`runEnrollmentChangeDeadlines`):
 *   - the Teacher opened "Discuss a change" and has not submitted a new
 *     date/time within `ENROLLMENT_CHANGE_POLICY.teacherHours`;
 *   - the Parent has not answered a proposal within `parentHours`.
 * While a Teacher's discussion is open, the "start date has passed" rule
 * below leaves the row alone (their 48 h limit applies instead).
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
  options: { onlyChangeDeadlines?: boolean } = {},
): Promise<EnrollmentTimeoutResult> {
  const candidates = await prisma.enrollment.findMany({
    where: { status: { in: WAITING } },
    select: {
      id: true,
      status: true,
      isLegacy: true,
      cycleStartDate: true,
      updatedAt: true,
      changeDiscussionStartedAt: true,
      changeProposedAt: true,
    },
  });

  const limitMs = ENROLLMENT_APPROVAL_POLICY.timeoutDays * 24 * 60 * 60 * 1000;
  const enrollmentIds: string[] = [];

  for (const e of candidates) {
    try {
      // 1) The 48-hour date/time change limits.
      const teacherDeadline = teacherChangeDeadline(e);
      const parentDeadline = parentChangeDeadline(e);

      if (
        teacherDeadline &&
        TEACHER_CHANGE_STATUSES.includes(e.status) &&
        teacherDeadline.getTime() <= now.getTime()
      ) {
        if (await expireEnrollmentChange(e.id, "TEACHER")) {
          enrollmentIds.push(e.id);
        }

        continue;
      }

      if (
        parentDeadline &&
        e.status === EnrollmentStatus.PENDING_PARENT_RECONFIRMATION &&
        parentDeadline.getTime() <= now.getTime()
      ) {
        if (await expireEnrollmentChange(e.id, "PARENT")) {
          enrollmentIds.push(e.id);
        }

        continue;
      }

      if (options.onlyChangeDeadlines) {
        continue;
      }

      // 2) Older rules. A change with its own 48 h clock is not also held to the 7-day one.
      const discussionOpen = !!e.changeDiscussionStartedAt && TEACHER_CHANGE_STATUSES.includes(e.status);
      const proposalOpen = !!parentDeadline && e.status === EnrollmentStatus.PENDING_PARENT_RECONFIRMATION;
      const startPassed = !e.isLegacy && !discussionOpen && cycleStartHasPassed(e);
      const stale =
        USER_SIDE.includes(e.status) &&
        !discussionOpen &&
        !proposalOpen &&
        now.getTime() - e.updatedAt.getTime() >= limitMs;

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

/** The 15-minute slot: only the 48-hour date/time change limits. */
export function runEnrollmentChangeDeadlines(now: Date = new Date()) {
  return runEnrollmentApprovalTimeout(now, { onlyChangeDeadlines: true });
}
