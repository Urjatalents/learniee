/**
 * TEST ONLY. Replays the end of a one-time group class so the real end-of-group
 * flow runs and the Teacher gets the notifications:
 *   1. moves the whole group back in time so its last class was yesterday,
 *   2. marks every class of the group's ACTIVE enrollments as held and accepted,
 *   3. runs the app's own cycle close (closeCycleIfDue), which completes the
 *      enrollments and releases the payout.
 * Teacher gets: "Enrollment completed" (per student) and "A cycle just completed".
 *
 * Only ACTIVE enrollments have classes, so approve the waiting ones first
 * (Admin > Enrollment approvals). Not reversible; use it on a test group only.
 *
 *   docker compose --profile tools run --rm migrate npx tsx --conditions=react-server scripts/endGroupClass.ts
 *
 * Optional env: GROUP_TITLE (default "[TEST] Maths Group - Grade 6-8 (one-time)").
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

const DAY = 86_400_000;
const shiftDate = (d: Date | null, n: number) => (d ? new Date(d.getTime() + n * DAY) : d);

const prisma = new PrismaClient({
  adapter: new PrismaPg({
    connectionString: url,
    ssl: {
      ca: readFileSync(path.join(process.cwd(), "certs/rds-global-bundle.pem")).toString(),
      rejectUnauthorized: true,
    },
  }),
});

async function main() {
  // Loaded after the checks above so the app code never touches a non-test DB.
  const { closeCycleIfDue } = await import("../src/features/shared/server/cycleClose.service");

  const title = process.env.GROUP_TITLE || "[TEST] Maths Group - Grade 6-8 (one-time)";
  const course = await prisma.course.findFirst({ where: { courseTitle: title, type: "Group" } });

  if (!course) {
    console.error(`Group not found: ${title}`);
    process.exit(1);
  }

  const enrollments = await prisma.enrollment.findMany({
    where: { courseId: course.id, status: "ACTIVE", isLegacy: false },
    include: { cycles: true },
  });

  if (enrollments.length === 0) {
    console.error("No ACTIVE enrollments with classes. Approve the waiting enrollments first (Admin > Enrollment approvals).");
    process.exit(1);
  }

  const sessions = await prisma.classSession.findMany({
    where: { enrollmentId: { in: enrollments.map((e) => e.id) } },
    orderBy: { scheduledDate: "asc" },
  });

  if (sessions.length === 0) {
    console.error("The ACTIVE enrollments have no classes yet.");
    process.exit(1);
  }

  // 1. Move everything back so the last class was yesterday (IST date, UTC midnight).
  const todayKey = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
  const [y, m, d] = todayKey.split("-").map(Number);
  const yesterday = Date.UTC(y, m - 1, d) - DAY;
  const last = sessions[sessions.length - 1].scheduledDate.getTime();
  const shift = Math.round((yesterday - last) / DAY); // negative = move back

  console.log(`${title}: ${enrollments.length} enrollment(s), ${sessions.length} class(es), shifting ${shift} day(s).`);

  if (shift !== 0) {
    await prisma.$transaction(
      async (tx) => {
        await tx.course.update({
          where: { id: course.id },
          data: {
            groupStartDate: shiftDate(course.groupStartDate, shift),
            groupEndDate: shiftDate(course.groupEndDate, shift),
            groupRegStartDate: shiftDate(course.groupRegStartDate, shift),
            groupRegEndDate: shiftDate(course.groupRegEndDate, shift),
          },
        });

        for (const e of enrollments) {
          await tx.enrollment.update({
            where: { id: e.id },
            data: { cycleStartDate: shiftDate(e.cycleStartDate, shift)!, dueDate: shiftDate(e.dueDate, shift)! },
          });

          for (const c of e.cycles) {
            await tx.enrollmentCycle.update({
              where: { id: c.id },
              data: { startDate: shiftDate(c.startDate, shift)!, endDate: shiftDate(c.endDate, shift)! },
            });
          }
        }

        for (const s of sessions) {
          await tx.classSession.update({
            where: { id: s.id },
            data: {
              scheduledDate: shiftDate(s.scheduledDate, shift)!,
              startsAt: shiftDate(s.startsAt, shift),
              endsAt: shiftDate(s.endsAt, shift),
            },
          });
        }
      },
      { timeout: 60_000 },
    );
  }

  // 2. Mark every class as held and already accepted by the parent.
  const now = new Date();
  const fresh = await prisma.classSession.findMany({ where: { id: { in: sessions.map((s) => s.id) } } });

  for (const s of fresh) {
    if (s.status !== "SCHEDULED") continue;

    const startsAt = s.startsAt ?? now;
    const endsAt = s.endsAt ?? new Date(startsAt.getTime() + 60 * 60_000);

    await prisma.classSession.update({
      where: { id: s.id },
      data: {
        status: "COMPLETED",
        teacherStartedAt: startsAt,
        studentJoinedAt: startsAt,
        teacherEndedAt: endsAt,
        resolvedAt: endsAt,
        completedAt: endsAt,
        completedByRole: "SYSTEM",
        overlapSeconds: Math.round((endsAt.getTime() - startsAt.getTime()) / 1000),
        countersAppliedAt: now,
        followUpAppliedAt: now,
        confirmation: "PARENT_ACCEPTED",
        settledAt: now,
      },
    });
  }

  // 3. The app's own close: counts the classes, completes the enrollments,
  //    notifies the Teacher and releases the payout.
  for (const e of enrollments) {
    for (const c of e.cycles) {
      const r = await closeCycleIfDue(c.id, now);
      console.log(`Enrollment ${e.id.slice(0, 8)} cycle ${c.cycleNumber}: ${r.closed ? `closed, ${r.countedSessions} counted` : "not closed"}`);
    }
  }

  console.log("\nDone. Check the Teacher's notifications and /teacher/group-classes.");
}

main()
  .catch((e) => {
    console.error("FAILED:", e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
