import type { Enrollment, Prisma } from "@prisma/client";
import { SlotConflictError, assertSlotFree } from "@/features/shared/server/bookingHold.service";
import type { prisma } from "@/lib/prisma";
import { getTeacherAvailability } from "@/features/shared/server/teacherAvailability.service";
import { daysOutsideAvailability } from "@/features/shared/utils/availability";
import { WEEKDAY_LABELS_FULL } from "@/features/shared/utils/weekdays";
import { EnrollmentApprovalError } from "./base";

/** Refuses a Teacher's proposed schedule that falls outside their own weekly availability. */
export async function assertProposalFitsAvailability(
  teacherId: string,
  scheduleDays: number[],
  scheduleTime: string,
  lengthMinutes: number,
) {
  const slots = await getTeacherAvailability(teacherId);

  if (slots.length === 0) {
    throw new EnrollmentApprovalError(
      "Set your weekly availability in Calendar before proposing a change.",
      409,
    );
  }

  const outside = daysOutsideAvailability(slots, scheduleDays, scheduleTime, lengthMinutes);

  if (outside.length > 0) {
    const names = outside.map((d) => WEEKDAY_LABELS_FULL[d]).join(", ");

    throw new EnrollmentApprovalError(
      `That time is outside your availability on ${names}. Pick days and a time inside your available timings.`,
      409,
    );
  }
}

/**
 * Approval re-check (Patch 2): the enrollment's weekly slot must not be held by
 * another booking that beats it — one that is already approved/active, or that
 * was paid for earlier. Run it inside a transaction that has called
 * `lockTeacherSlots`, so a second approval can't slip past at the same moment.
 * A group class is skipped (students share its slot).
 */
export async function assertEnrollmentSlotClear(
  db: Prisma.TransactionClient | typeof prisma,
  enrollment: Pick<
    Enrollment,
    "id" | "teacherId" | "courseId" | "scheduleDays" | "scheduleTime" | "sessionLengthMinutes" | "createdAt"
  >,
) {
  try {
    await assertSlotFree(db, {
      teacherId: enrollment.teacherId,
      courseId: enrollment.courseId,
      scheduleDays: enrollment.scheduleDays,
      scheduleTime: enrollment.scheduleTime,
      lengthMinutes: enrollment.sessionLengthMinutes,
      excludeEnrollmentId: enrollment.id,
      onlyBeating: { id: enrollment.id, createdAt: enrollment.createdAt },
    });
  } catch (err) {
    if (err instanceof SlotConflictError) {
      throw new EnrollmentApprovalError(
        `${err.message} The teacher can reject this enrollment (the parent is refunded to their Wallet instantly) or propose a different time.`,
        409,
      );
    }

    throw err;
  }
}
