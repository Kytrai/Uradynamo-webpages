import { defineConfig, devices } from "@playwright/test";
import { timeoutScale } from "./tests/slow-mode/profile.mjs";
import { ADMIN_E2E } from "./tests/admin-e2e/accounts.mjs";

// Admin browser tests against the BUILT Worker (run `npm run build:cloudflare`
// first) with a fresh local D1/R2 state; see tests/admin-e2e/serve.mjs.
const executablePath = process.env.PLAYWRIGHT_CHROMIUM_PATH;
// 1 normally; longer under Slow Mode (SLOW_MODE_PROFILE / NETWORK_PROFILE).
const scale = timeoutScale();

export default defineConfig({
  testDir: "./tests/admin-e2e",
  outputDir: "test-results/admin-e2e",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 60_000 * scale,
  expect: { timeout: 5_000 * scale },
  reporter: [["list"]],
  use: {
    baseURL: ADMIN_E2E.base,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    launchOptions: executablePath ? { executablePath } : undefined,
  },
  projects: [
    // Authenticates once per run (dedicated e2e-session account) and saves
    // storageState for specs that opt in via test.use({ storageState }).
    // Specs that exercise the login flow itself (admin.spec.ts) don't opt in.
    { name: "setup", testMatch: /auth\.setup\.ts/ },
    { name: "desktop", dependencies: ["setup"], use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } },
    { name: "mobile", dependencies: ["setup"], use: { ...devices["Pixel 5"] } },
  ],
  webServer: {
    command: "node tests/admin-e2e/serve.mjs",
    url: `${ADMIN_E2E.base}/api/health`,
    reuseExistingServer: false,
    timeout: 180_000,
  },
});
