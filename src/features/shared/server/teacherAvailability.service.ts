import { prisma } from "@/lib/prisma";
import {
  loadHeldWeeklyBlocks,
  lockTeacherSlots,
} from "@/features/shared/server/bookingHold.service";
import { heldTimesRemoved, type HeldTime } from "@/features/shared/utils/freeTime";
import { WEEKDAY_LABELS_FULL } from "@/features/shared/utils/weekdays";
import { timeToMinutes } from "@/features/shared/utils/availability";
import {
  normalizeAvailability,
  type AvailabilitySlot,
} from "@/features/shared/utils/availability";

export class AvailabilityError extends Error {
  constructor(
    message: string,
    public status = 400,
    public code?: string,
  ) {
    super(message);
    this.name = "AvailabilityError";
  }
}

export async function getTeacherAvailability(
  teacherId: string,
): Promise<AvailabilitySlot[]> {
  const rows = await prisma.teacherAvailability.findMany({
    where: { teacherId },
    orderBy: [{ dayOfWeek: "asc" }, { startTime: "asc" }],
    select: { dayOfWeek: true, startTime: true, endTime: true },
  });

  return rows;
}

function clock(time: string): string {
  const m = timeToMinutes(time) ?? 0;
  const h24 = Math.floor(m / 60);
  const h = h24 % 12 === 0 ? 12 : h24 % 12;

  return `${h}:${String(m % 60).padStart(2, "0")} ${h24 < 12 ? "AM" : "PM"}`;
}

function heldTimesMessage(removed: HeldTime[]): string {
  const sorted = [...removed].sort(
    (a, b) => a.dayOfWeek - b.dayOfWeek || a.startTime.localeCompare(b.startTime),
  );
  const labels = sorted
    .slice(0, 3)
    .map((t) => `${WEEKDAY_LABELS_FULL[t.dayOfWeek]} ${clock(t.startTime)}–${clock(t.endTime)}`);
  const more = sorted.length > 3 ? ` and ${sorted.length - 3} more` : "";

  return (
    `You can't remove this time because a student is booked in it: ${labels.join(", ")}${more}. ` +
    "It can be removed once their classes have ended."
  );
}

/**
 * Replaces the Teacher's whole weekly pattern in one transaction.
 * Refuses (409 `SLOT_IN_USE`) if it would remove time a student is booked in.
 */
export async function replaceTeacherAvailability(
  teacherId: string,
  input: unknown,
): Promise<AvailabilitySlot[]> {
  const result = normalizeAvailability(input);

  if ("error" in result) {
    throw new AvailabilityError(result.error, 400);
  }

  await prisma.$transaction(async (tx) => {
    // Same lock as booking / approval, so no booking can slip in mid-edit.
    await lockTeacherSlots(tx, teacherId);

    const [current, held] = await Promise.all([
      tx.teacherAvailability.findMany({
        where: { teacherId },
        select: { dayOfWeek: true, startTime: true, endTime: true },
      }),
      loadHeldWeeklyBlocks(tx, teacherId),
    ]);

    const removed = heldTimesRemoved(current, result.slots, held);

    if (removed.length > 0) {
      throw new AvailabilityError(heldTimesMessage(removed), 409, "SLOT_IN_USE");
    }

    await tx.teacherAvailability.deleteMany({ where: { teacherId } });
    await tx.teacherAvailability.createMany({
      data: result.slots.map((s) => ({ teacherId, ...s })),
    });
  });

  return result.slots;
}

/** Throws unless the Teacher has set at least one slot (used by course creation). */
export async function assertTeacherHasAvailability(teacherId: string) {
  const count = await prisma.teacherAvailability.count({ where: { teacherId } });

  if (count === 0) {
    throw new AvailabilityError(
      "Set your weekly availability in Calendar before creating a course.",
      403,
      "AVAILABILITY_REQUIRED",
    );
  }
}
