/**
 * TEST ONLY. Finishes the CURRENT batch (cycle 1) of the group made by
 * seedGroupEnding.ts, after you have answered "Continue" and some parents renewed:
 *   1. marks the classes still ahead in cycle 1 as held and accepted
 *      (cycle 2 of renewed students is not touched),
 *   2. runs the app's own cycle close for cycle 1 of every ACTIVE student:
 *        renewed     -> stays ACTIVE on cycle 2
 *        not renewed -> enrollment becomes COMPLETED, the seat is freed
 *      and the Teacher payout for cycle 1 is released,
 *   3. runs the waitlist so the free seat is offered to the first parent in line.
 *
 *   docker compose --profile tools run --rm migrate npx tsx --conditions=react-server scripts/endGroupCycle.ts
 *
 * Optional env: GROUP_TITLE (default "[TEST] Group Ending Soon - Physics"), CYCLE (default 1).
 * Safe to re-run: a closed cycle is skipped. Not reversible; test group only.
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

const TITLE = process.env.GROUP_TITLE || "[TEST] Group Ending Soon - Physics";
const CYCLE = Number(process.env.CYCLE || 1);

async function main() {
  // Loaded after the DB check so app code never touches a non-test DB.
  const { closeCycleIfDue } = await import("../src/features/shared/server/cycleClose.service");
  const { advanceGroupWaitlist } = await import("../src/features/shared/server/groupWaitlist.service");

  const course = await prisma.course.findFirst({ where: { courseTitle: TITLE, type: "Group" } });
  if (!course) {
    console.error(`Group not found: ${TITLE}`);
    process.exit(1);
  }

  const enrollments = await prisma.enrollment.findMany({
    where: { courseId: course.id, status: "ACTIVE", isLegacy: false },
    include: {
      student: { select: { firstName: true } },
      cycles: { where: { cycleNumber: CYCLE, status: "OPEN" } },
    },
  });

  const targets = enrollments.filter((e) => e.cycles.length === 1);
  if (targets.length === 0) {
    console.error(`No ACTIVE enrollment with an OPEN cycle ${CYCLE}. Already ended?`);
    process.exit(1);
  }

  const now = new Date();

  // 1. Finish the remaining classes of this cycle only.
  for (const e of targets) {
    const cycle = e.cycles[0];
    const left = await prisma.classSession.findMany({ where: { cycleId: cycle.id, status: "SCHEDULED" } });

    for (const s of left) {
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
    console.log(`${e.student.firstName}: ${left.length} class(es) finished.`);
  }

  // 2. The app's own close: renewed stay ACTIVE, the rest become COMPLETED.
  for (const e of targets) {
    const r = await closeCycleIfDue(e.cycles[0].id, now);
    console.log(`${e.student.firstName} cycle ${CYCLE}: ${r.closed ? `closed, ${r.countedSessions} counted` : "not closed"}`);
  }

  // 3. Offer the freed seat(s) to the waitlist.
  await advanceGroupWaitlist(course.id, new Date());

  // Summary
  const all = await prisma.enrollment.findMany({
    where: { courseId: course.id },
    select: { status: true, student: { select: { firstName: true } }, cycles: { select: { cycleNumber: true, status: true } } },
  });
  console.log("\nEnrollments:");
  for (const e of all) console.log(`  ${e.student.firstName}: ${e.status}  cycles ${e.cycles.map((c) => `${c.cycleNumber}:${c.status}`).join(" ")}`);

  const wl = await prisma.groupWaitlistEntry.findMany({
    where: { courseId: course.id },
    orderBy: { joinedAt: "asc" },
    select: { status: true, offerExpiresAt: true, student: { select: { firstName: true } } },
  });
  console.log("Waitlist:");
  for (const w of wl) console.log(`  ${w.student.firstName}: ${w.status}${w.offerExpiresAt ? ` (offer until ${w.offerExpiresAt.toISOString()})` : ""}`);
}

main()
  .catch((e) => {
    console.error("FAILED:", e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
