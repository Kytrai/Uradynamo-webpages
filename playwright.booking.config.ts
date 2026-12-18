import { defineConfig, devices } from "@playwright/test";
import { timeoutScale } from "./tests/slow-mode/profile.mjs";
import { BOOKING_E2E } from "./tests/booking-e2e/env.mjs";

// Public booking browser tests (single + multi-appointment) against the BUILT
// Worker (run `npm run build:cloudflare` first) with a fresh local D1, a
// Turnstile mock and an email API mock; see tests/booking-e2e/serve.mjs.
// They submit real bookings, so they never run against a shared environment.
const executablePath = process.env.PLAYWRIGHT_CHROMIUM_PATH;
// 1 normally; longer under Slow Mode (SLOW_MODE_PROFILE / NETWORK_PROFILE).
const scale = timeoutScale();

export default defineConfig({
  testDir: "./tests/booking-e2e",
  outputDir: "test-results/booking-e2e",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 90_000 * scale,
  expect: { timeout: 5_000 * scale },
  reporter: [["list"]],
  use: {
    baseURL: BOOKING_E2E.base,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    launchOptions: executablePath ? { executablePath } : undefined,
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } },
    { name: "mobile", use: { ...devices["Pixel 5"] } },
  ],
  webServer: {
    command: "node tests/booking-e2e/serve.mjs",
    url: `${BOOKING_E2E.base}/api/health`,
    reuseExistingServer: false,
    timeout: 180_000,
  },
});
