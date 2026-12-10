import { test, expect, request, type APIRequestContext } from "@playwright/test";
import { randomUUID } from "node:crypto";

/**
 * Phase 2: the real class journey through the API with real logins, then a
 * browser check that each role's pages still load afterwards.
 * course -> admin approves -> parent pays from Wallet -> teacher + admin
 * approve -> sessions exist -> reschedule -> teacher leave.
 * TEST server only. The parent's Wallet is topped up by scripts/seedE2E.ts.
 */
const BASE = process.env.BASE_URL || "https://test.learniee.com";
const PASS = process.env.E2E_PASS || "";
if (!/test\.learniee\.com|localhost/.test(BASE)) throw new Error(`Refusing to run against ${BASE}.`);
if (!PASS) throw new Error("Set E2E_PASS");

const EMAIL = {
  admin: "e2e-admin@example.com",
  teacher: "e2e-teacher@example.com",
  parent: "e2e-parent@example.com",
} as const;
type Role = keyof typeof EMAIL;

const api = {} as Record<Role, APIRequestContext>;

// IST calendar helpers (the platform runs on IST).
const IST_MS = 5.5 * 3600 * 1000;
const istDate = (offsetDays = 0) => new Date(Date.now() + IST_MS + offsetDays * 86400000).toISOString().slice(0, 10);
const dayOfWeek = (ymd: string) => new Date(`${ymd}T00:00:00Z`).getUTCDay();
const addDays = (ymd: string, n: number) => new Date(new Date(`${ymd}T00:00:00Z`).getTime() + n * 86400000).toISOString().slice(0, 10);

async function must<T = any>(res: { status(): number; text(): Promise<string>; json(): Promise<any> }, what: string, ok = [200, 201]): Promise<T> {
  const text = await res.text();
  expect(ok, `${what} -> HTTP ${res.status()}: ${text.slice(0, 400)}`).toContain(res.status());
  try { return JSON.parse(text); } catch { return {} as T; }
}

const S: {
  title: string; courseId: string; teacherId: string; studentId: string;
  enrollmentId: string; days: number[]; time: string; sessions: any[];
} = { title: `E2E Maths ${Date.now()}`, courseId: "", teacherId: "", studentId: "", enrollmentId: "", days: [1, 3, 5], time: "", sessions: [] };

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  for (const r of Object.keys(EMAIL) as Role[]) {
    api[r] = await request.newContext({ baseURL: BASE });
    const res = await api[r].post("/api/auth/login", { data: { identifier: EMAIL[r], password: PASS } });
    await must(res, `${r} login`);
  }
});

