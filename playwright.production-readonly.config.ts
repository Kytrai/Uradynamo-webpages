import { defineConfig, devices } from '@playwright/test';

// Public production checks only. The tests block every non-read request and
// never authenticate, submit a form, or change shared state.
const baseURL = 'https://uradynamo.fi';

export default defineConfig({
  testDir: './tests/production-readonly',
  outputDir: 'test-results/production-readonly',
  workers: 1,
  retries: 0,
  timeout: 90_000,
  reporter: [['list'], ['html', { outputFolder: 'playwright-report/production-readonly', open: 'never' }]],
  use: { baseURL, trace: 'retain-on-failure', screenshot: 'only-on-failure' },
  projects: [
    ...[320, 375, 390, 768, 1024, 1440].map((width) => ({
      name: `${width}px`,
      testMatch: 'public.spec.ts',
      use: { ...devices['Desktop Chrome'], viewport: { width, height: 900 } },
    })),
    { name: 'api', testMatch: 'api.spec.ts', use: { ...devices['Desktop Chrome'] } },
  ],
});
