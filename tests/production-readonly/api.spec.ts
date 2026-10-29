import { expect, test } from '@playwright/test';

test('public APIs, metadata, and admin boundary respond', async ({ request, page }) => {
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Helsinki' }).format(new Date());
  const [health, config, services, adminApi, robots, sitemap] = await Promise.all([
    request.get('/api/health'),
    request.get('/api/config'),
    request.get('/api/booking/services'),
    request.get(`/api/admin/calendar?from=${day}&to=${day}`),
    request.get('/robots.txt'),
    request.get('/sitemap.xml'),
  ]);
  expect(health.status()).toBe(200);
  expect((await health.json()).ok).toBe(true);
  expect(config.status()).toBe(200);
  expect((await config.json()).bookingEnabled).toBe(true);
  expect(services.status()).toBe(200);
  expect((await services.json()).services.length).toBeGreaterThan(0);
  expect(adminApi.status()).toBe(401);
  expect(robots.status()).toBe(200);
  expect(sitemap.status()).toBe(200);
  expect(await sitemap.text()).toContain('https://uradynamo.fi');

  const home = await page.goto('/', { waitUntil: 'domcontentloaded' });
  expect(home?.status()).toBe(200);
  expect(await page.title()).not.toBe('');
  await expect(page.locator('meta[name="description"]')).toHaveAttribute('content', /\S/);
});

test('mobile booking selection reaches details without mutation', async ({ page, context }, testInfo) => {
  const writes: string[] = [];
  const availabilityStatuses: number[] = [];
  await context.route('**/*', async (route) => {
    const method = route.request().method();
    if (['GET', 'HEAD', 'OPTIONS'].includes(method)) return route.continue();
    writes.push(`${method} ${route.request().url()}`);
    return route.abort('blockedbyclient');
  });
  page.on('response', (response) => {
    if (response.url().includes('/api/booking/availability')) availabilityStatuses.push(response.status());
  });
  await page.setViewportSize({ width: 375, height: 812 });
  expect((await page.goto('/ajanvaraus', { waitUntil: 'domcontentloaded' }))?.status()).toBe(200);
  const service = page.locator('fieldset button[aria-pressed]').first();
  const dayHeading = page.getByRole('heading', { name: /^Valitse p\u00e4iv\u00e4$/ });
  await expect(service).toBeVisible();
  await expect(async () => {
    if (!(await dayHeading.isVisible())) await service.click();
    await expect(dayHeading).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 15_000 });
  const day = page.getByRole('button', { name: /vapaata aikaa/ }).first();
  await expect(day).toBeVisible({ timeout: 20_000 });
  await day.click();
  const time = page.locator('main ul.grid button[aria-pressed]').first();
  await expect(time).toBeVisible();
  await time.click();
  await expect(page.getByRole('heading', { name: /Sinun tietosi/ })).toBeVisible({ timeout: 20_000 });
  expect(availabilityStatuses.length).toBeGreaterThanOrEqual(2);
  expect(availabilityStatuses.every((status) => status === 200)).toBe(true);
  expect(writes).toEqual([]);
  await page.screenshot({ path: testInfo.outputPath('booking-details-375px.png'), animations: 'disabled' });
});
