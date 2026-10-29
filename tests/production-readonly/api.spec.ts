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
