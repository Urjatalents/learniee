import "server-only";

import type { Prisma } from "@prisma/client";

import { loadSlotContext } from "@/features/shared/server/cycleSlots.service";
import { findNextFreeSlot, type FreeSlot } from "@/features/shared/utils/makeupSlots";
import {
  addDays,
  compareDates,
  todayInPlatformTz,
  weekdayOf,
  type CalendarDate,
} from "@/lib/platformTime";

/**
 * Patch 9: the slot for a class that moves to the END of a weekly plan —
 * the same weekday and time, in the first week after the plan's last day
 * where that time is free (teacher availability, other bookings, groups,
 * demos, classes and leave all checked).
 */

export interface EndOfPlanSlotInput {
  enrollmentId: string;
  teacherId: string;
  studentId: string;
  /** The date the class had: its weekday is kept. */
  originalDate: CalendarDate;
  /** "HH:mm", platform timezone: kept. */
  time: string;
  lengthMinutes: number;
  /** The slot must be later than this day (the plan's last day, or later). */
  after: CalendarDate;
  /** Last day allowed (inclusive). */
  deadline: CalendarDate;
  excludeSessionId?: string;
  /** A leave that counts even if it is not saved as APPROVED yet. */
  extraLeave?: { start: CalendarDate; end: CalendarDate };
  now: Date;
}

export async function findEndOfPlanSlot(
  tx: Prisma.TransactionClient,
  input: EndOfPlanSlotInput,
): Promise<FreeSlot | null> {
  const today = todayInPlatformTz(input.now);
  const dayAfter = addDays(input.after, 1);
  const earliest = compareDates(today, dayAfter) > 0 ? today : dayAfter;

  if (compareDates(earliest, input.deadline) > 0) return null;

  const context = await loadSlotContext(tx, {
    enrollmentId: input.enrollmentId,
    teacherId: input.teacherId,
    studentId: input.studentId,
    from: earliest,
    to: input.deadline,
    excludeSessionId: input.excludeSessionId,
    checkWindows: true,
    groupClassTime: input.time,
  });

  if (input.extraLeave) context.leaves = [...context.leaves, input.extraLeave];

  return findNextFreeSlot({
    now: input.now,
    earliest,
    deadline: input.deadline,
    scheduleDays: [weekdayOf(input.originalDate)],
    time: input.time,
    lengthMinutes: input.lengthMinutes,
    context,
  });
}
