/**
 * TEST ONLY. Creates 2 approved group classes whose registration window is
 * open today, so a parent can see and book them on test.learniee.com.
 *
 * Run (test server, from ~/app, after rebuilding the migrate image):
 *   docker compose --profile tools run --rm migrate npx tsx scripts/seedGroupClasses.ts
 *
 * Optional env: TEACHER_EMAIL (default e2e-teacher@example.com; falls back to the
 * first APPROVED teacher). Safe to re-run: classes are matched by title.
 */
import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { readFileSync } from "fs";
import path from "path";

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

/** Today's IST calendar date as a UTC-midnight Date (how DATE columns are stored). */
function istToday(): Date {
  const key = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date()); // YYYY-MM-DD
  const [y, m, d] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function plusDays(base: Date, n: number): Date {
  return new Date(base.getTime() + n * 86_400_000);
}

async function main() {
  const email = process.env.TEACHER_EMAIL || "e2e-teacher@example.com";
  const teacher =
    (await prisma.teacher.findFirst({ where: { email, approvalStatus: "APPROVED" } })) ??
    (await prisma.teacher.findFirst({ where: { approvalStatus: "APPROVED" }, orderBy: { createdAt: "asc" } }));

  if (!teacher) {
    console.error("No APPROVED teacher found. Run scripts/seedE2E.ts first, or set TEACHER_EMAIL.");
    process.exit(1);
  }
  console.log(`Teacher: ${teacher.email}`);

  const today = istToday();

  const common = {
    teacherId: teacher.id,
    status: "APPROVED" as const,
    type: "Group",
    category: "Academics",
    subject: "Mathematics",
    board: "CBSE",
    language: "English",
    duration: "1 Hour",
    groupRegStartDate: today,
  };

  const groups = [
    {
      ...common,
      courseTitle: "[TEST] Maths Group - Grade 6-8 (one-time)",
      grade: "Grade 6",
      description: "Test group class: one-time, registration open now.",
      objective: "Test data for group-class registration.",
      price: 300,
      groupMaxStudents: 6,
      groupWaitlistLimit: 3,
      groupDays: [1, 3], // Mon, Wed
      groupTime: "17:00",
      groupKind: "ONE_TIME" as const,
      groupRecurrence: null,
      groupMode: "TIME_BOUND" as const,
      groupJoinMode: null, // no mid-way joining: classes begin after registration closes
      groupAllowMidwayJoin: false,
      groupRegEndDate: plusDays(today, 14),
      groupStartDate: plusDays(today, 21),
      groupEndDate: plusDays(today, 21 + 35),
      groupAgeMin: 8,
      groupAgeMax: 14,
    },
    {
      ...common,
      courseTitle: "[TEST] Maths Group - Grade 4-6 (weekly)",
      grade: "Grade 4",
      description: "Test group class: recurring weekly, registration open now.",
      objective: "Test data for group-class registration.",
      price: 250,
      groupMaxStudents: 8,
      groupWaitlistLimit: 2,
      groupDays: [2, 4], // Tue, Thu
      groupTime: "18:30",
      groupKind: "RECURRING" as const,
      groupRecurrence: "WEEKLY" as const,
      groupMode: "OPEN" as const,
      groupJoinMode: "ANYTIME" as const,
      groupAllowMidwayJoin: null,
      groupRegEndDate: plusDays(today, 30),
      groupStartDate: null,
      groupEndDate: null,
      groupAgeMin: 6,
      groupAgeMax: 12,
    },
  ];

  for (const g of groups) {
    const existing = await prisma.course.findFirst({
      where: { teacherId: teacher.id, courseTitle: g.courseTitle },
    });

    if (existing) {
      await prisma.course.update({ where: { id: existing.id }, data: g });
      console.log(`Updated: ${g.courseTitle}  (${existing.id})`);
    } else {
      const c = await prisma.course.create({ data: g });
      console.log(`Created: ${g.courseTitle}  (${c.id})`);
    }
  }

  console.log(`\nRegistration open ${today.toISOString().slice(0, 10)} to +14 / +30 days. Parent: e2e-parent@example.com`);
}

main()
  .catch((e) => {
    console.error("FAILED:", e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
