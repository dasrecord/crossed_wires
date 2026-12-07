import { defineConfig } from "@playwright/test";

const baseURL = process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:3100";
export default defineConfig({
  testDir: "./tests/e2e", timeout: 60_000, fullyParallel: false, workers: 1,
  reporter: "list", use: { baseURL, browserName: "chromium", trace: "retain-on-failure" },
  webServer: { command: `npm run dev -- --port ${new URL(baseURL).port || "3100"}`, url: baseURL, reuseExistingServer: !process.env.CI, timeout: 120_000 },
});