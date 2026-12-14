import { defineConfig, devices } from "@playwright/test";
import { E2E } from "./e2e/e2e.config";

/**
 * End-to-end tests run against an isolated stack:
 *  - API on :4100 using the dedicated `findit_e2e` PostgreSQL database (reset by e2e/prepare-db.ts)
 *  - Web on :5174 proxying /api to :4100
 * Requires the local PostgreSQL to be running (`npm run db`). The API server command resets the E2E database first.
 */

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1,
  timeout: 90_000,
  expect: { timeout: 15_000 },
  retries: 0,
  reporter: [["list"], ["html", { open: "never" }]],
  use: { baseURL: E2E.web, trace: "retain-on-failure", screenshot: "only-on-failure" },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: [
    {
      command: "npx tsx ../e2e/prepare-db.ts && npx tsx src/server.ts",
      cwd: "./backend",
      url: `${E2E.api}/api/health`,
      reuseExistingServer: false,
      timeout: 120_000,
      env: {
        NODE_ENV: "development",
        PORT: "4100",
        DATABASE_URL: E2E.db,
        FRONTEND_ORIGIN: E2E.web,
        UPLOAD_DIR: "./uploads-e2e",
        RATE_LIMIT_ENABLED: "false",
        MATCH_WORKER_INTERVAL_MS: "500",
        AI_ENABLED: "false",
        EMAIL_ENABLED: "false", // never send real email from end-to-end tests, whatever backend/.env says
      },
    },
    {
      command: "npx vite --port 5174 --strictPort",
      cwd: "./frontend",
      url: E2E.web,
      reuseExistingServer: false,
      timeout: 120_000,
      env: { VITE_API_PROXY: E2E.api },
    },
  ],
});
