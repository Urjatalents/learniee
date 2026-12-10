import { defineConfig } from "@playwright/test";

// Runs from a PC against the TEST server only. Headed by default;
// set HEADLESS=1 to hide the browser.
const headless = process.env.HEADLESS === "1";

export default defineConfig({
  testDir: ".",
  testMatch: /.*\.spec\.ts/,
  timeout: 90_000,
  workers: 1,
  fullyParallel: false,
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: process.env.BASE_URL || "https://test.learniee.com",
    headless,
    launchOptions: { slowMo: headless ? 0 : 250 },
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
  },
});
