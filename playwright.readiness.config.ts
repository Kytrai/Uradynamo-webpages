import { defineConfig, devices } from "@playwright/test";

// Deliberately independent from the database-resetting E2E configuration.
// Start a local production build/Cloudflare preview separately before running.
const baseURL = process.env.READINESS_BASE_URL || "http://127.0.0.1:3000";
const target = new URL(baseURL);
if (!["localhost", "127.0.0.1", "[::1]"].includes(target.hostname) ||
    !["http:", "https:"].includes(target.protocol) || target.username || target.password ||
    target.pathname !== "/" || target.search || target.hash) {
  throw new Error("READINESS_BASE_URL must be a local HTTP(S) origin without credentials.");
}

export default defineConfig({
  testDir: "./tests/public-readiness",
  outputDir: "test-results/public-readiness",
  fullyParallel: true,
  workers: 2,
  retries: 0,
  timeout: 45_000,
  reporter: [["list"], ["html", { outputFolder: "playwright-report/public-readiness", open: "never" }]],
  use: { baseURL, serviceWorkers: "block", trace: "retain-on-failure", screenshot: "only-on-failure" },
  projects: [
    { name: "chromium-desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } },
    { name: "firefox-desktop", testMatch: "public.spec.ts", use: { ...devices["Desktop Firefox"] } },
    { name: "webkit-desktop", testMatch: "public.spec.ts", use: { ...devices["Desktop Safari"] } },
    { name: "chromium-mobile", testMatch: /(public|services)\.spec\.ts$/, use: { ...devices["Pixel 5"] } },
    { name: "webkit-mobile", testMatch: /(public|services)\.spec\.ts$/, use: { ...devices["iPhone 13"] } },
  ],
});
