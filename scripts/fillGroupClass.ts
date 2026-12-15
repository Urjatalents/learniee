/**
 * TEST ONLY. Fills a group class to its seat limit with dummy students.
 * Counts the seats already taken (your real enrollments included) and only adds the difference.
 *
 *   docker compose --profile tools run --rm migrate npx tsx scripts/fillGroupClass.ts
 *
 * Optional env: GROUP_TITLE (default "[TEST] Maths Group - Grade 6-8 (one-time)").
 * Safe to re-run: once the group is full it adds nothing.
 */
import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { readFileSync } from "fs";
import path from "path";
import { buildCyclePlan } from "../src/features/shared/utils/cyclePlan";
import { calendarDateToDate, dateToCalendarDate, toDateKey } from "../src/lib/platformTime";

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

// Same list as SEAT_HOLDING_STATUSES in parent/server/enrollment/group.ts.
const SEAT_STATUSES = [
  "PENDING_APPROVAL",
  "APPROVED",
  "ACTIVE",
  "PENDING_TEACHER_APPROVAL",
  "PENDING_PARENT_RECONFIRMATION",
  "PENDING_ADMIN_APPROVAL",
] as const;

/** Gives a dummy enrollment the cycle 1 row and ready-for-Admin status that a real paid enrollment has. */
async function ensureCycle(
  enrollmentId: string,
  course: { groupStartDate: Date | null; groupEndDate: Date | null; groupDays: number[]; price: unknown },
) {
  const start = course.groupStartDate ?? new Date();
  const plan = buildCyclePlan(
    toDateKey(dateToCalendarDate(start)),
    course.groupDays,
    "MONTHLY",
    [],
    course.groupEndDate ? toDateKey(dateToCalendarDate(course.groupEndDate)) : null,
  );

  if (!plan) throw new Error("Could not build the cycle plan for this group.");

  const rate = Number(course.price ?? 0);
  const total = rate * plan.sessionCount;

  await prisma.enrollment.update({
    where: { id: enrollmentId },
    data: {
      status: "PENDING_ADMIN_APPROVAL",
      teacherApprovedAt: new Date(),
      cycleStartDate: start,
      dueDate: calendarDateToDate(plan.endDate),
      sessionsPerMonth: plan.sessionCount,
      monthlyRate: total,
      totalAmount: total,
      amountPaid: total,
      sessionLengthMinutes: 60,
    },
  });

  await prisma.enrollmentCycle.upsert({
    where: { enrollmentId_cycleNumber: { enrollmentId, cycleNumber: 1 } },
    update: {},
    create: {
      enrollmentId,
      cycleNumber: 1,
      startDate: start,
      endDate: calendarDateToDate(plan.endDate),
      sessionCount: plan.sessionCount,
      ratePerSession: rate,
      price: total,
    },
  });
}

async function main() {
  const title = process.env.GROUP_TITLE || "[TEST] Maths Group - Grade 6-8 (one-time)";
  const course = await prisma.course.findFirst({ where: { courseTitle: title, type: "Group" } });

  if (!course) {
    console.error(`Group not found: ${title}`);
    process.exit(1);
  }

  // Repair dummy enrollments made by the earlier version (no cycle row yet).
  const dummies = await prisma.enrollment.findMany({
    where: { courseId: course.id, razorpayOrderId: { startsWith: "order_seedfill_" }, cycles: { none: {} } },
    select: { id: true },
  });
  for (const d of dummies) await ensureCycle(d.id, course);
  if (dummies.length) console.log(`Repaired ${dummies.length} existing dummy enrollment(s).`);

  const max = course.groupMaxStudents ?? 0;
  const taken = await prisma.enrollment.count({
    where: { courseId: course.id, status: { in: [...SEAT_STATUSES] } },
  });
  const missing = max - taken;

  console.log(`${title}: ${taken} of ${max} seats taken`);

  if (missing <= 0) {
    console.log("Already full. Nothing to add.");
    return;
  }

  const price = Number(course.price ?? 0);
  const start = course.groupStartDate ?? new Date();
  const due = new Date(start);
  due.setUTCMonth(due.getUTCMonth() + 1);
  const age = Math.round(((course.groupAgeMin ?? 8) + (course.groupAgeMax ?? 14)) / 2);
  const stamp = Date.now();

  for (let i = 1; i <= missing; i++) {
    const tag = `${stamp}-${i}`;
    const parent = await prisma.parentProfile.create({
      data: {
        cognitoSub: `seed-fill-${tag}`,
        email: `seed-fill-${tag}@example.com`,
        firstName: "Fill",
        lastName: `Parent${i}`,
        phone: "+919000000000",
        country: "India",
        nriOrIndian: "Indian",
        city: "Mumbai",
        onboardingComplete: true,
      },
    });

    const student = await prisma.student.create({
      data: { parentId: parent.id, firstName: "Fill", lastName: `Kid${i}`, age, standard: "Grade 6", board: "CBSE" },
    });

    const created = await prisma.enrollment.create({
      data: {
        studentId: student.id,
        parentId: parent.id,
        teacherId: course.teacherId,
        courseId: course.id,
        subject: course.subject,
        sessionsPerMonth: 4,
        noOfMonths: 1,
        ratePerSession: price,
        monthlyRate: price * 4,
        totalAmount: price * 4,
        amountPaid: price * 4,
        cycleStartDate: start,
        dueDate: due,
        status: "PENDING_TEACHER_APPROVAL", // holds a seat, needs no sessions
        scheduleDays: course.groupDays,
        scheduleTime: course.groupTime,
        isLegacy: false,
        razorpayOrderId: `order_seedfill_${tag}`,
        razorpayPaymentId: `pay_seedfill_${tag}`,
      },
    });

    await ensureCycle(created.id, course);
    console.log(`Added Fill Kid${i}`);
  }

  console.log(`Done. Group is now ${max} of ${max}.`);
}

main()
  .catch((e) => {
    console.error("FAILED:", e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
