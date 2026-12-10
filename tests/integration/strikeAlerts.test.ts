import { beforeEach, describe, expect, it } from "vitest";
import { waiveParentStrike } from "@/features/shared/server/parentStrike.service";
import { runSessionFollowUps } from "@/features/shared/server/sessionFollowUp.service";
import { alertAdminTeacherNoShow } from "@/features/shared/server/sessionFollowUp/teacherNoShowAlert";
import { resolveSession } from "@/features/shared/server/sessionResolve/resolve";
import { waiveTeacherStrike } from "@/features/shared/server/teacherStrike.service";
import { prisma } from "@/lib/prisma";
import { createSessionFixture, resetDb } from "../helpers/db";

const HOUR = 3_600_000;
const ADMIN = { sub: "admin-sub", name: "Ada Admin", email: "admin@test.local" };

type Fixture = Awaited<ReturnType<typeof createSessionFixture>>;

const ago = (ms: number) => new Date(Date.now() - ms);
const utcMidnight = (d: Date) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));

let adminId: string;

beforeEach(async () => {
  await resetDb();
  const admin = await prisma.admin.create({
    data: { cognitoId: ADMIN.sub, email: ADMIN.email, firstName: "Ada", lastName: "Admin" },
  });
  adminId = admin.id;
});

/** A class that ended 26 h ago and a second one, 2 h ago, in the same cycle. */
async function twoClasses() {
  const f = await createSessionFixture({ startsAt: ago(26 * HOUR) });
  const second = await addSecondClass(f);
  return { f, second };
}

function addSecondClass(f: Fixture) {
  const startsAt = ago(2 * HOUR);
  return prisma.classSession.create({
    data: {
      enrollmentId: f.enrollment.id,
      teacherId: f.teacher.id,
      studentId: f.student.id,
      parentId: f.parent.id,
      scheduledDate: utcMidnight(startsAt),
      scheduledTime: "10:00",
      status: "SCHEDULED",
      cycleId: f.cycle.id,
      sessionNumber: 2,
      startsAt,
      endsAt: new Date(startsAt.getTime() + HOUR),
      lengthMinutes: 60,
    },
  });
}

/** The student joined, the teacher never started. */
async function teacherMisses(sessionId: string) {
  const s = await prisma.classSession.findUniqueOrThrow({ where: { id: sessionId } });
  await prisma.classSession.update({
    where: { id: sessionId },
    data: { studentJoinedAt: s.startsAt },
  });
  expect((await resolveSession(sessionId)).status).toBe("TEACHER_NO_SHOW");
}

/** The teacher started and ended, the student never joined. */
async function studentMisses(sessionId: string) {
  const s = await prisma.classSession.findUniqueOrThrow({ where: { id: sessionId } });
  const startsAt = s.startsAt as Date;
  await prisma.classSession.update({
    where: { id: sessionId },
    data: { teacherStartedAt: startsAt, teacherEndedAt: new Date(startsAt.getTime() + 15 * 60_000) },
  });
  await resolveSession(sessionId);
}

const adminAlerts = (title: string) =>
  prisma.notification.findMany({
    where: { recipientId: adminId, recipientRole: "ADMIN", title },
  });

describe("single teacher no-show", () => {
  it("alerts Admin once, even when the follow-up is retried", async () => {
    const f = await createSessionFixture({});

    await teacherMisses(f.session.id);

    await resolveSession(f.session.id);
    await Promise.all([runSessionFollowUps(f.session.id), runSessionFollowUps(f.session.id)]);
    await alertAdminTeacherNoShow(f.session.id);

    const alerts = await adminAlerts("Teacher no-show");
    expect(alerts).toHaveLength(1);
    expect(alerts[0]).toMatchObject({
      type: "SESSION_TEACHER_NO_SHOW",
      link: "/admin/teacher-strikes",
    });
    expect(await prisma.teacherStrike.count({ where: { teacherId: f.teacher.id } })).toBe(1);
    expect(await adminAlerts("Repeat teacher strikes")).toHaveLength(0);
  });
});

describe("repeat teacher strikes", () => {
  it("two strikes in one cycle alert Admin and warn the teacher", async () => {
    const { f, second } = await twoClasses();

    await teacherMisses(f.session.id);
    expect(await adminAlerts("Repeat teacher strikes")).toHaveLength(0);

    await teacherMisses(second.id);
    await runSessionFollowUps(second.id);

    const alerts = await adminAlerts("Repeat teacher strikes");
    expect(alerts).toHaveLength(1);
    expect(alerts[0].message).toMatch(/2 strikes in one cycle/);
    expect(alerts[0].link).toBe("/admin/teacher-strikes");
    expect(
      await prisma.notification.count({
        where: { recipientId: f.teacher.id, recipientRole: "TEACHER", title: "Repeat strikes: warning" },
      }),
    ).toBe(1);
    // The per-class alert still goes out for each no-show.
    expect(await adminAlerts("Teacher no-show")).toHaveLength(2);
  });
});

describe("waived strikes", () => {
  it("a waived teacher strike doesn't count toward the repeat alert", async () => {
    const { f, second } = await twoClasses();
    await teacherMisses(f.session.id);

    const strike = await prisma.teacherStrike.findUniqueOrThrow({
      where: { classSessionId: f.session.id },
    });
    await waiveTeacherStrike({ strikeId: strike.id, reason: "Family emergency", admin: ADMIN });

    await teacherMisses(second.id);

    expect(await prisma.teacherStrike.count({ where: { teacherId: f.teacher.id } })).toBe(2);
    expect(await prisma.teacherStrike.count({ where: { teacherId: f.teacher.id, waivedAt: null } })).toBe(1);
    expect(await adminAlerts("Repeat teacher strikes")).toHaveLength(0);
  });

  it("a waived parent strike doesn't count toward the repeat alert", async () => {
    const { f, second } = await twoClasses();
    await studentMisses(f.session.id);

    const strike = await prisma.parentStrike.findFirstOrThrow({ where: { cycleId: f.cycle.id } });
    await waiveParentStrike({ strikeId: strike.id, reason: "Power cut at home", admin: ADMIN });

    await studentMisses(second.id);

    expect(await prisma.parentStrike.count({ where: { cycleId: f.cycle.id, waivedAt: null } })).toBe(1);
    expect(await adminAlerts("Repeat parent strikes")).toHaveLength(0);
  });
});

describe("repeat parent no-shows", () => {
  it("a second miss in one cycle alerts Admin and warns the parent", async () => {
    const { f, second } = await twoClasses();

    await studentMisses(f.session.id);
    expect(await adminAlerts("Repeat parent strikes")).toHaveLength(0);

    await studentMisses(second.id);
    await runSessionFollowUps(second.id);

    const alerts = await adminAlerts("Repeat parent strikes");
    expect(alerts).toHaveLength(1);
    expect(alerts[0].message).toMatch(/missed 2 classes in one cycle/);
    expect(alerts[0].link).toBe("/admin/parent-strikes");
    expect(
      await prisma.notification.count({
        where: { recipientId: f.parent.id, recipientRole: "PARENT", title: "Repeat missed classes: warning" },
      }),
    ).toBe(1);
    // Only the first miss gets a strike row; the second is counted from the class itself.
    expect(await prisma.parentStrike.count({ where: { cycleId: f.cycle.id } })).toBe(1);
  });
});
