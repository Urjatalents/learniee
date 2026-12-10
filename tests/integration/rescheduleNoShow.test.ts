import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import { closeCycleIfDue } from "@/features/shared/server/cycleClose/close";
import { releaseClosedCyclePayout } from "@/features/shared/server/cycleClose/release";
import { lapseDueHeldClasses } from "@/features/shared/server/parentNoShow/nobodyShows";
import { pickNewDate } from "@/features/shared/server/parentNoShow/pickNewDate";
import { waiveParentStrike } from "@/features/shared/server/parentStrike.service";
import { loadRescheduleOptions } from "@/features/shared/server/rescheduleRequest/freeTime";
import { proposeReschedule } from "@/features/shared/server/rescheduleRequest/propose";
import { runSessionFollowUps } from "@/features/shared/server/sessionFollowUp.service";
import { resolveSession } from "@/features/shared/server/sessionResolve/resolve";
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

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const EVERY_DAY = [0, 1, 2, 3, 4, 5, 6];

type Fixture = Awaited<ReturnType<typeof createSessionFixture>>;

const uid = () => randomUUID().replace(/-/g, "").slice(0, 12);
const ago = (ms: number) => new Date(Date.now() - ms);
const istDay = (n: number) => addDays(todayInPlatformTz(), n);
const istAt = (n: number, time: string) => platformWallClockToUtc(istDay(n), time);
const utcMidnight = (d: Date) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));

beforeEach(async () => {
  await resetDb();
});

const getSession = (id: string) => prisma.classSession.findUniqueOrThrow({ where: { id } });

/** Adds one SCHEDULED class to a fixture's enrollment. */
async function addSession(
  f: Fixture,
  opts: { startsAt: Date; scheduledDate?: Date; time?: string; cycleId?: string; sessionNumber: number },
) {
  return prisma.classSession.create({
    data: {
      enrollmentId: f.enrollment.id,
      teacherId: f.teacher.id,
      studentId: f.student.id,
      parentId: f.parent.id,
      scheduledDate: opts.scheduledDate ?? utcMidnight(opts.startsAt),
      scheduledTime: opts.time ?? "10:00",
      status: "SCHEDULED",
      cycleId: opts.cycleId ?? f.cycle.id,
      sessionNumber: opts.sessionNumber,
      startsAt: opts.startsAt,
      endsAt: new Date(opts.startsAt.getTime() + HOUR),
      lengthMinutes: 60,
    },
  });
}

/** A class on an IST date `n` days from today. */
const addFutureSession = (f: Fixture, n: number, sessionNumber: number, time = "10:00") =>
  addSession(f, {
    startsAt: istAt(n, time),
    scheduledDate: calendarDateToDate(istDay(n)),
    time,
    sessionNumber,
  });

/** Another student of the same teacher, with an ACTIVE booking. `days: []` holds no weekly time. */
async function otherBooking(f: Fixture, days: number[], time: string) {
  const s = uid();
  const parent = await prisma.parentProfile.create({
    data: { cognitoSub: `p-${s}`, firstName: "Oli", lastName: "Other", phone: "9000000001", email: `p-${s}@test.local` },
  });
  const student = await prisma.student.create({
    data: { parentId: parent.id, firstName: "Ora", lastName: "Other" },
  });
  const start = calendarDateToDate(istDay(-5));
  const end = calendarDateToDate(istDay(24));
  const enrollment = await prisma.enrollment.create({
    data: {
      studentId: student.id,
      parentId: parent.id,
      teacherId: f.teacher.id,
      courseId: f.course.id,
      sessionsPerMonth: 4,
      ratePerSession: 500,
      monthlyRate: 2000,
      totalAmount: 2000,
      cycleStartDate: start,
      dueDate: calendarDateToDate(istDay(25)),
      amountPaid: 2000,
      razorpayOrderId: `order_${s}`,
      razorpayPaymentId: `pay_${s}`,
      status: "ACTIVE",
      isLegacy: false,
      scheduleDays: days,
      scheduleTime: time,
      sessionLengthMinutes: 60,
    },
  });
  await prisma.enrollmentCycle.create({
    data: {
      enrollmentId: enrollment.id,
      cycleNumber: 1,
      startDate: start,
      endDate: end,
      sessionCount: 4,
      ratePerSession: 500,
      price: 2000,
    },
  });
  return { parent, student, enrollment };
}

