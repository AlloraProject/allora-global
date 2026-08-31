import { defineConfig, devices } from "@playwright/test";

/**
 * End-to-end suite against the production client build and a dedicated API process on the `_test`
 * database (reset and seeded at start). `npm run test:e2e` builds the client first; ports differ
 * from the dev servers so both can run at once.
 */
const API_PORT = Number(process.env.E2E_API_PORT ?? 4300);
const WEB_PORT = Number(process.env.E2E_WEB_PORT ?? 3300);
const WEB_ORIGIN = `http://localhost:${WEB_PORT}`;

export default defineConfig({
  testDir: "e2e",
  fullyParallel: false,
  workers: 1,
  timeout: 90_000,
  expect: { timeout: 15_000 },
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : [["list"]],
  use: {
    baseURL: WEB_ORIGIN,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: [
    {
      command: "npx tsx e2e/start-api.ts",
      url: `http://127.0.0.1:${API_PORT}/api/health`,
      env: { E2E_API_PORT: String(API_PORT), E2E_WEB_ORIGIN: WEB_ORIGIN, NODE_USE_SYSTEM_CA: process.env.NODE_USE_SYSTEM_CA ?? "" },
      timeout: 120_000,
      reuseExistingServer: false,
      stdout: "ignore",
      stderr: "pipe",
    },
    {
      command: `npx next start --port ${WEB_PORT}`,
      cwd: "client",
      url: WEB_ORIGIN,
      env: { API_ORIGIN: `http://127.0.0.1:${API_PORT}` },
      timeout: 120_000,
      reuseExistingServer: false,
    },
  ],
});
