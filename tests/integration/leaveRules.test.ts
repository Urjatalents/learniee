import { beforeEach, describe, expect, it } from "vitest";
import { applyApprovedLeaveToSessions } from "@/features/shared/server/leaveShift.service";
import { createLeaveRequest, respondToLeaveRequest } from "@/features/shared/server/leaveRequest.service";
import { createParentLeave, respondToParentLeave } from "@/features/shared/server/parentLeave.service";
import { resolveSession } from "@/features/shared/server/sessionResolve/resolve";
import { COUNTED_SESSION_STATUSES } from "@/features/shared/utils/sessionOutcome";
import { SESSION_POLICY } from "@/lib/platformConfig";
import {
  addDays,
  calendarDateToDate,
  dateToCalendarDate,
  platformWallClockToUtc,
  toDateKey,
  todayInPlatformTz,
  weekdayOf,
} from "@/lib/platformTime";
import { prisma } from "@/lib/prisma";
import { createSessionFixture, resetDb, seedTeacherAvailability } from "../helpers/db";

type Fixture = Awaited<ReturnType<typeof createSessionFixture>>;

const istDay = (n: number) => addDays(todayInPlatformTz(), n);
const istAt = (n: number, time: string) => platformWallClockToUtc(istDay(n), time);
const key = (n: number) => toDateKey(istDay(n));

beforeEach(async () => {
  await resetDb();
});

const getSession = (id: string) => prisma.classSession.findUniqueOrThrow({ where: { id } });

/** A weekly-plan class (no hand-picked dates) at 10:00 IST, three days from today. Teacher free 06:00-22:00. */
async function weeklyClass(): Promise<Fixture> {
  const f = await createSessionFixture({ startsAt: istAt(3, "10:00") });
  await seedTeacherAvailability(f.teacher.id);
  return f;
}

/** The same class, but the cycle uses hand-picked dates. */
async function handPickedClass(): Promise<Fixture> {
  const f = await weeklyClass();
  await prisma.enrollmentCycle.update({
    where: { id: f.cycle.id },
    data: { customDates: [3, 10, 17, 24].map((n) => calendarDateToDate(istDay(n))) },
  });
  return f;
}

/** A class that can never be placed again: the teacher is only free in the evening, the class is at 10:00. */
async function classWithNoFreeSlot(): Promise<Fixture> {
  const f = await createSessionFixture({ startsAt: istAt(3, "10:00") });
  await seedTeacherAvailability(f.teacher.id, { startTime: "18:00", endTime: "22:00" });
  return f;
}

/** A PENDING teacher leave on one day, saved straight in the database. */
function pendingLeave(teacherId: string, n: number) {
  return prisma.leaveRequest.create({
    data: {
      teacherId,
      startDate: calendarDateToDate(istDay(n)),
      endDate: calendarDateToDate(istDay(n)),
      reason: "Test leave",
      status: "PENDING",
    },
  });
}

/** An APPROVED teacher leave on one day, saved straight in the database. */
function approvedLeave(teacherId: string, n: number) {
  return prisma.leaveRequest.create({
    data: {
      teacherId,
      startDate: calendarDateToDate(istDay(n)),
      endDate: calendarDateToDate(istDay(n)),
      reason: "Test leave",
      status: "APPROVED",
    },
  });
}

const parentLeaveInput = (f: Fixture, from: number, to: number) => ({
  parentId: f.parent.id,
  studentId: f.student.id,
  startDate: key(from),
  endDate: key(to),
  reason: "Family trip",
});

/** Parent asks, then Admin approves: classes move only on approval. */
async function approvedParentLeave(f: Fixture) {
  const { leave } = await createParentLeave(parentLeaveInput(f, 3, 3));
  await respondToParentLeave({ leaveId: leave.id, decision: "APPROVE" });
  return leave;
}

/** Checks a class now sits in the first free week after the plan's last day, same weekday and time. */
async function expectMovedToEnd(f: Fixture) {
  const moved = await getSession(f.session.id);
  const cycle = await prisma.enrollmentCycle.findUniqueOrThrow({ where: { id: f.cycle.id } });
  const newDate = dateToCalendarDate(moved.scheduledDate);
  const deadline = addDays(dateToCalendarDate(cycle.startDate), SESSION_POLICY.completionWindowDays - 1);

  expect(moved.status).toBe("SCHEDULED");
  expect(toDateKey(newDate) > toDateKey(dateToCalendarDate(cycle.endDate))).toBe(true);
  expect(toDateKey(newDate) <= toDateKey(deadline)).toBe(true);
  expect(weekdayOf(newDate)).toBe(weekdayOf(istDay(3)));
  expect(moved.scheduledTime).toBe("10:00");
  expect(moved.startsAt!.getTime()).toBe(platformWallClockToUtc(newDate, "10:00").getTime());
  expect(moved.endsAt!.getTime() - moved.startsAt!.getTime()).toBe(60 * 60_000);
}

