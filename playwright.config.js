import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./tests",
  testMatch: "**/*.spec.js",
  workers: 1,
  reporter: [["list"], ["html", { open: "never" }]],
  timeout: 45000,
  expect: { timeout: 11000 },
  use: {
    baseURL: process.env.DASHBOARD_URL || "http://127.0.0.1:3000",
    channel: process.env.BROWSER_CHANNEL || "chrome",
    viewport: { width: 1366, height: 900 },
    launchOptions: { args: ["--enable-unsafe-swiftshader"] },
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
  },
});
