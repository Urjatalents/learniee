import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import {
  addDays,
  calendarDateToDate,
  platformWallClockToUtc,
  todayInPlatformTz,
  weekdayOf,
} from "@/lib/platformTime";
import {
  SlotConflictError,
  assertGroupSlotFree,
  assertSlotFree,
  findSlotConflict,
  lockTeacherSlots,
} from "@/features/shared/server/bookingHold.service";
import { loadTeacherFreeTime } from "@/features/shared/server/teacherFreeTime.service";
import {
  AvailabilityError,
  replaceTeacherAvailability,
} from "@/features/shared/server/teacherAvailability.service";
import { assertDemoTimeFree } from "@/features/parent/server/demoCoupon/booking";
import { resetDb } from "../helpers/db";

let seq = 0;
const next = () => `${Date.now()}${++seq}`;
const dayDate = (n: number) => calendarDateToDate(addDays(todayInPlatformTz(), n));

beforeEach(async () => {
  await resetDb();
});

async function makeTeacher(windows: { day: number; start: string; end: string }[]) {
  const s = next();
  const teacher = await prisma.teacher.create({
    data: { cognitoId: `t-${s}`, email: `t-${s}@test.local`, firstName: "Tia", lastName: "Teacher", approvalStatus: "APPROVED" },
  });
  const course = await prisma.course.create({
    data: { teacherId: teacher.id, duration: "1 Hour", status: "APPROVED" },
  });
  await prisma.teacherAvailability.createMany({
    data: windows.map((w) => ({ teacherId: teacher.id, dayOfWeek: w.day, startTime: w.start, endTime: w.end })),
  });
  return { teacher, course };
}

async function makeParent() {
  const s = next();
  const parent = await prisma.parentProfile.create({
    data: { cognitoSub: `p-${s}`, firstName: "Pat", lastName: "Parent", phone: "9000000000", email: `p-${s}@test.local` },
  });
  const student = await prisma.student.create({
    data: { parentId: parent.id, firstName: "Sam", lastName: "Student" },
  });
  return { parent, student };
}

interface BookingOptions {
  status?: "ACTIVE" | "REJECTED" | "CANCELLED" | "COMPLETED" | "LAPSED" | "PENDING_ADMIN_APPROVAL";
  days: number[];
  time: string;
  lengthMinutes?: number;
  /** Days from today that each cycle ends (negative = already ended). One entry per cycle. */
  cycleEnds?: number[];
}

async function book(
  teacher: { id: string },
  course: { id: string },
  opts: BookingOptions,
  client: typeof prisma | Parameters<Parameters<typeof prisma.$transaction>[0]>[0] = prisma,
) {
  const { parent, student } = await makeParent();
  const s = next();
  const ends = opts.cycleEnds ?? [20];

  const enrollment = await client.enrollment.create({
    data: {
      studentId: student.id,
      parentId: parent.id,
      teacherId: teacher.id,
      courseId: course.id,
      sessionsPerMonth: 4,
      ratePerSession: 500,
      monthlyRate: 2000,
      totalAmount: 2000,
      cycleStartDate: dayDate(ends[0] - 29),
      dueDate: dayDate(ends[ends.length - 1] + 1),
      amountPaid: 2000,
      razorpayOrderId: `order_${s}`,
      razorpayPaymentId: `pay_${s}`,
      status: opts.status ?? "ACTIVE",
      isLegacy: false,
      scheduleDays: opts.days,
      scheduleTime: opts.time,
      sessionLengthMinutes: opts.lengthMinutes ?? 60,
    },
  });

  for (let i = 0; i < ends.length; i++) {
    await client.enrollmentCycle.create({
      data: {
        enrollmentId: enrollment.id,
        cycleNumber: i + 1,
        startDate: dayDate(ends[i] - 29),
        endDate: dayDate(ends[i]),
        sessionCount: 4,
        ratePerSession: 500,
        price: 2000,
      },
    });
  }

  return enrollment;
}

const MONDAY = 1;

describe("free time", () => {
  it("is the window minus the booked class, length included", async () => {
    const { teacher, course } = await makeTeacher([{ day: MONDAY, start: "16:00", end: "20:00" }]);
    await book(teacher, course, { days: [MONDAY], time: "16:00", lengthMinutes: 90 });

    const { slots } = await loadTeacherFreeTime(teacher.id);

    expect(slots).toEqual([{ dayOfWeek: MONDAY, startTime: "17:30", endTime: "20:00" }]);
  });
});