describe("teacher leave: 7-day cap", () => {
  it("a leave over 7 days is refused and nothing is saved", async () => {
    const f = await createSessionFixture({});

    await expect(
      createLeaveRequest({
        teacherId: f.teacher.id,
        startDate: key(2),
        endDate: key(2 + SESSION_POLICY.maxLeaveDays),
        reason: "Too long",
      }),
    ).rejects.toMatchObject({ status: 400, message: expect.stringContaining("at most") });

    expect(await prisma.leaveRequest.count()).toBe(0);
  });

  it("a leave of exactly 7 days is accepted", async () => {
    const f = await createSessionFixture({});

    const leave = await createLeaveRequest({
      teacherId: f.teacher.id,
      startDate: key(2),
      endDate: key(1 + SESSION_POLICY.maxLeaveDays),
      reason: "A week away",
    });

    expect(leave.status).toBe("PENDING");
  });
});

describe("teacher leave: classes that can't fit in 45 days", () => {
  it("the teacher can't request the leave while a class has no free slot", async () => {
    const f = await classWithNoFreeSlot();

    await expect(
      createLeaveRequest({ teacherId: f.teacher.id, startDate: key(3), endDate: key(3), reason: "Away" }),
    ).rejects.toMatchObject({ status: 409, code: "LEAVE_CLASSES_CANNOT_FIT" });

    expect(await prisma.leaveRequest.count()).toBe(0);
    expect((await getSession(f.session.id)).status).toBe("SCHEDULED");
  });

  it("Admin approval is blocked without an override and the request stays pending", async () => {
    const f = await classWithNoFreeSlot();
    const leave = await pendingLeave(f.teacher.id, 3);

    await expect(respondToLeaveRequest({ requestId: leave.id, decision: "APPROVE" })).rejects.toMatchObject({
      status: 409,
      code: "NEEDS_OVERRIDE",
    });

    expect((await prisma.leaveRequest.findUniqueOrThrow({ where: { id: leave.id } })).status).toBe("PENDING");
    expect((await getSession(f.session.id)).status).toBe("SCHEDULED");
  });

  it("an Admin override approves it: the class is excused, no strike, deadline extended", async () => {
    const f = await classWithNoFreeSlot();
    const leave = await pendingLeave(f.teacher.id, 3);

    const result = await respondToLeaveRequest({ requestId: leave.id, decision: "APPROVE", override: true });

    expect(result.status).toBe("APPROVED");
    expect(result.overrideUsed).toBe(true);

    const s = await getSession(f.session.id);
    expect(s.status).toBe("EXCUSED");
    expect(s.settledAt).not.toBeNull();
    expect(await prisma.teacherStrike.count({ where: { classSessionId: f.session.id } })).toBe(0);
    expect((await prisma.enrollmentCycle.findUniqueOrThrow({ where: { id: f.cycle.id } })).extendedDeadline).not.toBeNull();
  });

  it("when every class fits, approval needs no override", async () => {
    const f = await weeklyClass();
    const leave = await pendingLeave(f.teacher.id, 3);

    const result = await respondToLeaveRequest({ requestId: leave.id, decision: "APPROVE" });

    expect(result.status).toBe("APPROVED");
    expect(result.overrideUsed).toBe(false);
    expect((await getSession(f.session.id)).status).toBe("SCHEDULED");
  });
});

describe("teacher leave: weekly plan", () => {
  it("the class moves to the end of the plan, same weekday and time", async () => {
    const f = await weeklyClass();
    const leave = await approvedLeave(f.teacher.id, 3);

    expect(await applyApprovedLeaveToSessions(leave.id)).toEqual({ moved: 1, excused: 0, held: 0 });

    await expectMovedToEnd(f);
  });

  it("running it again moves nothing more", async () => {
    const f = await weeklyClass();
    const leave = await approvedLeave(f.teacher.id, 3);

    await applyApprovedLeaveToSessions(leave.id);
    const after = await getSession(f.session.id);

    expect(await applyApprovedLeaveToSessions(leave.id)).toEqual({ moved: 0, excused: 0, held: 0 });
    expect((await getSession(f.session.id)).startsAt!.getTime()).toBe(after.startsAt!.getTime());
  });
});

