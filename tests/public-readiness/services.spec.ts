import { expect, test as base } from "@playwright/test";

// Service catalogue and the compact home page (client feedback 2026-10).
// Read-only: no bookings or other mutations (non-GET requests are blocked).
const test = base.extend({
  context: async ({ context }, provideContext) => {
    await context.route("**/*", async (route) => {
      if (["GET", "HEAD", "OPTIONS"].includes(route.request().method())) await route.continue();
      else await route.abort("blockedbyclient");
    });
    await provideContext(context);
  },
});

const areas = ["Ura & osaaminen", "Opetus & koulutus", "Fysioterapia & toimintakyky", "Liike & hyvinvointi"];

test("Johanna's confirmed background is consistent across public content and metadata", async ({ page }) => {
  for (const path of ["/", "/uradynamo", "/palvelut", "/ura-ja-osaaminen"]) {
    await page.goto(path);
    const text = await page.locator("main").innerText();
    expect(text).not.toMatch(/opinto-ohjaaja|opinto-ohjaus|opinto-ohjausta|erityisopettaja|koulutettu hieroja|urheiluhieroja/i);
    const metadata = await page.locator('meta[name="description"]').getAttribute("content");
    expect(metadata).not.toMatch(/opinto-ohjaa|opinto-ohjaus|erityisopettaja/i);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
    if (path === "/") {
      await expect(page.getByText("Terveystieteiden opettaja (TtM) ja fysioterapeutti, jolla on monipuolinen kokemus opetuksesta, ohjauksesta ja yrittäjyydestä.", { exact: true })).toBeVisible();
    }
    if (path === "/uradynamo") {
      expect(text).toContain("kokemusta yliopisto-opetuksesta sekä opinto- ja työelämäohjauksesta");
      expect(text).toContain("yli 20 vuotta");
    }
  }
});

test("home shows the four service areas near the top and stays short", async ({ page }) => {
  await page.goto("/");
  const services = page.locator("#palvelut");
  for (const name of areas) await expect(services.getByRole("heading", { name, exact: true })).toBeVisible();
  const { height, viewport, servicesTop } = await page.evaluate(() => ({
    height: document.documentElement.scrollHeight,
    viewport: window.innerHeight,
    servicesTop: document.getElementById("palvelut")!.getBoundingClientRect().top + scrollY,
  }));
  // The service areas start within roughly the first screen and a half.
  expect(servicesTop).toBeLessThan(viewport * 1.6);
  // Baseline before the redesign: 7 655 px on a 390 px phone (≈ 9 screens).
  if ((page.viewportSize()?.width ?? 1440) < 500) expect(height).toBeLessThan(4600);
  // Booking and contact are reachable from the home page.
  await expect(page.getByRole("link", { name: "Varaa aika" }).first()).toBeVisible();
  await expect(page.locator("main").getByRole("link", { name: "Ota yhteyttä" })).toHaveCount(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
});

test("service cards are keyboard reachable and touch-sized", async ({ page, browserName }) => {
  test.skip(browserName === "webkit", "WebKit skips links on Tab by default (see public.spec.ts).");
  await page.goto("/");
  const card = page.locator("#palvelut").getByRole("link", { name: /Ura & osaaminen/ });
  await card.focus();
  await expect(card).toBeFocused();
  const box = (await card.boundingBox())!;
  expect(box.height).toBeGreaterThanOrEqual(44);
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/ura-ja-osaaminen$/);
});

test("coming services are marked and never offered for booking", async ({ page }) => {
  await page.goto("/ura-ja-osaaminen");
  for (const name of ["Uraohjaus opintojen tueksi", "Työnhaku", "Osaamisen tunnistaminen", "Ryhmäohjaus", "Uraohjaus", "Erityinen tuki"]) {
    const item = page.locator("li", { has: page.getByRole("heading", { name, exact: true }) });
    await expect(item.getByText("Tulossa kesällä 2027")).toBeVisible();
    await expect(item.getByRole("link", { name: /Varaa aika/ })).toHaveCount(0);
  }
  const cta = page.locator("main").getByRole("link", { name: "Ota yhteyttä" }).first();
  await expect(cta).toHaveAttribute("href", "/yhteystiedot");
  // JSON-LD offers only available services (the description may say what is coming).
  const offered = (await page.locator('script[type="application/ld+json"]').allTextContents())
    .map((text) => JSON.parse(text) as { "@type": string; hasOfferCatalog?: { itemListElement: { itemOffered: { name: string } }[] } })
    .filter((schema) => schema["@type"] === "Service")
    .flatMap((schema) => schema.hasOfferCatalog?.itemListElement.map((o) => o.itemOffered.name) ?? []);
  for (const name of ["Uraohjaus opintojen tueksi", "Työnhaku", "Osaamisen tunnistaminen", "Ryhmäohjaus", "Uraohjaus", "Erityinen tuki"]) {
    expect(offered).not.toContain(name);
  }

  await page.goto("/fysioterapia-ja-toimintakyky");
  for (const name of ["Hieronta", "Urheiluhieronta"]) {
    const item = page.locator("li", { has: page.getByRole("heading", { name, exact: true }) });
    await expect(item.getByText(/^Tulossa/)).toBeVisible();
    await expect(item.getByRole("link", { name: /Varaa aika/ })).toHaveCount(0);
  }
});

test("new services are visible in their areas", async ({ page }) => {
  await page.goto("/ura-ja-osaaminen");
  await expect(page.getByRole("heading", { name: "Ryhmäohjaus", exact: true })).toBeVisible();
  await page.goto("/liike-ja-hyvinvointi");
  await expect(page.getByRole("heading", { name: "Ryhmäliikunta", exact: true })).toBeVisible();
});

test("services directory lists every area and deep-links to each service", async ({ page }) => {
  await page.goto("/palvelut");
  for (const name of areas) await expect(page.getByRole("heading", { level: 2, name })).toBeVisible();
  const link = page.getByRole("link", { name: /^Erityinen tuki/ });
  await expect(link).toHaveAttribute("href", "/ura-ja-osaaminen#palvelu-erityinen-tuki");
  await link.click();
  await expect(page).toHaveURL(/\/ura-ja-osaaminen#palvelu-erityinen-tuki$/);
  await expect(page.locator("#palvelu-erityinen-tuki")).toBeInViewport();
});
