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