describe("teacher leave: hand-picked dates", () => {
  it("the class waits for the parent to pick a date", async () => {
    const f = await handPickedClass();
    const before = await getSession(f.session.id);
    const leave = await approvedLeave(f.teacher.id, 3);

    expect(await applyApprovedLeaveToSessions(leave.id)).toEqual({ moved: 0, excused: 0, held: 1 });

    const held = await getSession(f.session.id);
    expect(held.status).toBe("PENDING_RESCHEDULE");
    expect(held.heldForLeaveId).toBe(leave.id);
    expect(held.heldForLeaveAt).not.toBeNull();
    expect(held.scheduledDate.getTime()).toBe(before.scheduledDate.getTime());
    expect(held.startsAt!.getTime()).toBe(before.startsAt!.getTime());
    expect(await prisma.teacherStrike.count({ where: { classSessionId: f.session.id } })).toBe(0);
    expect(await prisma.classSession.count({ where: { makeupForSessionId: f.session.id } })).toBe(0);
  });
});

describe("parent leave follows the same rules", () => {
  it("a leave over 7 days is refused and nothing is saved", async () => {
    const f = await weeklyClass();

    await expect(createParentLeave(parentLeaveInput(f, 2, 2 + SESSION_POLICY.maxLeaveDays))).rejects.toMatchObject({
      status: 400,
      message: expect.stringContaining("at most"),
    });

    expect(await prisma.parentLeave.count()).toBe(0);
    expect((await getSession(f.session.id)).status).toBe("SCHEDULED");
  });

  it("a class that can't fit in 45 days blocks the leave: nothing is saved, nothing moves", async () => {
    const f = await classWithNoFreeSlot();
    const before = await getSession(f.session.id);

    await expect(createParentLeave(parentLeaveInput(f, 3, 3))).rejects.toMatchObject({ status: 409 });

    expect(await prisma.parentLeave.count()).toBe(0);
    const after = await getSession(f.session.id);
    expect(after.status).toBe("SCHEDULED");
    expect(after.startsAt!.getTime()).toBe(before.startsAt!.getTime());
  });

  it("weekly-plan classes move to the end at the same time", async () => {
    const f = await weeklyClass();

    await approvedParentLeave(f);

    await expectMovedToEnd(f);
  });

  it("hand-picked-date classes wait for the parent to pick dates", async () => {
    const f = await handPickedClass();

    const leave = await approvedParentLeave(f);

    const held = await getSession(f.session.id);
    expect(held.status).toBe("PENDING_RESCHEDULE");
    expect(held.heldForParentLeaveId).toBe(leave.id);
    expect(held.heldForLeaveId).toBeNull();
  });

  it("overlapping leaves for the same child are refused", async () => {
    const f = await weeklyClass();

    await createParentLeave(parentLeaveInput(f, 3, 4));

    await expect(createParentLeave(parentLeaveInput(f, 4, 5))).rejects.toMatchObject({ status: 409 });
    expect(await prisma.parentLeave.count()).toBe(1);
  });
});

describe("parent leave: group classes", () => {
  it("are not moved, are marked absent, and nothing is refunded", async () => {
    const f = await weeklyClass();
    await prisma.course.update({ where: { id: f.course.id }, data: { type: "Group" } });
    const before = await getSession(f.session.id);

    await approvedParentLeave(f);

    // Approved, but the group class stays exactly where it was.
    const untouched = await getSession(f.session.id);
    expect(untouched.status).toBe("SCHEDULED");
    expect(untouched.scheduledDate.getTime()).toBe(before.scheduledDate.getTime());
    expect(untouched.startsAt!.getTime()).toBe(before.startsAt!.getTime());
    expect(untouched.heldForParentLeaveId).toBeNull();

    // The student is away: the teacher runs the class, the student never joins.
    await prisma.classSession.update({
      where: { id: f.session.id },
      data: { teacherStartedAt: before.startsAt, teacherEndedAt: new Date(before.startsAt!.getTime() + 15 * 60_000) },
    });
    await resolveSession(f.session.id);

    const absent = await getSession(f.session.id);
    expect(absent.status).toBe("STUDENT_NO_SHOW");
    expect(COUNTED_SESSION_STATUSES).toContain(absent.status);
    expect(absent.heldForLeaveAt).toBeNull();
    expect(await prisma.classSession.count({ where: { makeupForSessionId: f.session.id } })).toBe(0);

    // No refund of any kind.
    expect(await prisma.refundRequest.count({ where: { parentId: f.parent.id } })).toBe(0);
    const wallet = await prisma.wallet.findUnique({
      where: { parentId: f.parent.id },
      include: { transactions: true },
    });
    expect(wallet?.transactions ?? []).toHaveLength(0);
  });
});

