import { expect, test } from "@playwright/test";

const pages = [
  ["/", "Osaamista, hyvinvointia ja suuntaa tulevaisuuteen."],
  ["/ura-ja-osaaminen", "Yhdessä kohti sinun tulevaisuuttasi."],
  ["/opetus-ja-koulutus", "Ajantasaista osaamista – käytännönläheisesti."],
  ["/fysioterapia-ja-toimintakyky", "Parempaa toimintakykyä arkeen."],
  ["/liike-ja-hyvinvointi", "Liikettä läpi elämän."],
  ["/uradynamo", "Monialaista osaamista yhden ihmisen kautta."],
  ["/ajanvaraus", "Varaa aika"],
  ["/yhteystiedot", "Kerro, miten voimme auttaa."],
  ["/tietosuoja", "Tietosuojaseloste"],
  ["/ajanvarausehdot", "Ajanvarausehdot"],
] as const;

for (const [path, heading] of pages) {
  test(`page ${path} renders`, async ({ page }) => {
    const res = await page.goto(path);
    expect(res?.status()).toBe(200);
    // The home title is editable in the admin (other tests change it): check the fixed accent only.
    if (path === "/") await expect(page.getByRole("heading", { level: 1 })).toContainText("suuntaa tulevaisuuteen.");
    else await expect(page.getByRole("heading", { level: 1 })).toHaveText(heading);
    await expect(page.locator("h1")).toHaveCount(1);
    expect(await page.title()).toContain("UraDynamo");
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    expect(overflow).toBe(false);
    // Every image has alt text.
    expect(await page.locator("img:not([alt])").count()).toBe(0);
  });
}

test("unknown page returns 404", async ({ page }) => {
  const res = await page.goto("/ei-ole-olemassa");
  expect(res?.status()).toBe(404);
});

test("SEO files exist", async ({ request }) => {
  const sitemap = await request.get("/sitemap.xml");
  expect(sitemap.ok()).toBe(true);
  expect(await sitemap.text()).toContain("/fysioterapia-ja-toimintakyky");
  expect((await request.get("/robots.txt")).ok()).toBe(true);
});

test("navigation works", async ({ page, isMobile }) => {
  await page.goto("/");
  if (isMobile) {
    await page.getByRole("button", { name: "Valikko" }).click();
    const menu = page.getByRole("navigation", { name: "Mobiilivalikko" });
    await expect(menu).toBeVisible();
    await menu.getByRole("link", { name: "Opetus & koulutus" }).click();
    await expect(page).toHaveURL(/opetus-ja-koulutus/);
    await expect(menu).toBeHidden();
  } else {
    await page.getByRole("button", { name: "Palvelut" }).click();
    await page.getByRole("navigation", { name: "Päävalikko" }).getByRole("link", { name: "Liike & hyvinvointi" }).click();
    await expect(page).toHaveURL(/liike-ja-hyvinvointi/);
    await page.goto("/");
    await page.keyboard.press("Tab");
    await expect(page.getByRole("link", { name: "Siirry sisältöön" })).toBeFocused();
  }
});