/** A one-off class of another student on the teacher's calendar. */
async function teacherBusy(f: Fixture, n: number, time: string) {
  const other = await otherBooking(f, [], time);
  const startsAt = istAt(n, time);
  await prisma.classSession.create({
    data: {
      enrollmentId: other.enrollment.id,
      teacherId: f.teacher.id,
      studentId: other.student.id,
      parentId: other.parent.id,
      scheduledDate: calendarDateToDate(istDay(n)),
      scheduledTime: time,
      status: "SCHEDULED",
      startsAt,
      endsAt: new Date(startsAt.getTime() + HOUR),
      lengthMinutes: 60,
    },
  });
}

/** Teacher started and ended, the student never joined. */
async function studentMisses(sessionId: string) {
  const s = await getSession(sessionId);
  const startsAt = s.startsAt as Date;
  await prisma.classSession.update({
    where: { id: sessionId },
    data: { teacherStartedAt: startsAt, teacherEndedAt: new Date(startsAt.getTime() + 15 * 60_000) },
  });
  return resolveSession(sessionId);
}

describe("only free times are offered", () => {
  it("reschedule: other bookings and classes are cut out of the teacher's windows", async () => {
    const f = await createSessionFixture({ startsAt: istAt(3, "16:00") });
    await seedTeacherAvailability(f.teacher.id, { startTime: "16:00", endTime: "20:00" });
    await otherBooking(f, EVERY_DAY, "17:00");
    await teacherBusy(f, 5, "19:00");

    const date = toDateKey(istDay(5));
    const options = await loadRescheduleOptions({
      sessionId: f.session.id,
      actorRole: "PARENT",
      actorId: f.parent.id,
      date,
    });
    expect(options.times).toEqual(["16:00", "18:00"]);

    const propose = (proposedTime: string) =>
      proposeReschedule({
        sessionId: f.session.id,
        actorRole: "PARENT",
        actorId: f.parent.id,
        proposedDate: date,
        proposedTime,
      });

    await expect(propose("17:00")).rejects.toThrow(/isn't free/i);
    expect((await propose("18:00")).status).toBe("PENDING_TEACHER_APPROVAL");
  });

  it("make-up: skips a time already taken and another student's weekly time", async () => {
    const f = await createSessionFixture({ startsAt: ago(2 * DAY) });
    await prisma.enrollment.update({ where: { id: f.enrollment.id }, data: { scheduleTime: "16:00" } });

    // The first day a 16:00 make-up could use (it needs 4 h notice).
    const now = new Date();
    const first = istAt(0, "16:00").getTime() - now.getTime() >= 4 * HOUR ? 0 : 1;

    await teacherBusy(f, first, "16:00");
    await otherBooking(f, [weekdayOf(istDay(first + 1))], "16:00");

    await prisma.classSession.update({
      where: { id: f.session.id },
      data: { status: "TEACHER_NO_SHOW", resolvedAt: now },
    });
    await runSessionFollowUps(f.session.id, now);

    const makeup = await prisma.classSession.findUniqueOrThrow({
      where: { makeupForSessionId: f.session.id },
    });
    expect(makeup.startsAt?.getTime()).toBe(istAt(first + 2, "16:00").getTime());
  });
});

describe("day 45 limit", () => {
  it("blocks a reschedule past day 45 and allows day 45 itself", async () => {
    const f = await createSessionFixture({ startsAt: istAt(3, "10:00") });
    const last = addDays(dateToCalendarDate(f.cycle.startDate), 44);
    const past = toDateKey(addDays(last, 1));
    const options = (date: string) =>
      loadRescheduleOptions({ sessionId: f.session.id, actorRole: "PARENT", actorId: f.parent.id, date });
    const propose = (proposedDate: string) =>
      proposeReschedule({
        sessionId: f.session.id,
        actorRole: "PARENT",
        actorId: f.parent.id,
        proposedDate,
        proposedTime: "10:00",
      });

    expect(await options(past)).toMatchObject({ beyondLimit: true, times: [], lastDate: toDateKey(last) });
    await expect(propose(past)).rejects.toThrow(/last allowed day/i);
    expect(await prisma.rescheduleRequest.count()).toBe(0);

    expect((await options(toDateKey(last))).beyondLimit).toBe(false);
    expect((await propose(toDateKey(last))).status).toBe("PENDING_TEACHER_APPROVAL");
  });

  it("blocks a held class from being moved past day 45", async () => {
    const f = await createSessionFixture({});
    await prisma.classSession.update({ where: { id: f.session.id }, data: { status: "PENDING_RESCHEDULE" } });
    const past = addDays(dateToCalendarDate(f.cycle.startDate), 45);

    await expect(
      pickNewDate({ sessionId: f.session.id, parentId: f.parent.id, date: toDateKey(past), time: "10:00" }),
    ).rejects.toThrow(/last allowed day/i);
    expect((await getSession(f.session.id)).status).toBe("PENDING_RESCHEDULE");
  });
});

describe("teacher-fault class with no slot", () => {
  it("credits the parent's Wallet once and does not pay the teacher", async () => {
    const f = await createSessionFixture({});
    await prisma.enrollmentCycle.update({ where: { id: f.cycle.id }, data: { sessionCount: 1 } });
    // Teacher on leave for the whole window, so no make-up can fit.
    await prisma.leaveRequest.create({
      data: {
        teacherId: f.teacher.id,
        startDate: calendarDateToDate(istDay(-1)),
        endDate: calendarDateToDate(istDay(60)),
        reason: "Away for the whole window",
        status: "APPROVED",
      },
    });
    await prisma.classSession.update({
      where: { id: f.session.id },
      data: { studentJoinedAt: f.startsAt },
    });

    expect((await resolveSession(f.session.id)).status).toBe("TEACHER_NO_SHOW");

    expect(await prisma.classSession.count({ where: { makeupForSessionId: f.session.id } })).toBe(0);
    const cycle = await prisma.enrollmentCycle.findUniqueOrThrow({ where: { id: f.cycle.id } });
    expect(cycle.status).toBe("CLOSED");

    await closeCycleIfDue(f.cycle.id);

    const wallet = await prisma.wallet.findUniqueOrThrow({
      where: { parentId: f.parent.id },
      include: { transactions: true },
    });
    expect(Number(wallet.balance)).toBe(500);
    expect(wallet.transactions).toHaveLength(1);
    expect(wallet.transactions[0]).toMatchObject({
      type: "CREDIT",
      referenceType: "CYCLE_TEACHER_FAULT",
      referenceId: f.cycle.id,
    });
    expect(await prisma.tuitionLedgerEntry.count({ where: { enrollmentId: f.enrollment.id } })).toBe(0);
  });
});

describe("parent no-show", () => {
  it("first in a cycle: warning, strike, class held for a new date", async () => {
    const f = await createSessionFixture({});
    await addFutureSession(f, 10, 2);

    await studentMisses(f.session.id);

    expect((await getSession(f.session.id)).status).toBe("PENDING_RESCHEDULE");
    expect(await prisma.parentStrike.count({ where: { cycleId: f.cycle.id, waivedAt: null } })).toBe(1);
    const warning = await prisma.notification.findFirstOrThrow({
      where: { recipientId: f.parent.id, recipientRole: "PARENT", type: "PARENT_STRIKE_RECORDED" },
    });
    expect(warning.message).toMatch(/warning/i);
    expect(await prisma.tuitionLedgerEntry.count()).toBe(0);

    await pickNewDate({
      sessionId: f.session.id,
      parentId: f.parent.id,
      date: toDateKey(istDay(6)),
      time: "12:00",
    });
    const moved = await getSession(f.session.id);
    expect(moved.status).toBe("SCHEDULED");
    expect(moved.startsAt?.getTime()).toBe(istAt(6, "12:00").getTime());
  });

  it("second in the same cycle: counts as done and the teacher is paid", async () => {
    const f = await createSessionFixture({ startsAt: ago(26 * HOUR) });
    await prisma.enrollmentCycle.update({ where: { id: f.cycle.id }, data: { sessionCount: 2 } });
    const second = await addSession(f, { startsAt: ago(2 * HOUR), sessionNumber: 2 });

    await studentMisses(f.session.id);
    await studentMisses(second.id);

    expect((await getSession(second.id)).status).toBe("STUDENT_NO_SHOW");
    expect(await prisma.parentStrike.count({ where: { cycleId: f.cycle.id } })).toBe(1);

    // The first (held) class is later taken on its new date.
    const now = new Date();
    await prisma.classSession.update({
      where: { id: f.session.id },
      data: { status: "COMPLETED", completedAt: now, resolvedAt: now, followUpAppliedAt: now },
    });
    await closeCycleIfDue(f.cycle.id);
    await releaseClosedCyclePayout(f.cycle.id, new Date(Date.now() + 49 * HOUR));

    const entry = await prisma.tuitionLedgerEntry.findFirstOrThrow({
      where: { enrollmentId: f.enrollment.id },
    });
    expect(entry.sessionsCompleted).toBe(2);
    // Only sessionCount is cut to 2 above; the cycle price stays 2000, so both classes earn 2000 (70% = 1400).
    expect(Number(entry.monthlyTeacherPay)).toBe(1400);
  });

  it("a new cycle resets the count", async () => {
    const f = await createSessionFixture({ startsAt: ago(26 * HOUR) });
    await addFutureSession(f, 10, 2);
    await studentMisses(f.session.id);

    const cycle2 = await prisma.enrollmentCycle.create({
      data: {
        enrollmentId: f.enrollment.id,
        cycleNumber: 2,
        startDate: calendarDateToDate(istDay(-1)),
        endDate: calendarDateToDate(istDay(28)),
        sessionCount: 4,
        ratePerSession: 500,
        price: 2000,
      },
    });
    const inCycle2 = await addSession(f, { startsAt: ago(2 * HOUR), cycleId: cycle2.id, sessionNumber: 1 });

    await studentMisses(inCycle2.id);

    expect((await getSession(inCycle2.id)).status).toBe("PENDING_RESCHEDULE");
    expect(await prisma.parentStrike.count({ where: { cycleId: f.cycle.id } })).toBe(1);
    expect(await prisma.parentStrike.count({ where: { cycleId: cycle2.id } })).toBe(1);
  });

  it("a waived strike no longer counts", async () => {
    const f = await createSessionFixture({ startsAt: ago(26 * HOUR) });
    const second = await addSession(f, { startsAt: ago(2 * HOUR), sessionNumber: 2 });
    await studentMisses(f.session.id);

    const strike = await prisma.parentStrike.findFirstOrThrow({ where: { cycleId: f.cycle.id } });
    await waiveParentStrike({
      strikeId: strike.id,
      reason: "Power cut at home",
      admin: { sub: "admin-sub", name: "Ada Admin", email: "admin@test.local" },
    });

    await studentMisses(second.id);

    expect((await getSession(second.id)).status).toBe("PENDING_RESCHEDULE");
    expect(await prisma.parentStrike.count({ where: { cycleId: f.cycle.id } })).toBe(2);
    expect(await prisma.parentStrike.count({ where: { cycleId: f.cycle.id, waivedAt: null } })).toBe(1);
  });
});

describe("nobody shows", () => {
  async function heldClass() {
    const f = await createSessionFixture({});
    const nextClass = await addFutureSession(f, 2, 2);

    await resolveSession(f.session.id);

    const held = await getSession(f.session.id);
    expect(held.status).toBe("PENDING_RESCHEDULE");
    expect(held.cancelledByRole).toBe("SYSTEM");

    return { f, nextStartsAt: (nextClass.startsAt as Date).getTime() };
  }

  it("is held until the next class, then cancelled if no date was picked", async () => {
    const { f, nextStartsAt } = await heldClass();
    expect(await prisma.classSession.count({ where: { makeupForSessionId: f.session.id } })).toBe(0);
    expect(await prisma.teacherStrike.count()).toBe(0);
    expect(await prisma.parentStrike.count()).toBe(0);

    expect(await lapseDueHeldClasses(new Date(nextStartsAt - 60_000))).toBe(0);
    expect((await getSession(f.session.id)).status).toBe("PENDING_RESCHEDULE");

    expect(await lapseDueHeldClasses(new Date(nextStartsAt + 60_000))).toBe(1);
    expect((await getSession(f.session.id)).status).toBe("CANCELLED");
    await expect(
      pickNewDate({ sessionId: f.session.id, parentId: f.parent.id, date: toDateKey(istDay(4)), time: "12:00" }),
    ).rejects.toThrow(/isn't waiting/i);
  });

  it("is not cancelled when a date was picked in time", async () => {
    const { f, nextStartsAt } = await heldClass();

    await pickNewDate({
      sessionId: f.session.id,
      parentId: f.parent.id,
      date: toDateKey(istDay(4)),
      time: "12:00",
    });

    expect(await lapseDueHeldClasses(new Date(nextStartsAt + 60_000))).toBe(0);
    expect((await getSession(f.session.id)).status).toBe("SCHEDULED");
  });
});
