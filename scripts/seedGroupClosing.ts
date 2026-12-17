/**
 * TEST ONLY. Builds a recurring MONTHLY group class that is about to end:
 * the cycle is already running, every class so far is held and accepted, and
 * exactly 4 classes are still ahead (REMAINING). Students come from your seeded
 * parent profiles (Grade 10, age 15), enrolled and ACTIVE.
 *
 * What you can then test (as teacher2@example.com by default):
 *   - "Continue this group?" prompt + notification (the 4th-last class is blocked until answered)
 *   - Continue (with a bigger group size) -> parents get "renewal open"
 *   - Close -> parents get "group closing"
 *   - Waitlist: group is FULL, waitlist limit 3, so new parents (5, 9, 10) can queue
 *
 * Run (test server, from ~/app, after rebuilding the migrate image):
 *   docker compose --profile tools run --rm migrate npx tsx --conditions=react-server scripts/seedGroupClosing.ts
 *
 * Optional env:
 *   TEACHER_EMAIL     default teacher2@example.com
 *   GROUP_TITLE       default "[TEST] Group Closing - Physics"
 *   GROUP_TIME        default 18:30 (IST). Use another time for a second group so classes don't overlap
 *   STUDENTS          default the 5 Grade 10 students; format "email:Name,email:Name"
 *   GROUP_DAYS        default "1,2,3,4,5" (0 = Sun). 5 days/week keeps the last 4 classes
 *                     inside the 6-day renewal window, so renewal can be tested today.
 *   REMAINING         default 4 (classes still ahead)
 *   MAX_STUDENTS      default = number enrolled (group is full)
 *   SEND_PROMPT       default 1 (runs the continue sweep so the Teacher gets the notification now); 0 = skip
 *   PRESEED_WAITLIST  default 0; 1 = put the waitlist parents (Aditya, Diya, Farhan) in the queue
 *   RESET             default 0; 1 = delete this test group (and everything on it) and rebuild
 */
