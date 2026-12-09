import { timeToMinutes } from "@/features/shared/utils/availability";
import { busyRangesForDay, type WeeklyBusyBlock } from "@/features/shared/utils/freeTime";

/**
 * Booking hold (pure rules, no database).
 *
 * A booked student's weekly time is HELD from the moment they pay until their
 * latest cycle ends plus `BOOKING_HOLD_GRACE_DAYS`. A renewal adds a newer
 * cycle, so the hold simply carries on. It is released as soon as the
 * enrollment is rejected, cancelled, refunded in full, lapsed or completed.
 *
 * The hold is never stored: the server works it out from the enrollment's
 * status and cycles every time (see `bookingHold.service.ts`), so it cannot
 * drift out of step with them.
 */

/** Days a slot stays held after the last paid cycle ends (time to renew). */
export const BOOKING_HOLD_GRACE_DAYS = 15;

/** Enrollment statuses that hold their weekly slot. Everything else releases it. */
export const HOLDING_ENROLLMENT_STATUSES = [
  "PENDING_APPROVAL",
  "APPROVED",
  "ACTIVE",
  "PENDING_TEACHER_APPROVAL",
  "PENDING_PARENT_RECONFIRMATION",
  "PENDING_ADMIN_APPROVAL",
] as const;

/** Statuses that are already fully approved — they win a clash against a still-pending booking. */
export const SETTLED_HOLDING_STATUSES = ["APPROVED", "ACTIVE"] as const;

/**
 * Weekdays (0 = Sunday) on which `candidate` overlaps any held block.
 * Empty array = the slot is free.
 */
export function slotConflictDays(
  held: WeeklyBusyBlock[],
  candidate: WeeklyBusyBlock,
): number[] {
  const start = timeToMinutes(candidate.startTime);

  if (start == null || candidate.lengthMinutes <= 0) return [];

  const end = start + candidate.lengthMinutes;

  return [...new Set(candidate.days)]
    .filter((day) =>
      busyRangesForDay(held, day).some(([s, e]) => s < end && e > start),
    )
    .sort((a, b) => a - b);
}
