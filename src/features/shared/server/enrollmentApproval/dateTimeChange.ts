import "server-only";

import {
  notifyEnrollmentChangeDiscussion,
  notifyEnrollmentChangeExpired,
} from "@/features/shared/server/notificationTriggers.service";
import { ENROLLMENT_CHANGE_POLICY } from "@/lib/platformConfig";
import { prisma } from "@/lib/prisma";
import { EnrollmentStatus, type Enrollment } from "@prisma/client";
import {
  EnrollmentApprovalError,
  assertScheduleChangeAllowed,
  cycleStartHasPassed,
  loadOwnedByTeacher,
} from "./base";
import { refundEnrollmentToWallet } from "./instantRefund";

/**
 * Date/time change flow (Dec 2026):
 *
 *   Teacher "Discuss a change"  -> chat opens, Parent is notified, Teacher has 48 h
 *   Teacher submits ONE new date + time (inside their availability)
 *                               -> Parent has 48 h to Accept or Decline
 *   Parent Accept               -> Admin, with a "Date/time changed" badge (old vs new)
 *   Parent Decline / 48 h passed on either side
 *                               -> CANCELLED + instant full Wallet refund
 *
 * The 48 h limits live in `ENROLLMENT_CHANGE_POLICY`; `timeout.ts` sweeps them.
 */

const HOUR_MS = 60 * 60 * 1000;

/** Statuses in which the Teacher may open a discussion (same as "can revise"). */
export const TEACHER_CHANGE_STATUSES: EnrollmentStatus[] = [
  EnrollmentStatus.PENDING_TEACHER_APPROVAL,
  EnrollmentStatus.PENDING_ADMIN_APPROVAL,
];

export function teacherChangeDeadline(
  e: Pick<Enrollment, "changeDiscussionStartedAt">,
): Date | null {
  return e.changeDiscussionStartedAt
    ? new Date(e.changeDiscussionStartedAt.getTime() + ENROLLMENT_CHANGE_POLICY.teacherHours * HOUR_MS)
    : null;
}

export function parentChangeDeadline(e: Pick<Enrollment, "changeProposedAt">): Date | null {
  return e.changeProposedAt
    ? new Date(e.changeProposedAt.getTime() + ENROLLMENT_CHANGE_POLICY.parentHours * HOUR_MS)
    : null;
}

/** Cancels and refunds an enrollment whose 48 h change window ran out. Returns false if someone got there first. */
export async function expireEnrollmentChange(
  enrollmentId: string,
  side: "TEACHER" | "PARENT",
): Promise<boolean> {
  const refund = await refundEnrollmentToWallet(
    side === "TEACHER"
      ? {
          enrollmentId,
          trigger: "TIMEOUT",
          allowedStatuses: TEACHER_CHANGE_STATUSES,
          onlyIf: { changeDiscussionStartedAt: { not: null } },
        }
      : {
          enrollmentId,
          trigger: "TIMEOUT",
          allowedStatuses: [EnrollmentStatus.PENDING_PARENT_RECONFIRMATION],
        },
  );

  if (!refund) {
    return false;
  }

  await notifyEnrollmentChangeExpired(enrollmentId, refund.amount, side);

  return true;
}

/** Refuses (and cancels + refunds) when the Teacher's 48 h to submit has already passed. */
export async function assertTeacherWindowOpen(enrollment: Enrollment) {
  const deadline = teacherChangeDeadline(enrollment);

  if (deadline && deadline.getTime() <= Date.now()) {
    await expireEnrollmentChange(enrollment.id, "TEACHER");

    throw new EnrollmentApprovalError(
      "The 48 hours to send a new date and time have passed. The enrollment was cancelled and the parent refunded.",
      409,
    );
  }
}

/** Refuses (and cancels + refunds) when the Parent's 48 h to answer has already passed. */
export async function assertParentWindowOpen(enrollment: Enrollment) {
  const deadline = parentChangeDeadline(enrollment);

  if (deadline && deadline.getTime() <= Date.now()) {
    await expireEnrollmentChange(enrollment.id, "PARENT");

    throw new EnrollmentApprovalError(
      "The 48 hours to answer have passed. The enrollment was cancelled and refunded to your wallet.",
      409,
    );
  }
}

/**
 * Teacher taps "Discuss a change". Opens the 48 h clock (once — tapping again
 * does not restart it) and tells the Parent to check the chat.
 */
export async function teacherStartChangeDiscussion(enrollmentId: string, teacherId: string) {
  const enrollment = await loadOwnedByTeacher(enrollmentId, teacherId);

  await assertScheduleChangeAllowed(enrollment.courseId);

  const startPassed = !enrollment.isLegacy && cycleStartHasPassed(enrollment);
  const canDiscuss =
    enrollment.status === EnrollmentStatus.PENDING_TEACHER_APPROVAL ||
    (enrollment.status === EnrollmentStatus.PENDING_ADMIN_APPROVAL && startPassed);

  if (!canDiscuss) {
    throw new EnrollmentApprovalError(
      "This enrollment isn't waiting on your review anymore.",
      409,
    );
  }

  if (enrollment.changeDiscussionStartedAt) {
    await assertTeacherWindowOpen(enrollment);

    return enrollment;
  }

  const claimed = await prisma.enrollment.updateMany({
    where: {
      id: enrollmentId,
      status: enrollment.status,
      changeDiscussionStartedAt: null,
    },
    data: { changeDiscussionStartedAt: new Date() },
  });

  if (claimed.count === 0) {
    throw new EnrollmentApprovalError(
      "This enrollment isn't waiting on your review anymore.",
      409,
    );
  }

  await notifyEnrollmentChangeDiscussion(enrollmentId);

  return prisma.enrollment.findUniqueOrThrow({ where: { id: enrollmentId } });
}