import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { readFileSync } from "fs";
import path from "path";
import { buildCyclePlan } from "../src/features/shared/utils/cyclePlan";
import {
  addDays,
  calendarDateToDate,
  platformWallClockToUtc,
  toDateKey,
  todayInPlatformTz,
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

const TEACHER_EMAIL = process.env.TEACHER_EMAIL || "teacher2@example.com";
const TITLE = process.env.GROUP_TITLE || "[TEST] Group Closing - Physics";
const DAYS = (process.env.GROUP_DAYS || "1,2,3,4,5").split(",").map((n) => Number(n.trim()));
const REMAINING = Number(process.env.REMAINING || 4);
const TIME = process.env.GROUP_TIME || "18:30";
const LENGTH_MIN = 60;
const PRICE = 450;

// [parent email, child first name] - Grade 10, age 15, inside the group's 14-16 range.
// Override with STUDENTS="parent2@example.com:Kabir,parent3@example.com:Dev".
const ENROLLED: Array<[string, string]> = process.env.STUDENTS
  ? process.env.STUDENTS.split(",").map((x) => x.trim().split(":") as [string, string])
  : [
      ["parent2@example.com", "Kabir"],
      ["parent2@example.com", "Meera"],
      ["parent3@example.com", "Dev"],
      ["parent6@example.com", "Rohan"],
      ["parent7@example.com", "Isha"],
    ];

// Age 14, not enrolled: use these as the "new parents" for the waitlist test (4 of them, limit is 3).
const WAITLIST_CANDIDATES: Array<[string, string]> = [
  ["parent9@example.com", "Farhan"],
  ["parent10@example.com", "Nisha"],
  ["parent5@example.com", "Aditya"],
  ["parent5@example.com", "Diya"],
];

async function findStudent(email: string, firstName: string) {
  const parent = await prisma.parentProfile.findFirst({ where: { email: { equals: email, mode: "insensitive" } } });
  if (!parent) return null;
  const student = await prisma.student.findFirst({
    where: { parentId: parent.id, firstName: { equals: firstName, mode: "insensitive" } },
  });
  return student ? { parent, student } : null;
}

async function main() {
  if (DAYS.some((d) => !Number.isInteger(d) || d < 0 || d > 6)) throw new Error("GROUP_DAYS must be numbers 0-6.");

  const teacher = await prisma.teacher.findFirst({ where: { email: { equals: TEACHER_EMAIL, mode: "insensitive" } } });
  if (!teacher) throw new Error(`Teacher not found: ${TEACHER_EMAIL}`);
  if (teacher.approvalStatus !== "APPROVED") {
    console.warn(`WARNING: ${TEACHER_EMAIL} is ${teacher.approvalStatus}, not APPROVED. The teacher screens will refuse them.`);
  }

  // ---- who gets enrolled ----
  const people: Array<{ parentId: string; studentId: string; name: string; age: number | null }> = [];
  for (const [email, name] of ENROLLED) {
    const found = await findStudent(email, name);
    if (!found) {
      console.warn(`SKIPPED ${name} (${email}): not found. Run seed-profiles.mjs first.`);
      continue;
    }
    people.push({ parentId: found.parent.id, studentId: found.student.id, name, age: found.student.age });
  }
  if (people.length < 2) throw new Error("Need at least 2 students from the seeded parents.");

  // ---- reset ----
  const existing = await prisma.course.findFirst({ where: { teacherId: teacher.id, courseTitle: TITLE } });
  if (existing) {
    if (process.env.RESET !== "1") {
      console.error(`"${TITLE}" already exists. Run again with RESET=1 to delete it and rebuild.`);
      process.exit(1);
    }
    await prisma.course.delete({ where: { id: existing.id } }); // cascades enrollments, cycles, classes, waitlist, continuations
    console.log("Old test group deleted.");
  }

  // ---- find the cycle start: month-long cycle, exactly REMAINING classes still ahead ----
  const now = new Date();
  const today = todayInPlatformTz(now);
  let pick: { start: ReturnType<typeof addDays>; plan: NonNullable<ReturnType<typeof buildCyclePlan>> } | null = null;

  for (let back = 1; back <= 40; back++) {
    const start = addDays(today, -back);
    const plan = buildCyclePlan(toDateKey(start), DAYS, "MONTHLY");
    if (!plan) continue;
    const ahead = plan.sessionDates.filter((d) => platformWallClockToUtc(d, TIME) > now).length;
    if (ahead !== REMAINING) continue;
    // Among matches take the earliest end date (renewal opens 6 days before it).
    if (!pick || toDateKey(plan.endDate) < toDateKey(pick.plan.endDate)) pick = { start, plan };
  }
  if (!pick) throw new Error("Could not find a cycle start with exactly that many classes left. Try other GROUP_DAYS.");

  const { plan } = pick;
  const startDate = calendarDateToDate(pick.start);
  const endDate = calendarDateToDate(plan.endDate);
  const dueDate = calendarDateToDate(addDays(plan.endDate, 1));
  const total = PRICE * plan.sessionCount;
  const maxStudents = Number(process.env.MAX_STUDENTS || people.length);

  // ---- course (copies the look of the teacher's own "Physics in Motion" if it exists) ----
  const look = await prisma.course.findFirst({
    where: { teacherId: teacher.id, courseTitle: "Physics in Motion" },
    select: { thumbnailKey: true, introVideoKey: true },
  });

  const course = await prisma.course.create({
    data: {
      teacherId: teacher.id,
      courseTitle: TITLE,
      status: "APPROVED",
      type: "Group",
      category: "Extra Academic",
      subject: "Physics",
      grade: "Grade 10",
      board: "CBSE",
      experience: "Intermediate",
      language: "English",
      duration: "1 Hour",
      frequency: String(DAYS.length),
      timeSlot: "Evening",
      modules: "4 Modules",
      price: PRICE,
      objective: "Test group that is about to end (continue / close / waitlist tests).",
      description: "Test data: a recurring monthly group with the last classes of the cycle still ahead.",
      courseTags: "Physics, Grade 10, Test",
      thumbnailKey: look?.thumbnailKey ?? null,
      introVideoKey: look?.introVideoKey ?? null,
      groupMaxStudents: maxStudents,
      groupWaitlistLimit: 3,
      groupDays: DAYS,
      groupTime: TIME,
      groupMode: "OPEN",
      groupJoinMode: "MONTHLY_FIXED",
      groupKind: "RECURRING",
      groupRecurrence: "MONTHLY",
      groupAllowMidwayJoin: null,
      groupRegStartDate: calendarDateToDate(today), // registration open (needed for the waitlist)
      groupRegEndDate: null,
      groupStartDate: null,
      groupEndDate: null,
      groupAgeMin: 14,
      groupAgeMax: 16,
    },
  });

  // ---- enrollments + cycle + chat room + classes ----
  const stamp = Date.now();
  let held = 0;

  for (const p of people) {
    const enrollment = await prisma.enrollment.create({
      data: {
        studentId: p.studentId,
        parentId: p.parentId,
        teacherId: teacher.id,
        courseId: course.id,
        subject: "Physics",
        sessionsPerMonth: plan.sessionCount,
        noOfMonths: 1,
        ratePerSession: PRICE,
        monthlyRate: total,
        totalAmount: total,
        amountPaid: total,
        cycleStartDate: startDate,
        dueDate,
        status: "ACTIVE",
        teacherApprovedAt: startDate,
        adminApprovedAt: startDate,
        paidAt: startDate,
        scheduleDays: DAYS,
        scheduleTime: TIME,
        isLegacy: false,
        planType: "MONTHLY",
        sessionLengthMinutes: LENGTH_MIN,
        razorpayOrderId: `order_seedend_${stamp}_${p.studentId.slice(0, 8)}`,
        razorpayPaymentId: `pay_seedend_${stamp}_${p.studentId.slice(0, 8)}`,
      },
    });

    const cycle = await prisma.enrollmentCycle.create({
      data: {
        enrollmentId: enrollment.id,
        cycleNumber: 1,
        startDate,
        endDate,
        sessionCount: plan.sessionCount,
        ratePerSession: PRICE,
        price: total,
        paymentReference: enrollment.razorpayPaymentId,
      },
    });

    await prisma.chatRoom.create({
      data: {
        enrollmentId: enrollment.id,
        parentId: p.parentId,
        teacherId: teacher.id,
        courseId: course.id,
        studentId: p.studentId,
      },
    });

    const rows = plan.sessionDates.map((d, i) => {
      const startsAt = platformWallClockToUtc(d, TIME);
      const endsAt = new Date(startsAt.getTime() + LENGTH_MIN * 60_000);
      const base = {
        enrollmentId: enrollment.id,
        cycleId: cycle.id,
        sessionNumber: i + 1,
        teacherId: teacher.id,
        studentId: p.studentId,
        parentId: p.parentId,
        scheduledDate: calendarDateToDate(d),
        scheduledTime: TIME,
        startsAt,
        endsAt,
        lengthMinutes: LENGTH_MIN,
      };

      if (endsAt > now) return base; // still ahead: stays SCHEDULED

      held += 1;

      // Same shape the app writes for a normal held class that the parent accepted.
      return {
        ...base,
        status: "COMPLETED" as const,
        teacherStartedAt: startsAt,
        studentJoinedAt: startsAt,
        teacherEndedAt: endsAt,
        resolvedAt: endsAt,
        completedAt: endsAt,
        completedByRole: "SYSTEM",
        overlapSeconds: LENGTH_MIN * 60,
        countersAppliedAt: now,
        followUpAppliedAt: now,
        confirmation: "PARENT_ACCEPTED" as const,
        settledAt: now,
      };
    });

    await prisma.classSession.createMany({ data: rows });

    const doneRows = rows.filter((r) => "status" in r);
    const lastEnd = doneRows.length ? doneRows[doneRows.length - 1].endsAt : null;
    await prisma.enrollment.update({
      where: { id: enrollment.id },
      data: { sessionsCompletedInCycle: doneRows.length, lastClassAt: lastEnd, lastSessionMarkedAt: lastEnd },
    });
  }

  // ---- optional: queue the waitlist parents ----
  if (process.env.PRESEED_WAITLIST === "1") {
    let n = 0;
    for (const [email, name] of WAITLIST_CANDIDATES.slice(0, 3)) {
      const f = await findStudent(email, name);
      if (!f) { console.warn(`Waitlist: ${name} (${email}) not found, skipped.`); continue; }
      await prisma.groupWaitlistEntry.create({
        data: { courseId: course.id, parentId: f.parent.id, studentId: f.student.id, joinedAt: new Date(now.getTime() + n * 1000) },
      });
      n += 1;
    }
    console.log(`Waitlist: ${n} parent(s) queued.`);
  }

  // ---- make the Teacher's "continue?" notification fire now (the daily cron would do it at 03:30 UTC) ----
  if (process.env.SEND_PROMPT !== "0") {
    try {
      const { runGroupContinueSweep } = await import("../src/features/shared/server/groupContinue.service");
      const r = await runGroupContinueSweep(new Date());
      console.log(`Continue sweep: ${r.prompted} prompt(s) sent, ${r.reminded} reminder(s).`);
    } catch (e) {
      console.warn("Could not run the sweep here (run with --conditions=react-server). It will fire on the next daily cron, or call /api/cron/due-date-reminders. Reason:", (e as Error).message);
    }
  }

  const futureKeys = plan.sessionDates.filter((d) => platformWallClockToUtc(d, TIME) > now).map(toDateKey);
  console.log(`
Done: "${TITLE}" (${course.id})
Teacher:   ${TEACHER_EMAIL}
Students:  ${people.map((p) => p.name).join(", ")}  -> ${people.length} of ${maxStudents} seats${people.length >= maxStudents ? " (FULL)" : ""}
Cycle:     ${toDateKey(pick.start)} to ${toDateKey(plan.endDate)}  (${plan.sessionCount} classes: ${held / people.length} held, ${REMAINING} ahead)
Ahead:     ${futureKeys.join(", ")}
4th-last:  ${futureKeys[0]} ${TIME} IST - that class can't start until the Teacher answers
Renewal:   opens ${toDateKey(addDays(plan.endDate, -6))} (6 days before the cycle ends)
Waitlist:  parents 9, 10, 5 (Farhan, Nisha, Aditya, Diya) can join; limit is 3.
`);
}

main()
  .catch((e) => {
    console.error("FAILED:", e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
