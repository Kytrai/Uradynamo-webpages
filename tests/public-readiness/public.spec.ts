import { expect, test as base } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { settleAnimations } from "./settle";

// No bookings, contact submissions, logins, uploads, or database setup.
// Block mutation requests (including third-party telemetry) at browser level.
const test = base.extend({
  context: async ({ context }, provideContext) => {
    await context.route("**/*", async (route) => {
      if (["GET", "HEAD", "OPTIONS"].includes(route.request().method())) await route.continue();
      else await route.abort("blockedbyclient");
    });
    await provideContext(context);
  },
});

const paths = [
  "/", "/palvelut", "/ura-ja-osaaminen", "/opetus-ja-koulutus", "/fysioterapia-ja-toimintakyky",
  "/liike-ja-hyvinvointi", "/uradynamo", "/ajanvaraus", "/yhteystiedot",
  "/tietosuoja", "/ajanvarausehdot",
] as const;

test('contact form is present before JavaScript hydration',async({browser,baseURL})=>{
  const context=await browser.newContext({baseURL,javaScriptEnabled:false});
  try{
    const page=await context.newPage();
    await page.goto('/yhteystiedot');
    for(const id of ['contact-name','contact-email','contact-phone','contact-message'])
      await expect(page.locator(`#${id}`)).toBeVisible();
    // Rendering fields never bypasses the live Turnstile submission gate.
    await expect(page.getByRole('button',{name:'Lähetä viesti'})).toBeDisabled();
  }finally{await context.close();}
});

for (const path of paths) {
  test(`public rendering, metadata and accessibility: ${path}`, async ({ page, browserName }, testInfo) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    const response = await page.goto(path);
    expect(response?.status()).toBe(200);
    await expect(page.locator("html")).toHaveAttribute("lang", "fi");
    await expect(page.getByRole("main")).toHaveCount(1);
    await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page).toHaveTitle(/UraDynamo/i);
    await expect(page.locator('meta[name="description"]')).toHaveAttribute("content", /\S/);
    await expect(page.locator('meta[name="viewport"]')).toHaveAttribute("content", /width=device-width/);
    const canonical = page.locator('link[rel="canonical"]');
    await expect(canonical).toHaveCount(1);
    const canonicalURL = new URL((await canonical.getAttribute("href"))!);
    expect(canonicalURL.pathname).toBe(path);
    await expect(page.locator('meta[property="og:title"]')).toHaveAttribute("content", /\S/);
    await expect(page.locator("img:not([alt])")).toHaveCount(0);
    // Focus and structural checks supplement automated audits; they do not establish WCAG conformance.
    const skipLink = page.getByRole("link", { name: "Siirry sisältöön" });
    if (browserName === "webkit") {
      // WebKit's default keyboard preference (Safari: "Press Tab to highlight each item" off)
      // makes Tab skip every link on any page, reaching only form controls. Instead assert
      // the skip link is first in sequential focus order, then focus it as Option+Tab would.
      expect(await page.evaluate(() => document.querySelector(
        'a[href], button:not([disabled]), input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])',
      )?.textContent?.trim())).toBe("Siirry sisältöön");
      await skipLink.focus();
    } else {
      await page.keyboard.press("Tab");
    }
    await expect(skipLink).toBeFocused();
    await expect(skipLink).toBeInViewport();
    expect(await skipLink.evaluate((el) => getComputedStyle(el).outlineStyle)).not.toBe("none");
    await page.keyboard.press("Enter");
    const main = page.locator("main#main");
    await expect(main).toBeFocused();
    const [mainTop, headerBottom] = await page.evaluate(() => [
      document.getElementById("main")!.getBoundingClientRect().top,
      document.querySelector("header > div")!.getBoundingClientRect().bottom,
    ]);
    expect(mainTop, "main content starts below the sticky header").toBeGreaterThanOrEqual(headerBottom - 1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
    const invalidDescriptions = await page.locator("[aria-describedby]").evaluateAll((elements) =>
      elements.flatMap((element) => (element.getAttribute("aria-describedby") || "").split(/\s+/)
        .filter((id) => id && !document.getElementById(id))));
    expect(invalidDescriptions).toEqual([]);
    await settleAnimations(page);
    const audit = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    await testInfo.attach("axe-results", { body: JSON.stringify(audit, null, 2), contentType: "application/json" });
    expect(audit.violations, "Automated WCAG A/AA findings").toEqual([]);
    const schemas = await page.locator('script[type="application/ld+json"]').allTextContents();
    expect(schemas.length).toBeGreaterThan(0);
    for (const schema of schemas) expect(JSON.parse(schema)).toHaveProperty("@context", "https://schema.org");
    expect(errors, "Uncaught browser errors").toEqual([]);
    if (["/", "/yhteystiedot", "/ajanvaraus"].includes(path)) {
      await page.evaluate(() => document.fonts.ready);
      await testInfo.attach(`public-${path === "/" ? "home" : path.slice(1)}`, {
        body: await page.screenshot({ fullPage: true, animations: "disabled" }), contentType: "image/png",
      });
      if (process.env.READINESS_VISUAL_REGRESSION === "1") {
        await expect(page).toHaveScreenshot(`public-${path === "/" ? "home" : path.slice(1)}.png`, {
          fullPage: true, animations: "disabled", maxDiffPixelRatio: 0.005,
        });
      }
    }
  });
}

test("navigation supports keyboard escape and service links", async ({ page }) => {
  await page.goto("/");
  // The mobile toggle is labelled "Valikko" when closed and "Sulje" when open.
  const mobileToggle = page.locator("header").getByRole("button", { name: /^(Valikko|Sulje)$/ });
  const mobile = await mobileToggle.isVisible();
  const toggle = mobile ? mobileToggle : page.getByRole("button", { name: "Palvelut", exact: true });
  const panel = page.locator(`[id="${await toggle.getAttribute("aria-controls")}"]`);
  const closedName = mobile ? "Valikko" : "Palvelut";
  const openName = mobile ? "Sulje" : "Palvelut";
  const expectClosed = async () => {
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await expect(toggle).toHaveAccessibleName(closedName);
    await expect(panel).toBeHidden();
  };
  // Retry the first click until hydration has attached the handler.
  const open = () => expect(async () => {
    if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
    await expect(toggle).toHaveAttribute("aria-expanded", "true", { timeout: 1_000 });
  }).toPass();

  await expectClosed();
  await open();
  await expect(toggle).toHaveAccessibleName(openName);
  await expect(panel).toBeVisible();
  await page.keyboard.press("Escape");
  await expectClosed();
  await expect(toggle).toBeFocused();

  await open();
  await toggle.click();
  await expectClosed();

  await open();
  const nav = page.getByRole("navigation", { name: mobile ? "Mobiilivalikko" : "Päävalikko", exact: true });
  await nav.getByRole("link", { name: "Opetus & koulutus", exact: true }).click();
  await expect(page).toHaveURL(/\/opetus-ja-koulutus$/);
  await expectClosed();
});

test("GET-only crawl files and unknown route", async ({ request }) => {
  const sitemap = await request.get("/sitemap.xml");
  expect(sitemap.status()).toBe(200);
  const xml = await sitemap.text();
  expect(xml).toContain("<urlset");
  for (const path of paths.filter((path) => path !== "/")) expect(xml).toContain(`${path}</loc>`);
  const robots = await request.get("/robots.txt");
  expect(robots.status()).toBe(200);
  expect(await robots.text()).toMatch(/User-Agent:\s*\*/i);
  expect((await request.get("/readiness-page-that-does-not-exist")).status()).toBe(404);
});
