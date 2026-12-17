/**
 * TEST ONLY. One normal 1-to-1 monthly class, ACTIVE, with half of the classes
 * already held and accepted and the other half still ahead. Use it to test
 * reschedule and leave by hand. Run seed-profiles.mjs and seed-courses.mjs first.
 *
 * Run (test server, ~/app):
 *   docker compose --profile tools run --rm migrate npx tsx --conditions=react-server scripts/seedOneToOneHalf.ts
 *
 * Optional env (pass with -e NAME=value before "migrate"):
 *   TEACHER_EMAIL  default teacher1@example.com
 *   COURSE_TITLE   default "Maths Mastery" (must be that teacher's 1-to-1 course)
 *   PARENT_EMAIL   default parent1@example.com
 *   CHILD          default Aarav
 *   DAYS           default "1,3,5" (0 = Sunday)
 *   TIME           default 15:00 (IST)
 *   CUSTOM         1 = "hand-picked dates" plan (leave then holds the class for the parent to re-pick)
 *   RESET          1 = delete what this script made for this student + course, then rebuild
 */
import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { readFileSync } from "fs";
import path from "path";
import { buildCyclePlan } from "../src/features/shared/utils/cyclePlan";
import { parseSessionLengthMinutes } from "../src/features/shared/utils/sessionLength";
import { DEFAULT_SESSION_LENGTH_MINUTES } from "../src/lib/platformConfig";
import {
  addDays,
  calendarDateToDate,
  isValidTimeOfDay,
  platformWallClockToUtc,
  toDateKey,
  todayInPlatformTz,
  weekdayOf,
  type CalendarDate,
} from "../src/lib/platformTime";

const url = process.env.DATABASE_URL || "";
if (!url.includes("learniee-test-db")) {
  console.error("ABORT: DATABASE_URL is not the TEST database.");
  process.exit(1);
}

const prisma = new PrismaClient({
  adapter: new PrismaPg({
    connectionString: url,
    ssl: {
      ca: readFileSync(path.join(process.cwd(), "certs/rds-global-bundle.pem")).toString(),
      rejectUnauthorized: true,
    },
  }),
});

const TEACHER_EMAIL = process.env.TEACHER_EMAIL || "teacher1@example.com";
const COURSE_TITLE = process.env.COURSE_TITLE || "Maths Mastery";
const PARENT_EMAIL = process.env.PARENT_EMAIL || "parent1@example.com";
const CHILD = process.env.CHILD || "Aarav";
const DAYS = (process.env.DAYS || "1,3,5").split(",").map((n) => Number(n.trim()));
const TIME = process.env.TIME || "15:00";
const CUSTOM = process.env.CUSTOM === "1";
const MARK = "order_seedhalf_";

