import { defineConfig } from "@playwright/test";

// Visual run of one parent's journey. Headed and slowed down on purpose.
// SLOW = pause between clicks (ms). LOOK = how long each finished screen stays.
const headless = process.env.HEADLESS === "1";

export default defineConfig({
  testDir: ".",
  testMatch: /journey\.e2e\.ts/,
  timeout: 240_000,
  expect: { timeout: 30_000 },
  workers: 1,
  reporter: [["list"], ["html", { open: "never", outputFolder: "journey-report" }]],
  outputDir: "journey-results",
  use: {
    baseURL: process.env.BASE_URL || "http://localhost:3000",
    headless,
    viewport: { width: 1280, height: 720 },
    timezoneId: "Asia/Kolkata",
    actionTimeout: 45_000,
    navigationTimeout: 90_000,
    launchOptions: { slowMo: headless ? 0 : Number(process.env.SLOW ?? 600) },
  },
});
