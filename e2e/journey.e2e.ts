/**
 * One parent, one enrollment: availability, reschedule, leave, cancels,
 * missed classes and strikes. Runs against your LOCAL app and a TEST database.
 *
 * "Missed" classes need time to pass, so the script moves a class's start time
 * in the database, then uses the real screens / cron route for the outcome.
 */
import { test, expect, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { Client } from "pg";
import { existsSync, readFileSync, mkdirSync } from "node:fs";
import path from "node:path";

const ROOT = path.resolve(__dirname, "..");
// Same order Next.js uses: .env.local wins over .env. Shell variables win over both.
for (const f of [".env.local", ".env"]) {
  const file = path.join(ROOT, f);
  if (existsSync(file)) process.loadEnvFile(file);
}

const BASE = process.env.BASE_URL || "http://localhost:3000";
const PASS = process.env.E2E_PASS || "";
const DB_URL = process.env.DATABASE_URL || "";
const CRON = process.env.CRON_SECRET || "";
const LOOK = Number(process.env.LOOK ?? (process.env.HEADLESS === "1" ? 0 : 3000));

function dbTarget(): string {
  try {
    const u = new URL(DB_URL);
    return `${u.hostname}${u.pathname}`;
  } catch {
    return "(DATABASE_URL missing)";
  }
}

// This script creates data and edits class times: never allow production.
if (!/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?\/?$|^https:\/\/test\.learniee\.com\/?$/.test(BASE)) {
  throw new Error(`Refusing to run against ${BASE}. Use localhost or test.learniee.com.`);
}
if (!/learniee-test-db|^localhost\/|^127\.0\.0\.1\//.test(dbTarget())) {
  throw new Error(`Refusing to touch database ${dbTarget()}. It must be learniee-test-db or a local one.`);
}
if (!PASS) throw new Error("Set E2E_PASS first (PowerShell: $env:E2E_PASS='...')");
if (!CRON) throw new Error("CRON_SECRET is missing from .env.local / .env");

const EMAIL = { admin: "e2e-admin@example.com", teacher: "e2e-teacher@example.com", parent: "e2e-parent@example.com" };
type Role = keyof typeof EMAIL;

const RUN = String(Date.now()).slice(-6);
const CHILD = `Kid${RUN}`;
const COURSE = `E2E Journey ${RUN}`;

const IST = 330 * 60_000;
const istDate = (offset = 0) => new Date(Date.now() + IST + offset * 86_400_000).toISOString().slice(0, 10);
const weekday = (ymd: string) => new Date(`${ymd}T00:00:00Z`).getUTCDay();

let db: Client;
const ctx = {} as Record<Role, BrowserContext>;
const page = {} as Record<Role, Page>;
const S = { courseId: "", teacherId: "", studentId: "", parentId: "", enrollmentId: "", cycleId: "" };

/* ---------------------------------------------------------------- database */

type Row = {
  id: string; status: string; date: string; time: string; cancelledByRole: string | null; startsAt: number;
};
const COLS = `id, status::text, to_char("scheduledDate",'YYYY-MM-DD') AS date, "scheduledTime" AS time,
  "cancelledByRole", extract(epoch from "startsAt")*1000 AS "startsAt"`;

async function sessions(): Promise<Row[]> {
  const r = await db.query(`SELECT ${COLS} FROM "ClassSession" WHERE "enrollmentId"=$1 ORDER BY "startsAt"`, [S.enrollmentId]);
  return r.rows.map((x) => ({ ...x, startsAt: Number(x.startsAt) }));
}
const session = async (id: string) => (await sessions()).find((s) => s.id === id)!;

/** Untouched classes at least 4 days away, so no test step collides with another. */
const used = new Set<string>();
async function nextClass(): Promise<Row> {
  const s = (await sessions()).find(
    (x) => x.status === "SCHEDULED" && !used.has(x.id) && x.startsAt > Date.now() + 4 * 86_400_000,
  );
  if (!s) throw new Error("No untouched future class left in this cycle.");
  used.add(s.id);
  return s;
}

/** Makes a class start `minutes` from now (negative = it already started). */
async function moveStart(id: string, minutes: number) {
  await db.query(
    `WITH t AS (SELECT date_trunc('minute', now() AT TIME ZONE 'utc') + make_interval(mins => $2::int) AS s)
     UPDATE "ClassSession" c SET
       "startsAt" = t.s,
       "endsAt" = t.s + make_interval(mins => coalesce(c."lengthMinutes",30)),
       "scheduledDate" = date_trunc('day', t.s + interval '330 minutes'),
       "scheduledTime" = to_char(t.s + interval '330 minutes','HH24:MI')
     FROM t WHERE c.id = $1`,
    [id, minutes],
  );
}

/** Pushes a finished class `days` into the past so today's date is free again. */
async function park(id: string, days: number) {
  await db.query(
    `UPDATE "ClassSession" SET "startsAt"="startsAt" - make_interval(days => $2::int),
       "endsAt"="endsAt" - make_interval(days => $2::int),
       "scheduledDate"="scheduledDate" - make_interval(days => $2::int) WHERE id=$1`,
    [id, days],
  );
}

const count = async (sql: string, params: unknown[]) => Number((await db.query(sql, params)).rows[0].n);
const teacherStrikes = () =>
  count(`SELECT count(*) n FROM "TeacherStrike" WHERE "enrollmentId"=$1 AND "waivedAt" IS NULL`, [S.enrollmentId]);
const parentStrikes = () =>
  count(`SELECT count(*) n FROM "ParentStrike" WHERE "enrollmentId"=$1 AND "waivedAt" IS NULL`, [S.enrollmentId]);

/* ----------------------------------------------------------------- browser */

/** Shows what is happening on the screen, then waits so you can look. */
async function look(role: Role, message: string) {
  const p = page[role];
  console.log(`   [${role}] ${message}`);
  await p.bringToFront();
  await p
    .evaluate(
      ([text]) => {
        document.getElementById("e2e-banner")?.remove();
        const el = document.createElement("div");
        el.id = "e2e-banner";
        el.textContent = text;
        el.style.cssText =
          "position:fixed;left:12px;bottom:12px;z-index:2147483647;max-width:640px;background:#111;color:#fff;padding:12px 16px;border-radius:10px;font:600 15px/1.4 sans-serif;pointer-events:none";
        document.body.appendChild(el);
      },
      [`${role.toUpperCase()}: ${message}`],
    )
    .catch(() => undefined);
  await p.waitForTimeout(LOOK);
  mkdirSync(path.join(__dirname, "journey-shots"), { recursive: true });
  await p.screenshot({ path: path.join(__dirname, "journey-shots", `${String(++shot).padStart(2, "0")}-${role}.png`) });
  await p.evaluate(() => document.getElementById("e2e-banner")?.remove()).catch(() => undefined);
}
let shot = 0;

async function open(role: Role, url: string) {
  await page[role].bringToFront();
  await page[role].goto(url, { waitUntil: "domcontentloaded" });
  // The realtime stream can keep the network busy, so don't insist on "idle".
  await page[role].waitForLoadState("networkidle", { timeout: 8_000 }).catch(() => undefined);
}

async function call<T = any>(role: Role, method: "get" | "post" | "put" | "patch", url: string, data?: unknown): Promise<T> {
  const res = await ctx[role].request[method](url, data ? { data } : undefined);
  const text = await res.text();
  expect(res.ok(), `${method.toUpperCase()} ${url} -> ${res.status()} ${text.slice(0, 400)}`).toBe(true);
  return JSON.parse(text) as T;
}

async function runSweep() {
  const res = await ctx.admin.request.get("/api/cron/resolve-sessions", { headers: { Authorization: `Bearer ${CRON}` } });
  expect(res.ok(), `cron sweep -> ${res.status()} ${await res.text()}`).toBe(true);
}

async function login(browser: Browser, role: Role) {
  ctx[role] = await browser.newContext();
  page[role] = await ctx[role].newPage();
  await open(role, "/login");
  await page[role].getByLabel("Email or phone number").fill(EMAIL[role]);
  await page[role].getByLabel("Password", { exact: true }).fill(PASS);
  await page[role].getByRole("button", { name: "Log In" }).click();
  await page[role].waitForURL(new RegExp(`/${role}(/|\\?|$)`));
}

/** Parent cancels / teacher cancels from the class page. */
async function cancelFromPage(role: "parent" | "teacher", id: string, reason: string) {
  const p = page[role];
  await open(role, `/${role}/classes/${id}/${role === "parent" ? "join" : "start"}`);
  await p.getByRole("button", { name: "Cancel this session" }).click();
  await p.getByPlaceholder("Reason (optional)").fill(reason);
  await look(role, `About to cancel: ${reason}`);
  await p.getByRole("button", { name: "Yes, cancel it" }).click();
  await expect.poll(async () => (await session(id)).status).toMatch(/^CANCELLED/);
}

/** Teacher starts and ends the class; the student never joins. */
async function studentMisses(id: string) {
  await moveStart(id, -12);
  const p = page.teacher;
  await open("teacher", `/teacher/classes/${id}/start`);
  await p.getByRole("button", { name: /^Start/ }).click();
  await look("teacher", "Class started 12 min ago, student has not joined");
  await p.getByRole("button", { name: /student absent/ }).click();
  await expect.poll(async () => (await session(id)).status).not.toBe("SCHEDULED");
}

/**
 * Closes what earlier runs of THIS script left behind (only "E2E Journey" courses
 * and the test teacher's leave), so their leave and booked times don't block this run.
 */
async function cleanupOldRuns() {
  const old = `SELECT e.id FROM "Enrollment" e JOIN "Course" c ON c.id = e."courseId"
               WHERE c."courseTitle" LIKE 'E2E Journey %'`;
  await db.query(
    `UPDATE "ClassSession" SET status='CANCELLED', "followUpAppliedAt"=coalesce("followUpAppliedAt", now())
     WHERE status IN ('SCHEDULED','PENDING_RESCHEDULE') AND "enrollmentId" IN (${old})`,
  );
  await db.query(`UPDATE "Enrollment" SET status='CANCELLED' WHERE id IN (${old})`);
  await db.query(
    `DELETE FROM "LeaveRequest" WHERE "teacherId" IN (SELECT id FROM "Teacher" WHERE email=$1)`,
    [EMAIL.teacher],
  );
}

/* ------------------------------------------------------------------- tests */

test.describe.configure({ mode: "serial" });

test.beforeAll(async ({ browser }) => {
  console.log(`App: ${BASE}\nDatabase: ${dbTarget()}\nRun id: ${RUN}`);
  const url = new URL(DB_URL);
  url.searchParams.delete("sslmode");
  const ca = path.join(ROOT, "certs/rds-global-bundle.pem");
  db = new Client({
    connectionString: url.toString(),
    ssl: process.env.DATABASE_SSL === "false" ? false : { ca: readFileSync(ca).toString(), rejectUnauthorized: true },
  });
  await db.connect();
  await cleanupOldRuns();
  for (const role of Object.keys(EMAIL) as Role[]) await login(browser, role);
});

test.afterAll(async () => {
  for (const c of Object.values(ctx)) await c.close();
  await db?.end();
});

test("01 teacher sets availability; admin approves a new course", async () => {
  const slots = [0, 1, 2, 3, 4, 5, 6].map((d) => ({ dayOfWeek: d, startTime: "06:00", endTime: "23:00" }));
  await call("teacher", "put", "/api/teacher/availability", { slots });
  await open("teacher", "/teacher/calendar?tab=availability");
  await look("teacher", "Weekly availability: every day 6 AM to 11 PM");

  const made = await call("teacher", "post", "/api/teacher/course", {
    category: "Extra Academic", timeSlot: "Evening", subject: "Mathematics", grade: "Grade 8", board: "CBSE",
    experience: "Beginner", duration: "30 Minutes", type: "Individual", language: "English",
    frequency: "3 Days a Week", courseTitle: COURSE, objective: "E2E journey", description: "Automated journey test.",
    modules: "No Modules", courseTags: "e2e", price: "100", certificateEnabled: false,
  });
  S.courseId = made.course.id;
  await call("admin", "patch", `/api/admin/courses/${S.courseId}/approval`, { status: "APPROVED" });
  const list = await call("parent", "get", "/api/parent/courses");
  S.teacherId = list.courses.find((c: any) => c.id === S.courseId).teacherId;

  // A new child every run, so leave and strikes from older runs don't interfere.
  const kid = await call("parent", "post", "/api/parent/students", {
    firstName: CHILD, lastName: "Test", age: 12, standard: "Grade 8", board: "CBSE",
  });
  S.studentId = kid.studentId;
  S.parentId = (await db.query(`SELECT "parentId" FROM "Student" WHERE id=$1`, [S.studentId])).rows[0].parentId;
});

test("02 parent enrolls (Mon, Wed, Fri) and pays from the wallet", async () => {
  const p = page.parent;
  await open("parent", `/parent/courses/${S.courseId}?mode=enroll&studentId=${S.studentId}`);
  await look("parent", "Course page: enrolling for " + CHILD);
  await p.getByRole("button", { name: /^Weekly/ }).click();
  for (const d of ["Mon", "Wed", "Fri"]) await p.getByRole("button", { name: d, exact: true }).click();

  // Earlier runs keep their times booked, so pick a different one each run.
  const times = p.getByRole("button", { name: /^\d{1,2}:\d{2}\s?[AP]M$/i });
  await expect(times.first()).toBeVisible();
  const taken = await count(`SELECT count(*) n FROM "Enrollment" WHERE "teacherId"=$1`, [S.teacherId]);
  await times.nth((taken * 2 + 2) % (await times.count())).click();
  await p.getByRole("button", { name: "Continue" }).click();
  await p.getByLabel("Start date").fill(istDate(1));
  await p.getByRole("button", { name: "Continue" }).click();
  await p.getByRole("checkbox", { name: /Use wallet balance/ }).check();
  await look("parent", "Check the plan, total and wallet payment");
  await p.getByRole("button", { name: /Pay .* from wallet/ }).click();

  await expect
    .poll(async () => {
      const r = await db.query(
        `SELECT id FROM "Enrollment" WHERE "studentId"=$1 AND "courseId"=$2`, [S.studentId, S.courseId]);
      S.enrollmentId = r.rows[0]?.id ?? "";
      return S.enrollmentId;
    }, { message: "Enrollment was not created. Look at the error on the pay step (wallet low? time taken?)." })
    .not.toBe("");
  await look("parent", "Paid. Waiting for teacher and admin approval");

  await call("teacher", "patch", `/api/teacher/enrollments/${S.enrollmentId}/approval`, { action: "APPROVE" });
  await call("admin", "patch", `/api/admin/enrollments/${S.enrollmentId}/approval`, { action: "APPROVE" });
  expect((await sessions()).length).toBeGreaterThanOrEqual(9);
  await open("parent", "/parent/calendar");
  await look("parent", "Approved: Mon/Wed/Fri classes are on the calendar");
});

test("03 availability: a booked time cannot be removed", async () => {
  const p = page.teacher;
  await open("teacher", "/teacher/calendar?tab=availability");
  await p.getByRole("checkbox", { name: "Monday" }).uncheck();
  await p.getByRole("button", { name: "Save availability" }).click();
  await expect(p.getByText(/book/i).last()).toBeVisible();
  await look("teacher", "EXPECTED: Monday cannot be removed, a student is booked on it");
  const saved = await call("teacher", "get", "/api/teacher/availability");
  expect(saved.slots.some((s: any) => s.dayOfWeek === 1), "Monday was removed despite a booking").toBe(true);
});

test("04 reschedule: parent asks, teacher approves", async () => {
  const s = await nextClass();
  const p = page.parent;
  await open("parent", `/parent/reschedule?tab=reschedule&new=${s.id}`);
  await p.locator("#rs-s").selectOption(s.id).catch(() => {
    throw new Error(`Class ${s.date} is not in the dialog's list (it shows the next 12 classes of this + next month).`);
  });

  // A Tue/Thu/Sat/Sun date, so it can't clash with this child's own class days.
  let target = "";
  for (let i = 3; i <= 25 && !target; i++) {
    const d = istDate(i);
    if ([1, 3, 5].includes(weekday(d))) continue;
    const o = await call("parent", "get", `/api/parent/class-sessions/${s.id}/reschedule-options?date=${d}`);
    if (o.times?.length) target = d;
  }
  expect(target, "no free date to reschedule to").not.toBe("");
  await p.locator("#rs-d").fill(target);
  await expect(p.locator("#rs-t")).toBeEnabled();
  await p.locator("#rs-t").selectOption({ index: 1 });
  await p.locator("#rs-r").fill("School function that day");
  await look("parent", `Reschedule ${s.date} to ${target}`);
  await p.getByRole("button", { name: "Send request" }).click();
  await expect
    .poll(() => count(`SELECT count(*) n FROM "RescheduleRequest" WHERE "classSessionId"=$1`, [s.id]))
    .toBe(1);
  await look("parent", "Request sent, waiting for the teacher");

  await open("teacher", "/teacher/reschedule?tab=reschedule");
  await look("teacher", "Teacher sees the request");
  const row = page.teacher.locator("div.grid").filter({ hasText: CHILD }).last();
  await row.getByRole("button", { name: "Approve" }).click();
  await expect.poll(async () => (await session(s.id)).date).toBe(target);
  await open("parent", "/parent/calendar");
  await look("parent", `Calendar: class moved from ${s.date} to ${target}`);
});

test("05 parent leave: the class on that day moves to the end of the plan", async () => {
  const s = await nextClass();
  const last = (await sessions()).at(-1)!;
  const p = page.parent;
  await open("parent", "/parent/reschedule?tab=leave");
  await p.getByLabel("Child").selectOption(S.studentId);
  await p.getByLabel("From").fill(s.date);
  await p.getByLabel("To", { exact: true }).fill(s.date);
  await p.getByLabel("Reason").fill("Family trip");
  await look("parent", `Leave for ${s.date} (that day has a class)`);
  await p.getByRole("button", { name: "Save leave" }).click();
  await expect.poll(async () => (await session(s.id)).date).not.toBe(s.date);
  const moved = await session(s.id);
  expect(moved.date > last.date, `moved to ${moved.date}, expected after ${last.date}`).toBe(true);
  expect(await parentStrikes()).toBe(0);
  await look("parent", `Saved. Class moved from ${s.date} to ${moved.date}; no strike`);
});

test("06 teacher leave: admin approves, the class moves", async () => {
  const s = await nextClass();
  const p = page.teacher;
  await open("teacher", "/teacher/reschedule?tab=leave");
  await p.locator("#leave-from").fill(s.date);
  await p.locator("#leave-to").fill(s.date);
  await p.locator("#leave-reason").fill(`Exam duty ${RUN}`);
  await look("teacher", `Teacher asks for leave on ${s.date}`);
  await p.getByRole("button", { name: "Send to admin" }).click();
  let leaveId = "";
  await expect
    .poll(async () => {
      const r = await db.query(`SELECT id FROM "LeaveRequest" WHERE reason=$1`, [`Exam duty ${RUN}`]);
      return (leaveId = r.rows[0]?.id ?? "");
    })
    .not.toBe("");
  await open("admin", "/admin/leave-requests");
  await look("admin", "Leave request waiting for approval");
  await call("admin", "patch", `/api/admin/leave-requests/${leaveId}`, { action: "APPROVE", adminNote: "ok" });
  await expect.poll(async () => (await session(s.id)).date).not.toBe(s.date);
  expect(await teacherStrikes(), "approved leave must not give a strike").toBe(0);
  await open("teacher", "/teacher/calendar");
  await look("teacher", `Approved. Class moved from ${s.date} to ${(await session(s.id)).date}; no strike`);
});

test("07 parent cancels early, then late (under 4 hours)", async () => {
  const early = await nextClass();
  await cancelFromPage("parent", early.id, "Early cancel (days ahead)");
  expect((await session(early.id)).status).toBe("CANCELLED");
  await look("parent", "Early cancel: CANCELLED, does not count");

  const late = await nextClass();
  await moveStart(late.id, 120);
  await cancelFromPage("parent", late.id, "Late cancel (2 hours ahead)");
  expect((await session(late.id)).status).toBe("CANCELLED_LATE");
  expect(await parentStrikes(), "a cancel is not a strike").toBe(0);
  await look("parent", "Late cancel: CANCELLED (LATE), still counts; no strike");
  await park(late.id, 1);
});

test("08 first missed class: warning, parent strike, pick a new date", async () => {
  const s = await nextClass();
  await studentMisses(s.id);
  await expect.poll(async () => (await session(s.id)).status).toBe("PENDING_RESCHEDULE");
  expect(await parentStrikes()).toBe(1);
  await look("teacher", "First miss: class held, 1 parent strike");

  const p = page.parent;
  await open("parent", `/parent/classes/${s.id}/join`);
  await look("parent", "Parent is asked to pick a new date");
  const dateInput = p.getByLabel("Date", { exact: true });
  const timeSelect = p.locator("label").filter({ hasText: /^Time/ }).locator("select");
  let picked = "";
  for (let i = 2; i <= 25 && !picked; i++) {
    const d = istDate(i);
    if ([1, 3, 5].includes(weekday(d))) continue;
    const o = await call("parent", "get", `/api/parent/class-sessions/${s.id}/reschedule-options?date=${d}`);
    const taken = (await sessions()).some((x) => x.date === d);
    if (o.times?.length && !taken) picked = d;
  }
  expect(picked, "no free date for the missed class").not.toBe("");
  await dateInput.fill(picked);
  await expect(timeSelect).toBeEnabled();
  await timeSelect.selectOption({ index: 1 });
  await look("parent", `New date ${picked}`);
  await p.getByRole("button", { name: "Confirm new date" }).click();
  await expect.poll(async () => (await session(s.id)).status).toBe("SCHEDULED");
  await look("parent", "Class is scheduled again");
});

test("09 second missed class in the same cycle: counts as done", async () => {
  const s = await nextClass();
  await studentMisses(s.id);
  await expect.poll(async () => (await session(s.id)).status).toBe("STUDENT_NO_SHOW");
  expect(await parentStrikes(), "no second strike row for the repeat miss").toBe(1);
  await open("parent", `/parent/classes/${s.id}/join`);
  await look("parent", "Second miss: Student absent, class is used up, no new date");
  await park(s.id, 2);
});

test("10 teacher does not show up: teacher strike + make-up class", async () => {
  const s = await nextClass();
  const before = (await sessions()).length;
  await moveStart(s.id, 5);
  await open("parent", `/parent/classes/${s.id}/join`);
  await page.parent.getByRole("button", { name: /^Join/ }).click();
  // Wait until the join is saved before changing the clock.
  await expect
    .poll(() => count(`SELECT count(*) n FROM "ClassSession" WHERE id=$1 AND "studentJoinedAt" IS NOT NULL`, [s.id]))
    .toBe(1);
  await look("parent", "Student joined, teacher never does");
  await moveStart(s.id, -60); // the class is now over
  await runSweep();
  await expect.poll(async () => (await session(s.id)).status).toBe("TEACHER_NO_SHOW");
  expect(await teacherStrikes()).toBe(1);
  expect((await sessions()).length, "a make-up class should be added").toBe(before + 1);
  await open("parent", `/parent/classes/${s.id}/join`);
  await look("parent", "Teacher absent: make-up class added");
  await park(s.id, 3);
});

test("11 teacher cancels: second teacher strike + make-up", async () => {
  const s = await nextClass();
  const before = (await sessions()).length;
  await cancelFromPage("teacher", s.id, "Teacher unwell");
  expect((await session(s.id)).status).toBe("CANCELLED");
  await expect.poll(teacherStrikes).toBe(2);
  expect((await sessions()).length).toBe(before + 1);
  await look("teacher", "Cancelled by teacher: strike 2 (admin is alerted) and a make-up");
});

test("12 nobody joins: class is held, no strike", async () => {
  const s = await nextClass();
  await moveStart(s.id, -60);
  await runSweep();
  await expect.poll(async () => (await session(s.id)).status).toBe("PENDING_RESCHEDULE");
  expect(await teacherStrikes()).toBe(2);
  expect(await parentStrikes()).toBe(1);
  await open("parent", `/parent/classes/${s.id}/join`);
  await look("parent", "Nobody joined: held for a new date, no strike for anyone");
  await park(s.id, 4);
});

test("13 admin sees the strikes and waives the parent strike", async () => {
  const p = page.admin;
  await open("admin", "/admin/teacher-strikes");
  await look("admin", "Teacher strikes: 2 for this run's enrollment");
  await open("admin", "/admin/parent-strikes");
  await look("admin", "Parent strikes: 1 for " + CHILD);
  await p.getByRole("row").filter({ hasText: CHILD }).getByRole("button", { name: /Waive/ }).click();
  await p.locator("#admin-reason").fill("Family emergency");
  await p.getByRole("button", { name: "Waive strike", exact: true }).click();
  await expect.poll(parentStrikes).toBe(0);
  await look("admin", "Waived: the parent gets this cycle's chance back");
  await open("parent", "/parent/my-classes");
  await look("parent", "Final state of My Classes. Journey complete");
});

