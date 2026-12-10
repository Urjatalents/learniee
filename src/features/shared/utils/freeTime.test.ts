import { describe, expect, it } from "vitest";
import {
  freeStartTimes,
  heldTimesRemoved,
  subtractWeeklyBusy,
  type WeeklyBusyBlock,
} from "@/features/shared/utils/freeTime";
import {
  BOOKING_HOLD_GRACE_DAYS,
  HOLDING_ENROLLMENT_STATUSES,
  slotConflictDays,
} from "@/features/shared/utils/bookingHold";
import type { AvailabilitySlot } from "@/features/shared/utils/availability";

const window = (dayOfWeek: number, startTime: string, endTime: string): AvailabilitySlot => ({
  dayOfWeek,
  startTime,
  endTime,
});

describe("free time", () => {
  it("takes the class length out of the window", () => {
    const blocks: WeeklyBusyBlock[] = [{ days: [1], startTime: "16:00", lengthMinutes: 60 }];

    expect(subtractWeeklyBusy([window(1, "16:00", "20:00")], blocks)).toEqual([
      window(1, "17:00", "20:00"),
    ]);
  });

  it("counts a longer class as longer", () => {
    const blocks: WeeklyBusyBlock[] = [{ days: [1], startTime: "16:00", lengthMinutes: 90 }];

    expect(subtractWeeklyBusy([window(1, "16:00", "20:00")], blocks)).toEqual([
      window(1, "17:30", "20:00"),
    ]);
  });

  it("splits a window around a class in the middle", () => {
    const blocks: WeeklyBusyBlock[] = [{ days: [2], startTime: "17:00", lengthMinutes: 60 }];

    expect(subtractWeeklyBusy([window(2, "16:00", "20:00")], blocks)).toEqual([
      window(2, "16:00", "17:00"),
      window(2, "18:00", "20:00"),
    ]);
  });

  it("drops a leftover too short to hold a class", () => {
    const blocks: WeeklyBusyBlock[] = [{ days: [1], startTime: "16:00", lengthMinutes: 45 }];

    expect(subtractWeeklyBusy([window(1, "16:00", "16:59")], blocks)).toEqual([]);
  });

  it("only touches the booked weekday", () => {
    const blocks: WeeklyBusyBlock[] = [{ days: [1], startTime: "16:00", lengthMinutes: 60 }];
    const slots = [window(1, "16:00", "18:00"), window(3, "16:00", "18:00")];

    expect(subtractWeeklyBusy(slots, blocks)).toEqual([
      window(1, "17:00", "18:00"),
      window(3, "16:00", "18:00"),
    ]);
  });

  it("offers only start times where the whole class fits", () => {
    const free = [window(1, "17:00", "19:00")];

    expect(freeStartTimes(free, 1, 60)).toEqual(["17:00", "17:30", "18:00"]);
    expect(freeStartTimes(free, 1, 90)).toEqual(["17:00", "17:30"]);
  });
});

describe("booking hold rules", () => {
  it("lasts 15 days after the cycle", () => {
    expect(BOOKING_HOLD_GRACE_DAYS).toBe(15);
  });

  it("releases rejected, cancelled, lapsed and completed enrollments", () => {
    for (const status of ["REJECTED", "CANCELLED", "LAPSED", "COMPLETED"]) {
      expect(HOLDING_ENROLLMENT_STATUSES as readonly string[]).not.toContain(status);
    }
    expect(HOLDING_ENROLLMENT_STATUSES as readonly string[]).toContain("ACTIVE");
  });

  it("finds clashing weekdays, class length included", () => {
    const held: WeeklyBusyBlock[] = [{ days: [1, 3], startTime: "16:00", lengthMinutes: 60 }];

    expect(slotConflictDays(held, { days: [1, 2, 3], startTime: "16:30", lengthMinutes: 60 })).toEqual([1, 3]);
    expect(slotConflictDays(held, { days: [1], startTime: "17:00", lengthMinutes: 60 })).toEqual([]);
    expect(slotConflictDays(held, { days: [1], startTime: "15:00", lengthMinutes: 90 })).toEqual([1]);
  });
});

describe("removing availability", () => {
  const blocks: WeeklyBusyBlock[] = [{ days: [1], startTime: "17:00", lengthMinutes: 60 }];

  it("blocks an edit that cuts a booked class out", () => {
    const removed = heldTimesRemoved(
      [window(1, "16:00", "20:00")],
      [window(1, "18:00", "20:00")],
      blocks,
    );

    expect(removed).toEqual([{ dayOfWeek: 1, startTime: "17:00", endTime: "18:00" }]);
  });

  it("allows an edit that keeps the booked class inside", () => {
    expect(
      heldTimesRemoved([window(1, "16:00", "20:00")], [window(1, "17:00", "19:00")], blocks),
    ).toEqual([]);
  });

  it("ignores a class that was never inside the old windows", () => {
    expect(heldTimesRemoved([window(1, "09:00", "12:00")], [window(1, "10:00", "12:00")], blocks)).toEqual([]);
  });
});
