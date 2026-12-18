import { defineConfig, devices } from "@playwright/test";
import { BOOKING_E2E } from "./tests/booking-e2e/env.mjs";
import { activeProfile, timeoutScale } from "./tests/slow-mode/profile.mjs";

// Slow Mode journeys (docs/SLOW_MODE.md) against the BUILT Worker
// (npm run build:cloudflare first) with a fresh local D1 and the booking
// test server's mocks (tests/booking-e2e/serve.mjs). Local only.
//
// Server delay: SLOW_MODE_PROFILE=NORMAL|SLOW|EXTREME (default EXTREME here).
// Browser throttling: NETWORK_PROFILE=NONE|SLOW|EXTREME (default NONE).
process.env.SLOW_MODE_PROFILE ??= "EXTREME";
const executablePath = process.env.PLAYWRIGHT_CHROMIUM_PATH;
const scale = timeoutScale();

export default defineConfig({
  testDir: "./tests/slow-mode",
  outputDir: "test-results/slow-mode",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 120_000 * scale,
  expect: { timeout: 5_000 * scale },
  reporter: [["list"]],
  metadata: { slowModeProfile: activeProfile(), networkProfile: process.env.NETWORK_PROFILE ?? "NONE" },
  use: {
    baseURL: BOOKING_E2E.base,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    navigationTimeout: 30_000 * scale,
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