describe("one slot, one parent", () => {
  it("refuses a second parent for the same slot", async () => {
    const { teacher, course } = await makeTeacher([{ day: MONDAY, start: "16:00", end: "20:00" }]);
    await book(teacher, course, { days: [MONDAY], time: "17:00" });

    await expect(
      assertSlotFree(prisma, {
        teacherId: teacher.id,
        courseId: course.id,
        scheduleDays: [MONDAY],
        scheduleTime: "17:30",
        lengthMinutes: 60,
      }),
    ).rejects.toBeInstanceOf(SlotConflictError);
  });

  it("lets a parent take the time next to a booked class", async () => {
    const { teacher, course } = await makeTeacher([{ day: MONDAY, start: "16:00", end: "20:00" }]);
    await book(teacher, course, { days: [MONDAY], time: "17:00" });

    const days = await findSlotConflict(prisma, {
      teacherId: teacher.id,
      courseId: course.id,
      scheduleDays: [MONDAY],
      scheduleTime: "18:00",
      lengthMinutes: 60,
    });

    expect(days).toEqual([]);
  });

  it("lets only one of two parents win when both book at the same moment", async () => {
    const { teacher, course } = await makeTeacher([{ day: MONDAY, start: "16:00", end: "20:00" }]);

    const attempt = () =>
      prisma.$transaction(async (tx) => {
        await lockTeacherSlots(tx, teacher.id);
        await assertSlotFree(tx, {
          teacherId: teacher.id,
          courseId: course.id,
          scheduleDays: [MONDAY],
          scheduleTime: "17:00",
          lengthMinutes: 60,
        });
        await book(teacher, course, { days: [MONDAY], time: "17:00" }, tx);
      });

    const results = await Promise.allSettled([attempt(), attempt()]);

    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);

    const failed = results.find((r) => r.status === "rejected") as PromiseRejectedResult;
    expect(failed.reason).toBeInstanceOf(SlotConflictError);
    expect(await prisma.enrollment.count({ where: { teacherId: teacher.id } })).toBe(1);
  });
});

describe("releasing the slot", () => {
  const clashes = (teacherId: string, courseId: string) =>
    findSlotConflict(prisma, {
      teacherId,
      courseId,
      scheduleDays: [MONDAY],
      scheduleTime: "17:00",
      lengthMinutes: 60,
    });

  it.each(["REJECTED", "CANCELLED", "COMPLETED", "LAPSED"] as const)(
    "a %s enrollment frees its slot",
    async (status) => {
      const { teacher, course } = await makeTeacher([{ day: MONDAY, start: "16:00", end: "20:00" }]);
      await book(teacher, course, { days: [MONDAY], time: "17:00", status });

      expect(await clashes(teacher.id, course.id)).toEqual([]);
      expect((await loadTeacherFreeTime(teacher.id)).slots).toEqual([
        { dayOfWeek: MONDAY, startTime: "16:00", endTime: "20:00" },
      ]);
    },
  );

  it("an enrollment waiting for approval holds the slot", async () => {
    const { teacher, course } = await makeTeacher([{ day: MONDAY, start: "16:00", end: "20:00" }]);
    await book(teacher, course, { days: [MONDAY], time: "17:00", status: "PENDING_ADMIN_APPROVAL" });

    expect(await clashes(teacher.id, course.id)).toEqual([MONDAY]);
  });

  it("a fully refunded enrollment (ended COMPLETED) frees its slot", async () => {
    const { teacher, course } = await makeTeacher([{ day: MONDAY, start: "16:00", end: "20:00" }]);
    const e = await book(teacher, course, { days: [MONDAY], time: "17:00" });

    expect(await clashes(teacher.id, course.id)).toEqual([MONDAY]);

    await prisma.enrollment.update({ where: { id: e.id }, data: { status: "COMPLETED" } });

    expect(await clashes(teacher.id, course.id)).toEqual([]);
  });
});

describe("hold length and renewal", () => {
  const clashes = (teacherId: string, courseId: string) =>
    findSlotConflict(prisma, {
      teacherId,
      courseId,
      scheduleDays: [MONDAY],
      scheduleTime: "17:00",
      lengthMinutes: 60,
    });

  it("still holds 14 days after the cycle ended", async () => {
    const { teacher, course } = await makeTeacher([{ day: MONDAY, start: "16:00", end: "20:00" }]);
    await book(teacher, course, { days: [MONDAY], time: "17:00", cycleEnds: [-14] });

    expect(await clashes(teacher.id, course.id)).toEqual([MONDAY]);
  });

  it("is released 16 days after the cycle ended", async () => {
    const { teacher, course } = await makeTeacher([{ day: MONDAY, start: "16:00", end: "20:00" }]);
    await book(teacher, course, { days: [MONDAY], time: "17:00", cycleEnds: [-16] });

    expect(await clashes(teacher.id, course.id)).toEqual([]);
  });

  it("carries on through a renewal", async () => {
    const { teacher, course } = await makeTeacher([{ day: MONDAY, start: "16:00", end: "20:00" }]);
    // Cycle 1 ended long ago, cycle 2 (the renewal) is still running.
    await book(teacher, course, { days: [MONDAY], time: "17:00", cycleEnds: [-40, 10] });

    expect(await clashes(teacher.id, course.id)).toEqual([MONDAY]);
  });

  it("is released when nobody renewed and the 15 days have passed", async () => {
    const { teacher, course } = await makeTeacher([{ day: MONDAY, start: "16:00", end: "20:00" }]);
    await book(teacher, course, { days: [MONDAY], time: "17:00", cycleEnds: [-40] });

    expect(await clashes(teacher.id, course.id)).toEqual([]);
  });
});

