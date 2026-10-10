import { defineConfig, devices } from "@playwright/test";

// Release-candidate smoke against a DEPLOYED PREVIEW Worker (never production).
//   PREVIEW_BASE_URL=https://<preview>.workers.dev npx playwright test --config playwright.preview.config.ts
// Admin calendar flows reuse tests/admin-e2e/calendar.spec.ts with a preview
// session in test-results/admin-e2e/.auth/admin.json (see docs/BOOKING_RELEASE_RUNBOOK.md).
// Public flows stop before the Turnstile-gated confirm: real Turnstile does not
// clear automated browsers, and no bypass exists on public hosts.
const base = process.env.PREVIEW_BASE_URL ?? "";
const host = (() => { try { return new URL(base); } catch { return null; } })();
if (!host || host.protocol !== "https:" || !host.hostname.endsWith(".workers.dev")
  || host.hostname.startsWith("uradynamo-webpages.") || /(^|\.)uradynamo\.fi$/.test(host.hostname)) {
  throw new Error("PREVIEW_BASE_URL must be an https *.workers.dev PREVIEW host (never the production Worker or uradynamo.fi).");
}

export default defineConfig({
  testDir: "./tests",
  testMatch: ["admin-e2e/calendar.spec.ts", "release/preview-public.spec.ts", "release/preview-admin.spec.ts"],
  // The keyboard/contact test asserts a fresh DB's empty contact list; the preview
  // holds seeded legacy data, so preview-admin.spec.ts covers it with that data.
  grepInvert: /keyboard flow, small viewport layout, contact handoff/,
  outputDir: "test-results/preview",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 120_000,
  expect: { timeout: 15_000 },
  reporter: [["list"]],
  use: { baseURL: base, trace: "retain-on-failure", screenshot: "only-on-failure" },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } },
    { name: "mobile", use: { ...devices["Pixel 5"] } },
    { name: "webkit", testMatch: "release/preview-public.spec.ts", use: { ...devices["Desktop Safari"] } },
  ],
});
