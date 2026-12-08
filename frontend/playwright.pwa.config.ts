import { defineConfig, devices } from "@playwright/test";

// The service worker only registers in production builds, so this config runs
// the PWA spec against `next build` + `next start` on port 3100.
export default defineConfig({
  testDir: "./e2e",
  testMatch: "pwa.spec.ts",
  // Its own output dir, so this run doesn't wipe the e2e run's screenshots in test-results/screens.
  outputDir: "test-results/pwa",
  timeout: 30_000,
  reporter: "list",
  use: { baseURL: "http://localhost:3100" },
  projects: [{ name: "desktop", use: { ...devices["Desktop Chrome"] } }],
  webServer: [
    {
      command: "uv run python -m uvicorn app.main:app --port 8000",
      cwd: "../backend",
      url: "http://localhost:8000/docs",
      reuseExistingServer: true,
      timeout: 60_000,
    },
    {
      command: "npm run build && npx next start -p 3100",
      url: "http://localhost:3100",
      reuseExistingServer: true,
      timeout: 300_000,
    },
  ],
});
