import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { ADMIN_AUTH_STATE } from "../admin-e2e/accounts.mjs";

// Admin smoke on the deployed preview: contact request → prefilled booking
// (seeded legacy contact), keyboard dialog handling, accessibility. The
// calendar flows themselves run from tests/admin-e2e/calendar.spec.ts.
test.use({ storageState: ADMIN_AUTH_STATE });

test("contact request opens a prefilled booking; keyboard and axe on admin pages", async ({ page }, info) => {
  await page.goto("/admin/yhteydenotot");
  await expect(page.getByRole("heading", { name: "Yhteydenotot", level: 1 })).toBeVisible();
  const card = page.getByRole("listitem").filter({ hasText: "Maija Meikäläinen" });
  await expect(card).toBeVisible();
  await expect(card.getByText(/Ehdotus viestin perusteella: torstai klo 12\.00/)).toBeVisible();
  if (info.project.name === "desktop") {
    const a11y = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
    expect(a11y.violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => v.id)).toEqual([]);
  }
  // The handoff URL carries only the opaque ID; no URL the browser loads has PII.
  const pii = ["maija", "meikäläinen", "example.invalid", "040 111 2222", "0401112222", "torstai"];
  const leaks = (url: string) => pii.filter((v) => decodeURIComponent(url.replace(/\+/g, " ")).toLowerCase().includes(v));
  const href = await card.getByRole("link", { name: "Luo varaus" }).getAttribute("href");
  expect(href).toMatch(/^\/admin\/kalenteri\?luo=varaus&yhteys=[0-9a-f-]{36}$/);
  const seen: string[] = [];
  page.on("request", (r) => seen.push(r.url()));
  page.on("framenavigated", (f) => seen.push(f.url()));
  await card.getByRole("link", { name: "Luo varaus" }).click();
  const sheet = page.getByRole("dialog");
  await expect(sheet.getByLabel("Asiakkaan nimi")).toHaveValue("Maija Meikäläinen");
  await expect(sheet.getByLabel("Sähköposti")).toHaveValue("maija@example.invalid");
  await expect(sheet.getByLabel(/Puhelin/)).toHaveValue("040 111 2222");
  await expect(page).toHaveURL(/\/admin\/kalenteri$/);
  expect([href!, ...seen].flatMap(leaks)).toEqual([]);
  await expect(sheet.getByText("Yhteydenotosta: Maija Meikäläinen")).toBeVisible();
  // Nothing is saved automatically; Escape closes and returns to the calendar.
  await page.keyboard.press("Escape");
  await expect(sheet).toHaveCount(0);
  const create = page.getByRole("button", { name: "Luo aika" });
  await create.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(create).toBeFocused();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
});