describe("teacher edits availability", () => {
  const slot = (start: string, end: string) => ({ dayOfWeek: MONDAY, startTime: start, endTime: end });

  it("cannot remove a booked slot", async () => {
    const { teacher, course } = await makeTeacher([{ day: MONDAY, start: "16:00", end: "20:00" }]);
    await book(teacher, course, { days: [MONDAY], time: "17:00" });

    await expect(replaceTeacherAvailability(teacher.id, [slot("18:00", "20:00")])).rejects.toMatchObject({
      name: "AvailabilityError",
      status: 409,
      code: "SLOT_IN_USE",
    });

    expect(await prisma.teacherAvailability.count({ where: { teacherId: teacher.id } })).toBe(1);
    const row = await prisma.teacherAvailability.findFirstOrThrow({ where: { teacherId: teacher.id } });
    expect(row.startTime).toBe("16:00");
  });

  it("can change time that holds no booking", async () => {
    const { teacher, course } = await makeTeacher([{ day: MONDAY, start: "16:00", end: "20:00" }]);
    await book(teacher, course, { days: [MONDAY], time: "17:00" });

    await replaceTeacherAvailability(teacher.id, [slot("16:30", "19:00")]);

    const row = await prisma.teacherAvailability.findFirstOrThrow({ where: { teacherId: teacher.id } });
    expect([row.startTime, row.endTime]).toEqual(["16:30", "19:00"]);
  });

  it("can remove the slot once the booking is released", async () => {
    const { teacher, course } = await makeTeacher([{ day: MONDAY, start: "16:00", end: "20:00" }]);
    const e = await book(teacher, course, { days: [MONDAY], time: "17:00" });
    await prisma.enrollment.update({ where: { id: e.id }, data: { status: "CANCELLED" } });

    await expect(replaceTeacherAvailability(teacher.id, [slot("18:00", "20:00")])).resolves.toBeTruthy();
  });

  it("raises AvailabilityError, not a plain error", async () => {
    const { teacher, course } = await makeTeacher([{ day: MONDAY, start: "16:00", end: "20:00" }]);
    await book(teacher, course, { days: [MONDAY], time: "17:00" });

    await expect(replaceTeacherAvailability(teacher.id, [])).rejects.toBeInstanceOf(AvailabilityError);
  });
});

describe("demos use free time only", () => {
  // Same weekday as today, one week on — always in the future.
  const date = addDays(todayInPlatformTz(), 7);
  const day = weekdayOf(date);
  const at = (time: string) => platformWallClockToUtc(date, time);

  it("accepts a free time", async () => {
    const { teacher } = await makeTeacher([{ day, start: "14:00", end: "20:00" }]);

    await expect(assertDemoTimeFree(teacher.id, at("16:00"))).resolves.toBeUndefined();
  });

  it("refuses a time held by an enrollment", async () => {
    const { teacher, course } = await makeTeacher([{ day, start: "14:00", end: "20:00" }]);
    await book(teacher, course, { days: [day], time: "14:00" });

    await expect(assertDemoTimeFree(teacher.id, at("14:00"))).rejects.toMatchObject({ status: 409 });
    await expect(assertDemoTimeFree(teacher.id, at("15:00"))).resolves.toBeUndefined();
  });

  it("refuses a time outside the teacher's windows", async () => {
    const { teacher } = await makeTeacher([{ day, start: "14:00", end: "20:00" }]);

    await expect(assertDemoTimeFree(teacher.id, at("21:00"))).rejects.toMatchObject({ status: 409 });
  });

  it("refuses a time that overlaps another confirmed demo", async () => {
    const { teacher, course } = await makeTeacher([{ day, start: "14:00", end: "20:00" }]);
    const { parent, student } = await makeParent();
    const coupon = await prisma.demoCoupon.create({ data: { parentId: parent.id } });

    await prisma.demoBooking.create({
      data: {
        demoCouponId: coupon.id,
        parentId: parent.id,
        studentId: student.id,
        teacherId: teacher.id,
        courseId: course.id,
        subject: "Maths",
        status: "CONFIRMED",
        scheduledAt: at("16:00"),
      },
    });

    await expect(assertDemoTimeFree(teacher.id, at("16:30"))).rejects.toMatchObject({ status: 409 });
    await expect(assertDemoTimeFree(teacher.id, at("17:00"))).resolves.toBeUndefined();
  });
});

