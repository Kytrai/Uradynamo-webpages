import { defineConfig, devices } from "@playwright/test";

/**
 * E2E tests against a production build (`npm run build` first) and a LOCAL
 * Supabase (`npx supabase start`; keys in .env.local). Email goes to a mock
 * Resend server. Data is reset in global-setup — never point this at
 * production. Production smoke test: see scripts/verify-production.mjs.
 */
const baseURL = "http://localhost:3100";
const executablePath = process.env.PLAYWRIGHT_CHROMIUM_PATH;

const appEnv = {
  EMAIL_TRANSPORT: "resend",
  RESEND_API_KEY: "re_test_key",
  RESEND_API_URL: "http://127.0.0.1:54999",
  EMAIL_NOTIFY_TO: "uradynamo@example.test",
  RATE_LIMIT_BOOKINGS_PER_HOUR: "100000",
  RATE_LIMIT_ADMIN_LOGINS: "1000",
  CRON_SECRET: "e2e-cron-secret",
  NEXT_PUBLIC_SITE_URL: baseURL,
};

export default defineConfig({
  testDir: "tests/e2e",
  globalSetup: "./tests/e2e/global-setup.ts",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 60_000,
  reporter: "list",
  use: { baseURL, launchOptions: executablePath ? { executablePath } : undefined },
  projects: [
    { name: "desktop", use: { viewport: { width: 1440, height: 900 }, browserName: "chromium" } },
    { name: "mobile", use: { ...devices["Pixel 5"], browserName: "chromium" } },
  ],
  webServer: [
    { command: "node tests/mocks/resend-mock.mjs 54999", url: "http://127.0.0.1:54999/__mock/emails", reuseExistingServer: false },
    { command: "npx next start -p 3100", url: baseURL, reuseExistingServer: false, env: appEnv },
    {
      // Same app with an unreachable database, for fail-safe behaviour.
      command: "npx next start -p 3101",
      url: "http://localhost:3101/tietosuoja",
      reuseExistingServer: false,
      env: { ...appEnv, DATABASE_URL: "postgres://postgres:wrong@127.0.0.1:1/none" },
    },
  ],
});
