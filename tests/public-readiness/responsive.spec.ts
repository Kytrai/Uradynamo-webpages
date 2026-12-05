import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { settleAnimations } from "./settle";

const viewports = [
  [320, 568], [360, 640], [375, 667], [390, 844], [393, 852], [412, 915], [430, 932],
  [768, 1024], [820, 1180], [1024, 768], [1280, 720], [1366, 768], [1440, 900], [1920, 1080],
] as const;

test.beforeEach(async ({ context }) => {
  await context.route("**/*", async (route) => {
    if (["GET", "HEAD", "OPTIONS"].includes(route.request().method())) await route.continue();
    else await route.abort("blockedbyclient");
  });
});

for (const path of ["/", "/palvelut", "/hinnasto", "/uradynamo", "/ura-ja-osaaminen", "/opetus-ja-koulutus", "/fysioterapia-ja-toimintakyky", "/liike-ja-hyvinvointi", "/ajanvaraus", "/yhteystiedot", "/admin/login"]) {
  for (const [width, height] of viewports) {
    test(`responsive ${path} ${width}x${height}`, async ({ page }, testInfo) => {
      await page.setViewportSize({ width, height });
      expect((await page.goto(path))?.status()).toBe(200);
      await expect(page.locator("h1")).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
      await settleAnimations(page);
      const findings = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
      await testInfo.attach("axe-results", { body: JSON.stringify(findings, null, 2), contentType: "application/json" });
      expect(findings.violations).toEqual([]);
      await testInfo.attach("responsive-evidence", { body: await page.screenshot({ fullPage: true, animations: "disabled" }), contentType: "image/png" });
    });
  }
}

test("booking availability error remains readable", async ({ page }) => {
  await page.route("**/api/booking/availability**", (route) => route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ error: "Palvelu on tilapäisesti poissa käytöstä." }) }));
  expect((await page.goto("/ajanvaraus"))?.status()).toBe(200);
  const services = page.locator("fieldset button[aria-pressed]");
  if (await services.count()) {
    // Booking open: a failing availability request surfaces a readable status notice.
    test.info().annotations.push({ type: "booking", description: "open: 503 availability notice" });
    await services.first().click();
    await expect(page.getByRole("status")).toContainText("Ajanvaraus ei ole juuri nyt käytettävissä");
  } else {
    // Booking closed (no email configured, as in CI): the server renders the unavailable
    // notice with a contact route, and never the emailed-confirmation promise.
    test.info().annotations.push({ type: "booking", description: "closed: server-rendered unavailable notice" });
    await expect(page.getByText("Ajanvaraus ei ole juuri nyt käytettävissä")).toBeVisible();
    await expect(page.getByRole("main").getByRole("link", { name: "Ota yhteyttä" })).toHaveAttribute("href", "/yhteystiedot");
    await expect(page.getByRole("main").getByText(/vahvistus/i)).toHaveCount(0);
  }
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
});