describe("groups use free time only", () => {
  const makeGroup = (
    teacherId: string,
    day: number,
    time: string,
    status: "UNDER_REVIEW" | "APPROVED" | "REJECTED" = "UNDER_REVIEW",
  ) =>
    prisma.course.create({
      data: {
        teacherId,
        type: "Group",
        duration: "1 Hour",
        status,
        groupDays: [day],
        groupTime: time,
        groupKind: "RECURRING",
        groupMaxStudents: 5,
      },
    });

  it("a listed group holds its time, even while in review", async () => {
    const { teacher } = await makeTeacher([{ day: MONDAY, start: "16:00", end: "20:00" }]);
    await makeGroup(teacher.id, MONDAY, "18:00");

    expect((await loadTeacherFreeTime(teacher.id)).slots).toEqual([
      { dayOfWeek: MONDAY, startTime: "16:00", endTime: "18:00" },
      { dayOfWeek: MONDAY, startTime: "19:00", endTime: "20:00" },
    ]);
  });

  it("a rejected group releases its time", async () => {
    const { teacher } = await makeTeacher([{ day: MONDAY, start: "16:00", end: "20:00" }]);
    await makeGroup(teacher.id, MONDAY, "18:00", "REJECTED");

    expect((await loadTeacherFreeTime(teacher.id)).slots).toEqual([
      { dayOfWeek: MONDAY, startTime: "16:00", endTime: "20:00" },
    ]);
  });

  it("a new group cannot sit on a held booking", async () => {
    const { teacher, course } = await makeTeacher([{ day: MONDAY, start: "16:00", end: "20:00" }]);
    await book(teacher, course, { days: [MONDAY], time: "17:00" });

    await expect(
      assertGroupSlotFree(prisma, { teacherId: teacher.id, days: [MONDAY], time: "17:30", lengthMinutes: 60 }),
    ).rejects.toBeInstanceOf(SlotConflictError);

    await expect(
      assertGroupSlotFree(prisma, { teacherId: teacher.id, days: [MONDAY], time: "18:00", lengthMinutes: 60 }),
    ).resolves.toBeUndefined();
  });

  it("a new group cannot sit on another group", async () => {
    const { teacher } = await makeTeacher([{ day: MONDAY, start: "16:00", end: "20:00" }]);
    await makeGroup(teacher.id, MONDAY, "18:00");

    await expect(
      assertGroupSlotFree(prisma, { teacherId: teacher.id, days: [MONDAY], time: "18:30", lengthMinutes: 60 }),
    ).rejects.toBeInstanceOf(SlotConflictError);
  });

  it("a new group cannot sit on a confirmed demo", async () => {
    const date = addDays(todayInPlatformTz(), 7);
    const day = weekdayOf(date);
    const { teacher, course } = await makeTeacher([{ day, start: "14:00", end: "20:00" }]);
    const { parent, student } = await makeParent();
    const coupon = await prisma.demoCoupon.create({ data: { parentId: parent.id } });

    await prisma.demoBooking.create({
      data: {
        demoCouponId: coupon.id,
        parentId: parent.id,
        studentId: student.id,
        teacherId: teacher.id,
        courseId: course.id,
        subject: "Maths",
        status: "CONFIRMED",
        scheduledAt: platformWallClockToUtc(date, "16:00"),
      },
    });

    await expect(
      assertGroupSlotFree(prisma, { teacherId: teacher.id, days: [day], time: "16:30", lengthMinutes: 60 }),
    ).rejects.toBeInstanceOf(SlotConflictError);
  });

  it("students of a group do not hold extra time of their own", async () => {
    const { teacher } = await makeTeacher([{ day: MONDAY, start: "16:00", end: "20:00" }]);
    const group = await makeGroup(teacher.id, MONDAY, "18:00", "APPROVED");

    await book(teacher, group, { days: [MONDAY], time: "16:00" });
    await book(teacher, group, { days: [MONDAY], time: "16:00" });

    // Only the group's own 18:00 block is held; the students' rows add nothing.
    expect((await loadTeacherFreeTime(teacher.id)).slots).toEqual([
      { dayOfWeek: MONDAY, startTime: "16:00", endTime: "18:00" },
      { dayOfWeek: MONDAY, startTime: "19:00", endTime: "20:00" },
    ]);
  });
});
