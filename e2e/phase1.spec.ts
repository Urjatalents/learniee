import { test, expect, request, type APIRequestContext, type Browser, type BrowserContext } from "@playwright/test";

const BASE = process.env.BASE_URL || "https://test.learniee.com";
const PASS = process.env.E2E_PASS || "";

if (!/test\.learniee\.com|localhost/.test(BASE)) {
  throw new Error(`Refusing to run against ${BASE}. TEST server only.`);
}
if (!PASS) throw new Error("Set E2E_PASS (PowerShell: $env:E2E_PASS='...')");

const USERS = {
  admin: { email: "e2e-admin@example.com", home: "/admin" },
  teacher: { email: "e2e-teacher@example.com", home: "/teacher" },
  parent: { email: "e2e-parent@example.com", home: "/parent" },
} as const;
type Role = keyof typeof USERS;

const BAD_URL = /login|access-denied|session-expired|maintenance/i;
const BAD_TEXT = /application error|something went wrong|internal server error|this page could not be found/i;

async function apiFor(role: Role): Promise<APIRequestContext> {
  const api = await request.newContext({ baseURL: BASE });
  const res = await api.post("/api/auth/login", {
    data: { identifier: USERS[role].email, password: PASS },
  });
  const body = await res.json().catch(() => ({}));
  expect(res.status(), `${role} login: ${JSON.stringify(body)}`).toBe(200);
  expect(body.success, `${role} login body: ${JSON.stringify(body)}`).toBe(true);
  return api;
}

async function browserCtx(browser: Browser, api: APIRequestContext): Promise<BrowserContext> {
  return browser.newContext({ baseURL: BASE, storageState: await api.storageState() });
}

const apis = {} as Record<Role, APIRequestContext>;

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  for (const r of Object.keys(USERS) as Role[]) apis[r] = await apiFor(r);
});

test("1. each role logs in and its home page opens", async ({ browser }) => {
  for (const role of Object.keys(USERS) as Role[]) {
    const ctx = await browserCtx(browser, apis[role]);
    const page = await ctx.newPage();
    await page.goto(USERS[role].home, { waitUntil: "domcontentloaded" });
    await page.waitForLoadState("networkidle").catch(() => undefined);
    expect(page.url(), `${role} landed on ${page.url()}`).not.toMatch(BAD_URL);
    await expect(page.locator("body"), `${role} home shows an error`).not.toContainText(BAD_TEXT);
    await ctx.close();
  }
});

test("2. teacher sets weekly availability (Mon-Fri 16:00-20:00)", async () => {
  const slots = [1, 2, 3, 4, 5].map((d) => ({ dayOfWeek: d, startTime: "16:00", endTime: "20:00" }));
  const put = await apis.teacher.put("/api/teacher/availability", { data: { slots } });
  expect(put.status(), await put.text()).toBe(200);
  const get = await apis.teacher.get("/api/teacher/availability");
  const body = await get.json();
  expect(body.slots?.length, JSON.stringify(body)).toBe(5);
});

test("3. key API endpoints answer 200 for each role", async () => {
  const checks: Record<Role, string[]> = {
    parent: [
      "/api/parent/dashboard",
      "/api/parent/my-classes",
      "/api/parent/calendar",
      "/api/parent/wallet",
      "/api/parent/next-action",
    ],
    teacher: ["/api/teacher/home", "/api/teacher/availability", "/api/teacher/course"],
    admin: ["/api/admin/queue-counts", "/api/admin/courses"],
  };
  const failed: string[] = [];
  for (const role of Object.keys(checks) as Role[]) {
    for (const p of checks[role]) {
      const r = await apis[role].get(p);
      if (r.status() !== 200) failed.push(`${role} ${p} -> ${r.status()}`);
    }
  }
  expect(failed, failed.join("\n")).toEqual([]);
});

test("4. page sweep: no page errors or bounces", async ({ browser }) => {
  const pages: Record<Role, string[]> = {
    parent: [
      "/parent",
      "/parent/courses",
      "/parent/my-classes",
      "/parent/calendar",
      "/parent/reschedule",
      "/parent/payments",
      "/parent/wallet",
      "/parent/group-classes",
      "/parent/account",
      "/parent/resources",
    ],
    teacher: [
      "/teacher",
      "/teacher/courses",
      "/teacher/my-classes",
      "/teacher/calendar",
      "/teacher/reschedule",
      "/teacher/leave",
      "/teacher/earnings",
      "/teacher/group-classes",
      "/teacher/account",
      "/teacher/requests",
    ],
    admin: [
      "/admin",
      "/admin/courses",
      "/admin/enrollments",
      "/admin/leave-requests",
      "/admin/teachers",
      "/admin/group-classes",
      "/admin/refund-requests",
      "/admin/session-reviews",
      "/admin/teacher-strikes",
      "/admin/activity-logs",
    ],
  };
  const problems: string[] = [];
  for (const role of Object.keys(pages) as Role[]) {
    const ctx = await browserCtx(browser, apis[role]);
    const page = await ctx.newPage();
    for (const p of pages[role]) {
      const res = await page.goto(p, { waitUntil: "domcontentloaded" }).catch(() => null);
      await page.waitForLoadState("networkidle").catch(() => undefined);
      const status = res?.status() ?? 0;
      const text = (await page.locator("body").innerText().catch(() => "")) || "";
      if (status === 0 || status >= 400) problems.push(`${role} ${p} -> HTTP ${status}`);
      else if (BAD_URL.test(new URL(page.url()).pathname)) problems.push(`${role} ${p} -> bounced to ${page.url()}`);
      else if (BAD_TEXT.test(text)) problems.push(`${role} ${p} -> error text on page`);
    }
    await ctx.close();
  }
  expect(problems, problems.join("\n")).toEqual([]);
});