async function main() {
  if (DAYS.some((d) => !Number.isInteger(d) || d < 0 || d > 6)) throw new Error("DAYS must be numbers 0-6.");
  if (!isValidTimeOfDay(TIME)) throw new Error("TIME must look like 15:00.");

  const teacher = await prisma.teacher.findFirst({
    where: { email: { equals: TEACHER_EMAIL, mode: "insensitive" } },
  });
  if (!teacher) throw new Error(`Teacher not found: ${TEACHER_EMAIL}`);
  if (teacher.approvalStatus !== "APPROVED") throw new Error(`${TEACHER_EMAIL} is not APPROVED.`);

  const parent = await prisma.parentProfile.findFirst({
    where: { email: { equals: PARENT_EMAIL, mode: "insensitive" } },
  });
  if (!parent) throw new Error(`Parent not found: ${PARENT_EMAIL}`);

  const student = await prisma.student.findFirst({
    where: { parentId: parent.id, firstName: { equals: CHILD, mode: "insensitive" } },
  });
  if (!student) throw new Error(`Child "${CHILD}" not found under ${PARENT_EMAIL}.`);

  const course = await prisma.course.findFirst({
    where: { teacherId: teacher.id, courseTitle: COURSE_TITLE },
  });
  if (!course) throw new Error(`Course "${COURSE_TITLE}" not found for ${TEACHER_EMAIL}.`);
  if (course.status !== "APPROVED") throw new Error(`Course "${COURSE_TITLE}" is not APPROVED.`);
  if (course.type === "Group") throw new Error(`"${COURSE_TITLE}" is a group course. Pick a 1-to-1 course.`);

  const price = Number(course.price);
  if (!(price > 0)) throw new Error("The course has no price.");
  const length = parseSessionLengthMinutes(course.duration) ?? DEFAULT_SESSION_LENGTH_MINUTES;

  // ---- existing enrollment for this student + course ----
  const existing = await prisma.enrollment.findMany({
    where: { studentId: student.id, courseId: course.id },
    select: { id: true, status: true, razorpayOrderId: true },
  });
  const mine = existing.filter((e) => e.razorpayOrderId.startsWith(MARK));
  const others = existing.filter(
    (e) => !e.razorpayOrderId.startsWith(MARK) && !["REJECTED", "CANCELLED", "COMPLETED"].includes(e.status),
  );
  if (others.length) {
    throw new Error(`${CHILD} already has an enrollment in this course that this script did not make. Use another CHILD or COURSE_TITLE.`);
  }
  if (mine.length) {
    if (process.env.RESET !== "1") throw new Error("Already seeded. Run again with -e RESET=1 to rebuild.");
    await prisma.enrollment.deleteMany({ where: { id: { in: mine.map((e) => e.id) } } });
    console.log("Old test enrollment deleted.");
  }

  // ---- find a start date that leaves half of the month behind us ----
  const now = new Date();
  const today = todayInPlatformTz(now);
  const endsAtOf = (d: CalendarDate) => new Date(platformWallClockToUtc(d, TIME).getTime() + length * 60_000);

  let pick: { start: CalendarDate; plan: NonNullable<ReturnType<typeof buildCyclePlan>>; held: number } | null = null;
  for (let back = 1; back <= 31 && !pick; back++) {
    const start = addDays(today, -back);
    if (!DAYS.includes(weekdayOf(start))) continue;
    const plan = buildCyclePlan(toDateKey(start), DAYS, "MONTHLY");
    if (!plan || plan.sessionCount < 4) continue;
    const held = plan.sessionDates.filter((d) => endsAtOf(d) <= now).length;
    if (held === Math.floor(plan.sessionCount / 2)) pick = { start, plan, held };
  }
  if (!pick) throw new Error("No start date gives a half-done month. Try other DAYS.");
  const { start, plan, held } = pick;

  // ---- warn about clashes and availability (nothing is blocked) ----
  const slots = await prisma.teacherAvailability.findMany({ where: { teacherId: teacher.id } });
  const outside = DAYS.filter(
    (day) => !slots.some((s) => s.dayOfWeek === day && s.startTime <= TIME && s.endTime > TIME),
  );
  if (outside.length) console.warn(`WARNING: ${TIME} is outside the teacher's availability on day(s) ${outside.join(",")}.`);

  const clashes = await prisma.classSession.count({
    where: {
      OR: [{ teacherId: teacher.id }, { studentId: student.id }],
      status: "SCHEDULED",
      AND: [
        {
          OR: plan.sessionDates.map((d) => ({
            startsAt: { lt: endsAtOf(d) },
            endsAt: { gt: platformWallClockToUtc(d, TIME) },
          })),
        },
      ],
    },
  });
  if (clashes) console.warn(`WARNING: ${clashes} other class(es) overlap these times. Set a different TIME if that matters.`);

  // ---- write enrollment, cycle, chat room, classes (all or nothing) ----
  const total = price * plan.sessionCount;
  const startDate = calendarDateToDate(start);
  const stamp = Date.now();

  const enrollmentId = await prisma.$transaction(async (tx) => {
    const enrollment = await tx.enrollment.create({
      data: {
        studentId: student.id,
        parentId: parent.id,
        teacherId: teacher.id,
        courseId: course.id,
        subject: course.subject,
        sessionsPerMonth: plan.sessionCount,
        noOfMonths: 1,
        ratePerSession: price,
        monthlyRate: total,
        totalAmount: total,
        amountPaid: total,
        cycleStartDate: startDate,
        dueDate: calendarDateToDate(addDays(plan.endDate, 1)),
        status: "ACTIVE",
        teacherApprovedAt: startDate,
        adminApprovedAt: startDate,
        paidAt: startDate,
        scheduleDays: DAYS,
        scheduleTime: TIME,
        isLegacy: false,
        planType: "MONTHLY",
        sessionLengthMinutes: length,
        razorpayOrderId: `${MARK}${stamp}`,
        razorpayPaymentId: `pay_seedhalf_${stamp}`,
      },
    });

    const cycle = await tx.enrollmentCycle.create({
      data: {
        enrollmentId: enrollment.id,
        cycleNumber: 1,
        startDate,
        endDate: calendarDateToDate(plan.endDate),
        sessionCount: plan.sessionCount,
        ratePerSession: price,
        price: total,
        paymentReference: enrollment.razorpayPaymentId,
        customDates: CUSTOM ? plan.sessionDates.map(calendarDateToDate) : [],
      },
    });

    await tx.chatRoom.create({
      data: {
        enrollmentId: enrollment.id,
        parentId: parent.id,
        teacherId: teacher.id,
        courseId: course.id,
        studentId: student.id,
      },
    });

    let lastEnd: Date | null = null;
    const rows = plan.sessionDates.map((d, i) => {
      const startsAt = platformWallClockToUtc(d, TIME);
      const endsAt = endsAtOf(d);
      const base = {
        enrollmentId: enrollment.id,
        cycleId: cycle.id,
        sessionNumber: i + 1,
        teacherId: teacher.id,
        studentId: student.id,
        parentId: parent.id,
        scheduledDate: calendarDateToDate(d),
        scheduledTime: TIME,
        startsAt,
        endsAt,
        lengthMinutes: length,
      };
      if (endsAt > now) return base;
      lastEnd = endsAt;
      return {
        ...base,
        status: "COMPLETED" as const,
        teacherStartedAt: startsAt,
        studentJoinedAt: startsAt,
        teacherEndedAt: endsAt,
        resolvedAt: endsAt,
        completedAt: endsAt,
        completedByRole: "SYSTEM",
        overlapSeconds: length * 60,
        countersAppliedAt: now,
        followUpAppliedAt: now,
        confirmation: "PARENT_ACCEPTED" as const,
        settledAt: now,
      };
    });
    await tx.classSession.createMany({ data: rows });

    await tx.enrollment.update({
      where: { id: enrollment.id },
      data: { sessionsCompletedInCycle: held, lastClassAt: lastEnd, lastSessionMarkedAt: lastEnd },
    });
    return enrollment.id;
  });

  const ahead = plan.sessionDates.filter((d) => endsAtOf(d) > now).map(toDateKey);
  const leaves = await prisma.leaveRequest.count({
    where: { teacherId: teacher.id, status: { in: ["PENDING", "APPROVED"] }, endDate: { gte: calendarDateToDate(today) } },
  });

  console.log(`
Done. Enrollment ${enrollmentId}${CUSTOM ? " (hand-picked dates)" : ""}
Course:   ${COURSE_TITLE}
Teacher:  ${TEACHER_EMAIL}
Parent:   ${PARENT_EMAIL} (child: ${CHILD})
Month:    ${toDateKey(start)} to ${toDateKey(plan.endDate)}
Classes:  ${plan.sessionCount} total, ${held} held, ${ahead.length} ahead
Ahead:    ${ahead.join(", ")}  at ${TIME} IST
`);
  if (leaves) console.warn(`NOTE: this teacher already has ${leaves} open leave request(s). They may move these classes.`);
}

main()
  .catch((e) => {
    console.error("FAILED:", e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