async function calendarSessions(): Promise<any[]> {
  const out: any[] = [];
  for (const m of [istDate(0).slice(0, 7), istDate(31).slice(0, 7), istDate(62).slice(0, 7)]) {
    const b = await must(await api.parent.get(`/api/parent/calendar?month=${m}`), `calendar ${m}`);
    out.push(...(b.occurrences ?? []));
  }
  return out
    .filter((o) => o.enrollmentId === S.enrollmentId)
    .sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`));
}

test("1. teacher sets availability and lists a course", async () => {
  const slots = [1, 2, 3, 4, 5].map((d) => ({ dayOfWeek: d, startTime: "08:00", endTime: "21:00" }));
  await must(await api.teacher.put("/api/teacher/availability", { data: { slots } }), "availability");

  const res = await api.teacher.post("/api/teacher/course", {
    data: {
      category: "Extra Academic", timeSlot: "Evening", subject: "Mathematics", grade: "Grade 8",
      board: "CBSE", experience: "Beginner", duration: "30 Minutes", type: "Individual",
      language: "English", frequency: "3 Days a Week", courseTitle: S.title,
      objective: "E2E test course", description: "Created by the automated E2E test.",
      modules: "No Modules", courseTags: "e2e", price: "100", certificateEnabled: false,
    },
  });
  const body = await must(res, "create course");
  S.courseId = body.course?.id;
  expect(S.courseId, JSON.stringify(body)).toBeTruthy();
});

test("2. admin approves the course; parent can see it", async () => {
  const list = await must(await api.admin.get("/api/admin/courses"), "admin courses");
  const c = (list.courses ?? []).find((x: any) => x.id === S.courseId);
  expect(c, "new course not in the Admin review queue").toBeTruthy();

  await must(
    await api.admin.patch(`/api/admin/courses/${S.courseId}/approval`, { data: { status: "APPROVED" } }),
    "approve course",
  );

  const pc = await must(await api.parent.get("/api/parent/courses"), "parent courses");
  const seen = (pc.courses ?? []).find((x: any) => x.id === S.courseId);
  expect(seen, "approved course not visible to the Parent").toBeTruthy();
  S.teacherId = seen.teacherId;

  const st = await must(await api.parent.get("/api/parent/students"), "students");
  S.studentId = st.students?.[0]?.id;
  expect(S.studentId, "parent has no child").toBeTruthy();
});

test("3. parent pays from the Wallet (tries free time slots)", async () => {
  const start = istDate(1);
  const times = ["17:00", "17:30", "18:00", "18:30", "19:00", "19:30", "16:00", "16:30", "15:00", "15:30", "14:00", "14:30", "13:00", "13:30"];
  let lastErr = "";
  for (const time of times) {
    const res = await api.parent.post("/api/parent/enrollments/wallet", {
      data: {
        studentId: S.studentId, teacherId: S.teacherId, courseId: S.courseId, subject: "Mathematics",
        planType: "MONTHLY", cycleStartDate: start, scheduleDays: S.days, scheduleTime: time,
        requestId: randomUUID(),
      },
    });
    const text = await res.text();
    if (res.status() === 200 || res.status() === 201) {
      const b = JSON.parse(text);
      S.enrollmentId = b.enrollment?.id;
      S.time = time;
      break;
    }
    lastErr = `${time}: HTTP ${res.status()} ${text.slice(0, 300)}`;
    if (res.status() === 402) throw new Error(`Wallet too low. Re-run the seed script. ${text}`);
  }
  expect(S.enrollmentId, `could not book any slot. Last: ${lastErr}`).toBeTruthy();
});

test("4. teacher then admin approve; sessions are created", async () => {
  await must(
    await api.teacher.patch(`/api/teacher/enrollments/${S.enrollmentId}/approval`, { data: { action: "APPROVE" } }),
    "teacher approve",
  );
  await must(
    await api.admin.patch(`/api/admin/enrollments/${S.enrollmentId}/approval`, { data: { action: "APPROVE" } }),
    "admin approve",
  );

  S.sessions = await calendarSessions();
  expect(S.sessions.length, "expected at least 4 sessions after activation").toBeGreaterThanOrEqual(4);
  expect(S.sessions.every((s) => s.status === "SCHEDULED"), JSON.stringify(S.sessions.map((s) => s.status))).toBe(true);
  // Every session lands on a chosen weekday at the chosen time.
  for (const s of S.sessions) {
    expect(S.days, `session on wrong weekday: ${s.date}`).toContain(dayOfWeek(s.date));
    expect(s.time, `session at wrong time on ${s.date}`).toBe(S.time);
  }
});

test("5. reschedule: parent asks, teacher approves, calendar updates", async () => {
  const first = S.sessions[0];
  let target: { date: string; time: string } | null = null;

  for (let i = 1; i <= 14 && !target; i++) {
    const date = addDays(first.date, i);
    if (S.days.includes(dayOfWeek(date)) || [0, 6].includes(dayOfWeek(date))) continue;
    const r = await api.parent.get(`/api/parent/class-sessions/${first.id}/reschedule-options?date=${date}`);
    const b = await must(r, `reschedule options ${date}`);
    if (b.times?.length) target = { date, time: b.times[0] };
  }
  expect(target, "no free reschedule slot found within 14 days").toBeTruthy();

  const req = await must(
    await api.parent.post(`/api/parent/class-sessions/${first.id}/reschedule`, {
      data: { proposedDate: target!.date, proposedTime: target!.time, reason: "E2E reschedule" },
    }),
    "parent reschedule request",
  );
  const requestId = req.request?.id;
  expect(requestId, JSON.stringify(req)).toBeTruthy();

  await must(
    await api.teacher.patch(`/api/teacher/reschedule-requests/${requestId}`, { data: { action: "approve" } }),
    "teacher approve reschedule",
  );

  const after = (await calendarSessions()).find((s) => s.id === first.id);
  expect(after, "session vanished after reschedule").toBeTruthy();
  expect(`${after.date} ${after.time}`, "calendar did not move the session").toBe(`${target!.date} ${target!.time}`);
  expect(after.status).toBe("SCHEDULED");
});

test("6. teacher leave: admin approves, session moves or is excused", async () => {
  const current = await calendarSessions();
  const candidates = current.filter((s) => s.status === "SCHEDULED").slice(2, 8);
  expect(candidates.length, "not enough later sessions for a leave test").toBeGreaterThan(0);

  let leaveId = "";
  let leaveSession: any = null;
  let lastErr = "";
  for (const s of candidates) {
    const res = await api.teacher.post("/api/teacher/leave-requests", {
      data: { startDate: s.date, endDate: s.date, reason: "E2E leave test" },
    });
    const text = await res.text();
    if (res.status() === 200 || res.status() === 201) {
      leaveId = JSON.parse(text).request?.id;
      leaveSession = s;
      break;
    }
    lastErr = `${s.date}: HTTP ${res.status()} ${text.slice(0, 300)}`;
  }
  expect(leaveId, `leave request not created. Last: ${lastErr}`).toBeTruthy();

  await must(
    await api.admin.patch(`/api/admin/leave-requests/${leaveId}`, { data: { action: "APPROVE", adminNote: "E2E" } }),
    "admin approve leave",
  );

  const after = (await calendarSessions()).find((s) => s.id === leaveSession.id);
  expect(after, "session missing after leave").toBeTruthy();
  const movedOrExcused = after.date !== leaveSession.date || after.status === "EXCUSED" || after.status === "CANCELLED";
  expect(movedOrExcused, `session still SCHEDULED on the leave day ${leaveSession.date}`).toBe(true);
});

test("7. pages still load for each role after the journey", async ({ browser }) => {
  const pages: Record<Role, string[]> = {
    parent: ["/parent/my-classes", "/parent/calendar", "/parent/wallet", "/parent/payments"],
    teacher: ["/teacher/my-classes", "/teacher/calendar", "/teacher/leave", "/teacher/earnings"],
    admin: ["/admin/enrollments", "/admin/leave-requests", "/admin/activity-logs"],
  };
  const problems: string[] = [];
  for (const role of Object.keys(pages) as Role[]) {
    const ctx = await browser.newContext({ baseURL: BASE, storageState: await api[role].storageState() });
    const page = await ctx.newPage();
    for (const p of pages[role]) {
      const res = await page.goto(p, { waitUntil: "domcontentloaded" }).catch(() => null);
      await page.waitForLoadState("networkidle").catch(() => undefined);
      const text = (await page.locator("body").innerText().catch(() => "")) || "";
      if (!res || res.status() >= 400) problems.push(`${role} ${p} HTTP ${res?.status()}`);
      else if (/login|access-denied|session-expired/i.test(new URL(page.url()).pathname)) problems.push(`${role} ${p} bounced to ${page.url()}`);
      else if (/application error|something went wrong|internal server error/i.test(text)) problems.push(`${role} ${p} error text`);
    }
    await ctx.close();
  }
  expect(problems, problems.join("\n")).toEqual([]);
});
