import { expect, test } from '@playwright/test';

const pages = ['/', '/palvelut', '/ajanvaraus', '/yhteystiedot', '/tietosuoja'];

test.beforeEach(async ({ context }) => {
  await context.route('**/*', async (route) => {
    if (!['GET', 'HEAD', 'OPTIONS'].includes(route.request().method())) {
      await route.abort('blockedbyclient');
      throw new Error(`Production read-only test blocked ${route.request().method()} ${route.request().url()}`);
    }
    await route.continue();
  });
});

for (const path of pages) {
  test(`${path} renders without horizontal overflow`, async ({ page }, testInfo) => {
    let response = await page.goto(path, { waitUntil: 'domcontentloaded' });
    // The Free-plan Worker can intermittently hit its CPU limit (1102).
    for (let attempt = 0; attempt < 2 && response?.status() === 500 && (await page.locator('body').innerText()).includes('1102'); attempt++) {
      response = await page.reload({ waitUntil: 'domcontentloaded' });
    }
    expect(response?.status(), `${path} HTTP status`).toBe(200);
    await expect(page.locator('h1').first(), `${path} heading`).toBeVisible();
    await page.evaluate(async () => { await document.fonts.ready; });
    const layout = await page.evaluate(() => ({
      viewport: window.innerWidth,
      documentWidth: document.documentElement.scrollWidth,
      bodyWidth: document.body.scrollWidth,
    }));
    expect(layout.documentWidth, `${path} document overflow`).toBeLessThanOrEqual(layout.viewport + 1);
    expect(layout.bodyWidth, `${path} body overflow`).toBeLessThanOrEqual(layout.viewport + 1);
    if (['/', '/ajanvaraus', '/palvelut'].includes(path)) {
      const name = path === '/' ? 'home' : path.slice(1);
      await page.screenshot({ path: testInfo.outputPath(`${name}-${testInfo.project.name}.png`), animations: 'disabled' });
    }
  });
}
