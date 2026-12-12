import { defineConfig, devices } from "@playwright/test";
import { OUTBOX_DIR } from "./e2e/outbox";

export default defineConfig({
  testDir: "./e2e",
  testIgnore: "pwa.spec.ts",
  globalSetup: "./e2e/global-setup.ts",
  timeout: 60_000,
  expect: { timeout: 15_000 }, // cold dev compile of /me under parallel workers
  reporter: "list",
  use: { baseURL: "http://localhost:3000" },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    {
      name: "mobile",
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 375, height: 812 },
        isMobile: true,
        hasTouch: true,
      },
    },
  ],
  webServer: [
    {
      command: "uv run python -m uvicorn app.main:app --port 8000",
      cwd: "../backend",
      env: {
        EMAIL_BACKEND: "file",
        EMAIL_OUTBOX_DIR: OUTBOX_DIR,
        ADMIN_EMAILS: "e2e-staff-desktop@example.com,e2e-staff-mobile@example.com,e2e-staff-pilot@example.com,e2e-staff-proctor@example.com,e2e-staff-growth@example.com",
        LOGIN_PER_EMAIL_PER_HOUR: "1000",
        LOGIN_PER_IP_PER_HOUR: "1000",
        SEARCH_PER_IP_PER_MINUTE: "1000",
        CARD_PER_IP_PER_MINUTE: "1000",
        CLAIM_PER_IP_PER_10MIN: "1000",
        VOUCH_PER_IP_PER_10MIN: "1000",
        INVITE_WORKER_ENABLED: "true", // pilot.spec: email invites reach the file outbox within seconds
        INVITE_WORKER_INTERVAL_SECONDS: "2",
      },
      url: "http://localhost:8000/docs",
      reuseExistingServer: true,
      timeout: 60_000,
    },
    {
      command: "npm run dev",
      env: { NEXT_TEST_PROXY: "1" }, // visual.spec stands in a River response (next.onFetch)
      url: "http://localhost:3000",
      reuseExistingServer: true,
      timeout: 120_000,
    },
  ],
});
