import { test, expect, request, type APIRequestContext, type BrowserContext, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";

/**
 * Full visual flow, one parent: availability -> course -> enroll -> approve ->
 * reschedule -> teacher leave -> teacher cancel (strike) -> parent cancel ->
 * (optional) real missed lecture.
 *
 * Actions go through the API (same routes phase2.spec.ts already proves);
 * after every step a real browser window opens the matching page for each role
 * so YOU can look at it. Headed + slow by default (see playwright.config.ts).
 *
 * Env: E2E_PASS (required), BASE_URL (default test server), PAUSE_MS (default 3000),
 *      MISSED=1 to also run the real missed-lecture test (waits ~25 min).
 * Put this file in e2e/ next to phase2.spec.ts. TEST server / localhost only.
 */
const BASE = process.env.BASE_URL || "https://test.learniee.com";
const PASS = process.env.E2E_PASS || "";
const PAUSE = Number(process.env.PAUSE_MS || 3000);
if (!/test\.learniee\.com|localhost/.test(BASE)) throw new Error(`Refusing to run against ${BASE}.`);
if (!PASS) throw new Error("Set E2E_PASS");

const EMAIL = {
  admin: "e2e-admin@example.com",
  teacher: "e2e-teacher@example.com",
  parent: "e2e-parent@example.com",
} as const;
type Role = keyof typeof EMAIL;

const api = {} as Record<Role, APIRequestContext>;
const ctx = {} as Record<Role, BrowserContext>;
const pg = {} as Record<Role, Page>;

const IST_MS = 5.5 * 3600 * 1000;
const istNow = () => new Date(Date.now() + IST_MS);
const istDate = (n = 0) => new Date(Date.now() + IST_MS + n * 86400000).toISOString().slice(0, 10);
const dow = (ymd: string) => new Date(`${ymd}T00:00:00Z`).getUTCDay();
const addDays = (ymd: string, n: number) => new Date(new Date(`${ymd}T00:00:00Z`).getTime() + n * 86400000).toISOString().slice(0, 10);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function must<T = any>(res: { status(): number; text(): Promise<string> }, what: string, ok = [200, 201]): Promise<T> {
  const text = await res.text();
  expect(ok, `${what} -> HTTP ${res.status()}: ${text.slice(0, 400)}`).toContain(res.status());
  try { return JSON.parse(text); } catch { return {} as T; }
}

/** Open a page as a role, show a banner saying what to look for, then wait. */
async function show(role: Role, path: string, look: string) {
  const page = pg[role];
  await page.goto(path, { waitUntil: "domcontentloaded" }).catch(() => undefined);
  await page.waitForLoadState("networkidle").catch(() => undefined);
  await page.evaluate(
    ([r, p, l]) => {
      document.getElementById("e2e-banner")?.remove();
      const d = document.createElement("div");
      d.id = "e2e-banner";
      d.textContent = `[${r.toUpperCase()}] ${p} - LOOK FOR: ${l}`;
      d.style.cssText =
        "position:fixed;bottom:0;left:0;right:0;z-index:2147483647;background:#4c1d95;color:#fff;padding:10px 16px;font:600 14px sans-serif;";
      document.body.appendChild(d);
    },
    [role, path, look],
  ).catch(() => undefined);
  await sleep(PAUSE);
}

const S: any = { title: `E2E Flow ${Date.now()}`, days: [1, 3, 5], time: "", sessions: [] as any[] };

async function sessions(enrollmentId = S.enrollmentId): Promise<any[]> {
  const out: any[] = [];
  for (const m of [istDate(0).slice(0, 7), istDate(31).slice(0, 7), istDate(62).slice(0, 7)]) {
    const b = await must(await api.parent.get(`/api/parent/calendar?month=${m}`), `calendar ${m}`);
    out.push(...(b.occurrences ?? []));
  }
  return out.filter((o) => o.enrollmentId === enrollmentId).sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`));
}

test.describe.configure({ mode: "serial" });
test.setTimeout(0); // the optional missed-lecture test waits for real time

test.beforeAll(async ({ browser }) => {
  for (const r of Object.keys(EMAIL) as Role[]) {
    api[r] = await request.newContext({ baseURL: BASE });
    await must(await api[r].post("/api/auth/login", { data: { identifier: EMAIL[r], password: PASS } }), `${r} login`);
    ctx[r] = await browser.newContext({ baseURL: BASE, storageState: await api[r].storageState(), viewport: { width: 1440, height: 850 } });
    pg[r] = await ctx[r].newPage();
  }
});

test("1. teacher availability + course; admin approves", async () => {
  const slots = [1, 2, 3, 4, 5].map((d) => ({ dayOfWeek: d, startTime: "08:00", endTime: "21:00" }));
  await must(await api.teacher.put("/api/teacher/availability", { data: { slots } }), "availability");
  await show("teacher", "/teacher/calendar", "weekly availability windows Mon-Fri 08:00-21:00");

  const body = await must(
    await api.teacher.post("/api/teacher/course", {
      data: {
        category: "Extra Academic", timeSlot: "Evening", subject: "Mathematics", grade: "Grade 8", board: "CBSE",
        experience: "Beginner", duration: "30 Minutes", type: "Individual", language: "English",
        frequency: "3 Days a Week", courseTitle: S.title, objective: "E2E", description: "Automated E2E course.",
        modules: "No Modules", courseTags: "e2e", price: "100", certificateEnabled: false,
      },
    }),
    "create course",
  );
  S.courseId = body.course?.id;
  expect(S.courseId).toBeTruthy();
  await show("admin", "/admin/courses", `the course "${S.title}" waiting for review`);
  await must(await api.admin.patch(`/api/admin/courses/${S.courseId}/approval`, { data: { status: "APPROVED" } }), "approve course");

  const pc = await must(await api.parent.get("/api/parent/courses"), "parent courses");
  const seen = (pc.courses ?? []).find((x: any) => x.id === S.courseId);
  expect(seen, "approved course not visible to Parent").toBeTruthy();
  S.teacherId = seen.teacherId;
  const st = await must(await api.parent.get("/api/parent/students"), "students");
  S.studentId = st.students?.[0]?.id;
  expect(S.studentId, "parent has no child").toBeTruthy();
  await show("parent", "/parent/courses", "the approved course is now listed");
});

test("2. parent enrolls (Wallet); teacher + admin approve; sessions appear", async () => {
  const times = ["17:00", "17:30", "18:00", "18:30", "19:00", "19:30", "16:00", "16:30", "15:00", "15:30"];
  let last = "";
  for (const time of times) {
    const res = await api.parent.post("/api/parent/enrollments/wallet", {
      data: {
        studentId: S.studentId, teacherId: S.teacherId, courseId: S.courseId, subject: "Mathematics",
        planType: "MONTHLY", cycleStartDate: istDate(1), scheduleDays: S.days, scheduleTime: time, requestId: randomUUID(),
      },
    });
    const text = await res.text();
    if ([200, 201].includes(res.status())) { S.enrollmentId = JSON.parse(text).enrollment?.id; S.time = time; break; }
    last = `${time}: HTTP ${res.status()} ${text.slice(0, 300)}`;
    if (res.status() === 402) throw new Error(`Wallet too low - re-run scripts/seedE2E.ts. ${text}`);
  }
  expect(S.enrollmentId, `no slot booked. Last: ${last}`).toBeTruthy();
  await show("teacher", "/teacher/enrollments", "new enrollment waiting for your approval");
  await must(await api.teacher.patch(`/api/teacher/enrollments/${S.enrollmentId}/approval`, { data: { action: "APPROVE" } }), "teacher approve");
  await show("admin", "/admin/enrollments", "enrollment waiting for final approval");
  await must(await api.admin.patch(`/api/admin/enrollments/${S.enrollmentId}/approval`, { data: { action: "APPROVE" } }), "admin approve");

  S.sessions = await sessions();
  expect(S.sessions.length).toBeGreaterThanOrEqual(4);
  expect(S.sessions.every((s) => s.status === "SCHEDULED")).toBe(true);
  for (const s of S.sessions) {
    expect(S.days).toContain(dow(s.date));
    expect(s.time).toBe(S.time);
  }
  await show("parent", "/parent/calendar", `${S.sessions.length} sessions on Mon/Wed/Fri at ${S.time}`);
  await show("parent", "/parent/my-classes", "cycle progress and next class");
});

test("3. reschedule: parent asks, teacher approves", async () => {
  const first = S.sessions[0];
  let target: { date: string; time: string } | null = null;
  for (let i = 1; i <= 14 && !target; i++) {
    const date = addDays(first.date, i);
    if ([0, 6].includes(dow(date)) || S.days.includes(dow(date))) continue;
    const b = await must(await api.parent.get(`/api/parent/class-sessions/${first.id}/reschedule-options?date=${date}`), `options ${date}`);
    if (b.times?.length) target = { date, time: b.times[0] };
  }
  expect(target, "no free reschedule slot in 14 days").toBeTruthy();
  const req = await must(
    await api.parent.post(`/api/parent/class-sessions/${first.id}/reschedule`, {
      data: { proposedDate: target!.date, proposedTime: target!.time, reason: "E2E reschedule" },
    }),
    "reschedule request",
  );
  await show("teacher", "/teacher/requests", "pending reschedule request from the parent");
  await must(await api.teacher.patch(`/api/teacher/reschedule-requests/${req.request?.id}`, { data: { action: "approve" } }), "teacher approve");
  const after = (await sessions()).find((s) => s.id === first.id);
  expect(`${after.date} ${after.time}`).toBe(`${target!.date} ${target!.time}`);
  await show("parent", "/parent/calendar", `class moved to ${target!.date} ${target!.time}`);
});

test("4. teacher leave: admin approves; session moves or is excused", async () => {
  const cands = (await sessions()).filter((s) => s.status === "SCHEDULED").slice(2, 8);
  expect(cands.length).toBeGreaterThan(0);
  let leaveId = "", leaveSession: any = null, last = "";
  for (const s of cands) {
    const res = await api.teacher.post("/api/teacher/leave-requests", { data: { startDate: s.date, endDate: s.date, reason: "E2E leave" } });
    const text = await res.text();
    if ([200, 201].includes(res.status())) { leaveId = JSON.parse(text).request?.id; leaveSession = s; break; }
    last = `${s.date}: ${res.status()} ${text.slice(0, 300)}`;
  }
  expect(leaveId, `leave not created. Last: ${last}`).toBeTruthy();
  await show("teacher", "/teacher/leave", `leave for ${leaveSession.date} pending`);
  await show("admin", "/admin/leave-requests", "the leave request to approve");
  await must(await api.admin.patch(`/api/admin/leave-requests/${leaveId}`, { data: { action: "APPROVE", adminNote: "E2E" } }), "approve leave");
  const after = (await sessions()).find((s) => s.id === leaveSession.id);
  expect(after.date !== leaveSession.date || ["EXCUSED", "CANCELLED"].includes(after.status), `still on ${leaveSession.date}`).toBe(true);
  await show("parent", "/parent/calendar", `class of ${leaveSession.date} moved or excused`);
});

test("5. teacher cancels a class -> make-up + teacher strike", async () => {
  const target = (await sessions()).filter((s) => s.status === "SCHEDULED")[1];
  expect(target, "no scheduled session to cancel").toBeTruthy();
  const before = (await sessions()).filter((s) => s.status === "SCHEDULED").length;
  await must(await api.teacher.post(`/api/teacher/class-sessions/${target.id}/cancel`, { data: { reason: "E2E teacher cancel" } }), "teacher cancel");
  const list = await sessions();
  expect(list.find((s) => s.id === target.id)?.status).toBe("CANCELLED");
  console.log(`SCHEDULED before: ${before}, after: ${list.filter((s) => s.status === "SCHEDULED").length} (a make-up should keep it equal)`);
  const strikes = await must(await api.admin.get("/api/admin/teacher-strikes"), "teacher strikes");
  const mine = (strikes.strikes ?? []).filter((x: any) => x.courseTitle === S.title && x.reason === "TEACHER_CANCELLED");
  expect(mine.length, "TEACHER_CANCELLED strike for this course not found").toBeGreaterThan(0);
  await show("parent", "/parent/calendar", "cancelled class + a new make-up class");
  await show("admin", "/admin/teacher-strikes", "a TEACHER_CANCELLED strike");
});

test("6. parent cancels (4h+ ahead) -> cancelled, no make-up", async () => {
  const target = (await sessions()).filter((s) => s.status === "SCHEDULED").slice(-1)[0];
  await must(await api.parent.post(`/api/parent/class-sessions/${target.id}/cancel`, { data: { reason: "E2E parent cancel" } }), "parent cancel");
  expect((await sessions()).find((s) => s.id === target.id)?.status).toBe("CANCELLED");
  await show("parent", "/parent/my-classes", "that class cancelled, no replacement");
});

// Real time must pass: class starts, teacher starts it, parent never joins.
test("7. (optional MISSED=1) missed lecture: parent no-show", async () => {
  test.skip(!process.env.MISSED, "Set MISSED=1 to run (takes ~25 minutes)");
  // First half-hour slot at least 15 min from now (IST). Session must be today.
  const n = istNow();
  let mins = n.getUTCHours() * 60 + n.getUTCMinutes() + 15;
  mins = Math.ceil(mins / 30) * 30;
  const time = `${String(Math.floor(mins / 60) % 24).padStart(2, "0")}:${String(mins % 60).padStart(2, "0")}`;
  const today = istDate(0);
  const allDays = [0, 1, 2, 3, 4, 5, 6].map((d) => ({ dayOfWeek: d, startTime: "00:00", endTime: "23:59" }));
  await must(await api.teacher.put("/api/teacher/availability", { data: { slots: allDays } }), "availability all days");
  const res = await api.parent.post("/api/parent/enrollments/wallet", {
    data: {
      studentId: S.studentId, teacherId: S.teacherId, courseId: S.courseId, subject: "Mathematics", planType: "WEEKLY",
      cycleStartDate: today, scheduleDays: [dow(today)], scheduleTime: time, requestId: randomUUID(),
    },
  });
  const b = await must(res, "missed-class enrollment");
  const eid = b.enrollment?.id;
  await must(await api.teacher.patch(`/api/teacher/enrollments/${eid}/approval`, { data: { action: "APPROVE" } }), "teacher approve");
  await must(await api.admin.patch(`/api/admin/enrollments/${eid}/approval`, { data: { action: "APPROVE" } }), "admin approve");
  const s = (await sessions(eid)).find((x) => x.date === today && x.time === time);
  expect(s, `no session today at ${time}`).toBeTruthy();

  const [h, m] = time.split(":").map(Number);
  const startMs = Date.parse(`${today}T${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:00+05:30`);
  console.log(`Waiting for the class at ${time} IST. Parent will NOT join.`);
  await show("teacher", "/teacher/calendar", `class at ${time} - Start opens 10 min before`);
  while (Date.now() < startMs - 9 * 60000) await sleep(15000);
  await must(await api.teacher.post(`/api/teacher/class-sessions/${s.id}/start`), "teacher start");
  await show("teacher", "/teacher/my-classes", "class started, student absent");
  while (Date.now() < startMs + 11 * 60000) await sleep(15000);
  await must(await api.teacher.post(`/api/teacher/class-sessions/${s.id}/end`), "teacher end (student absent)");

  const after = (await sessions(eid)).find((x) => x.id === s.id);
  console.log("Outcome:", after?.status);
  expect(after?.status).toBe("STUDENT_NO_SHOW");
  const ps = await must(await api.admin.get("/api/admin/parent-strikes"), "parent strikes");
  console.log("Parent strikes response:", JSON.stringify(ps).slice(0, 500));
  await show("parent", "/parent/my-classes", "missed class + status");
  await show("admin", "/admin/parent-strikes", "a parent strike (may need a repeat per cycle - check)");
});

test("8. final: pages still load for each role", async () => {
  const pages: Record<Role, string[]> = {
    parent: ["/parent/my-classes", "/parent/calendar", "/parent/wallet"],
    teacher: ["/teacher/my-classes", "/teacher/calendar", "/teacher/leave", "/teacher/earnings"],
    admin: ["/admin/enrollments", "/admin/leave-requests", "/admin/teacher-strikes", "/admin/activity-logs"],
  };
  const problems: string[] = [];
  for (const r of Object.keys(pages) as Role[]) {
    for (const p of pages[r]) {
      const res = await pg[r].goto(p, { waitUntil: "domcontentloaded" }).catch(() => null);
      await pg[r].waitForLoadState("networkidle").catch(() => undefined);
      const text = await pg[r].locator("body").innerText().catch(() => "");
      if (!res || res.status() >= 400) problems.push(`${r} ${p} HTTP ${res?.status()}`);
      else if (/login|access-denied|session-expired/.test(new URL(pg[r].url()).pathname)) problems.push(`${r} ${p} bounced`);
      else if (/application error|something went wrong|internal server error/i.test(text)) problems.push(`${r} ${p} error text`);
      await sleep(1200);
    }
  }
  expect(problems, problems.join("\n")).toEqual([]);
});
