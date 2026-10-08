import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { ADMIN_AUTH_STATE } from "./accounts.mjs";
import { settleAnimations } from "../public-readiness/settle";

// Calendar UX flows. Authentication comes from the setup project
// (storageState, one real login per run) — no per-test login calls, so the
// suite stays far below the production login rate limit (unchanged).
// All tests share one local D1, so every test owns disjoint date/time slots
// (see plan()); whole-hour times with buffer-free seed services never
// overlap across different times, and same-time pairs stay 5+ days apart.
test.use({ storageState: ADMIN_AUTH_STATE });

test.beforeEach(async ({ context }) => {
  await context.route("https://challenges.cloudflare.com/turnstile/v0/api.js**", (route) =>
    route.fulfill({
      contentType: "text/javascript",
      body: "window.turnstile={render(el,o){setTimeout(()=>o.callback(o.action+':ok'),30);return 'mock'},remove(){}};",
    }),
  );
});

/**
 * Owned slots per test. Desktop bases start +14d; mobile essentials use +40d
 * (same local D1, sequential projects). openDay() may shift each base ≤2d
 * forward to Tue–Thu; same-time pairs stay 5+ days apart by construction.
 */
function plan(testKey: string, project: string): { date: string; time: string } {
  const base: Record<string, [number, string]> = {
    "one-off": [14, "12:00"],
    weekly: [15, "10:00"],
    custom: [16, "11:00"],
    conflict: [17, "09:00"],
    cancel: [18, "14:00"],
    blocks: [19, "15:00"],
    validation: [20, "13:00"],
    stale: [21, "12:00"],
    "m-single": [40, "12:00"],
    "m-weekly": [41, "10:00"],
  };
  const [days, time] = base[testKey];
  const d = new Date(Date.now() + days * 86400000);
  while (![2, 3, 4].includes(d.getUTCDay())) d.setUTCDate(d.getUTCDate() + 1);
  void project;
  return { date: d.toISOString().slice(0, 10), time };
}

function nextSaturday(date: string): string {
  const d = new Date(`${date}T12:00:00Z`);
  do { d.setUTCDate(d.getUTCDate() + 1); } while (d.getUTCDay() !== 6);
  return d.toISOString().slice(0, 10);
}

async function openCalendar(page: Page) {
  await page.goto("/admin/kalenteri");
  await expect(page.getByRole("heading", { name: "Kalenteri", level: 1 })).toBeVisible();
  await expect(page.getByRole("button", { name: "Luo aika" })).toBeVisible();
}

function dialog(page: Page) {
  return page.getByRole("dialog");
}

async function startBooking(page: Page, name: string, email: string, date: string, time: string) {
  await page.getByRole("button", { name: "Luo aika" }).click();
  const sheet = dialog(page);
  await sheet.getByRole("button", { name: "Asiakasvaraus", exact: true }).click();
  await sheet.getByLabel("Asiakkaan nimi").fill(name);
  await sheet.getByLabel("Sähköposti").fill(email);
  await sheet.getByLabel("Palvelu").selectOption({ label: "Fysioterapia · 60 min" });
  await sheet.getByLabel("Ensimmäinen päivä").fill(date);
  await sheet.getByLabel("Kellonaika").fill(time);
  await sheet.getByRole("button", { name: "Jatka" }).click();
}

async function gotoDate(page: Page, date: string) {
  const [, m, d] = date.split("-").map(Number);
  await page.getByLabel("Siirry päivään").fill(date);
  await expect(page.getByLabel("Siirry päivään")).toHaveValue(date);
  await expect(page.getByRole("heading", { level: 2 }).filter({ hasText: `${d}.${m}.` }).first()).toBeVisible();
}

async function createSingle(page: Page, name: string, email: string, date: string, time: string) {
  await startBooking(page, name, email, date, time);
  const sheet = dialog(page);
  await sheet.getByRole("button", { name: "Tarkista ja tallenna" }).click();
  await sheet.getByRole("button", { name: "Tallenna", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "Aika luotu" })).toBeVisible();
  await page.getByRole("button", { name: "Valmis" }).click();
}

test("creation flow: one-off, weekly series and custom recurrence with previews", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "desktop covers the full creation matrix");
  await openCalendar(page);
  const oneOff = plan("one-off", info.project.name);
  await createSingle(page, "Kalenteri Asiakas", "kalenteri@example.test", oneOff.date, oneOff.time);
  await gotoDate(page, oneOff.date);
  await expect(page.getByRole("button", { name: /Kalenteri Asiakas/ }).first()).toBeVisible();

  const weekly = plan("weekly", info.project.name);
  await startBooking(page, "Sarja Asiakas", "sarja@example.test", weekly.date, weekly.time);
  let sheet = dialog(page);
  await sheet.getByRole("radio", { name: "Joka viikko" }).check();
  await sheet.getByRole("radio", { name: "Kertojen jälkeen" }).check();
  await sheet.getByLabel("Kertojen määrä").fill("3");
  await sheet.getByRole("button", { name: "Esikatsele ajat" }).click();
  await expect(sheet.getByText("Luodaan 3 aikaa")).toBeVisible();
  await sheet.getByRole("button", { name: "Tarkista ja tallenna" }).click();
  await sheet.getByRole("button", { name: "Tallenna 3 aikaa" }).click();
  await expect(page.getByRole("status").filter({ hasText: "3 aikaa luotu" })).toBeVisible();
  await page.getByRole("button", { name: "Valmis" }).click();
  await gotoDate(page, weekly.date);
  await page.getByRole("button", { name: /Sarja Asiakas/ }).first().click();
  await expect(page.getByText("Kuuluu sarjaan")).toBeVisible();
  await page.keyboard.press("Escape");

  const custom = plan("custom", info.project.name);
  await startBooking(page, "Mukautettu Asiakas", "mukautettu@example.test", custom.date, custom.time);
  sheet = dialog(page);
  await sheet.getByRole("radio", { name: "Mukautettu" }).check();
  await sheet.getByLabel("Toistuu joka N. viikko").fill("2");
  await sheet.getByRole("button", { name: "Maanantai" }).click();
  await sheet.getByRole("button", { name: "Keskiviikko" }).click();
  await sheet.getByRole("radio", { name: "Kertojen jälkeen" }).check();
  await sheet.getByLabel("Kertojen määrä").fill("4");
  await sheet.getByRole("button", { name: "Esikatsele ajat" }).click();
  await expect(sheet.getByText("Luodaan 4 aikaa")).toBeVisible();
  await expect(sheet.getByText("Joka 2. viikko")).toBeVisible();
  await sheet.getByRole("button", { name: "Tarkista ja tallenna" }).click();
  await sheet.getByRole("button", { name: "Tallenna 4 aikaa" }).click();
  await expect(page.getByRole("status").filter({ hasText: "4 aikaa luotu" })).toBeVisible();
  await page.getByRole("button", { name: "Valmis" }).click();
});

test("conflict preview blocks creation and series cancel shows exact scope", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "desktop covers conflict and cancel scopes");
  await openCalendar(page);
  const slot = plan("conflict", info.project.name);
  await createSingle(page, "Varattu Asiakas", "varattu@example.test", slot.date, slot.time);
  await startBooking(page, "Päällekkäinen", "paallekkainen@example.test", slot.date, slot.time);
  let sheet = dialog(page);
  await sheet.getByRole("radio", { name: "Joka viikko" }).check();
  await sheet.getByRole("radio", { name: "Kertojen jälkeen" }).check();
  await sheet.getByLabel("Kertojen määrä").fill("2");
  await sheet.getByRole("button", { name: "Esikatsele ajat" }).click();
  await expect(sheet.getByText("On jo varattu").first()).toBeVisible();
  await expect(sheet.getByRole("button", { name: "Tarkista ja tallenna" })).toHaveCount(0);
  await sheet.getByRole("button", { name: "Takaisin muokkaamaan" }).click();
  await page.keyboard.press("Escape");

  const series = plan("cancel", info.project.name);
  await startBooking(page, "Peruutuva", "peruutuva@example.test", series.date, series.time);
  sheet = dialog(page);
  await sheet.getByRole("radio", { name: "Joka viikko" }).check();
  await sheet.getByRole("radio", { name: "Kertojen jälkeen" }).check();
  await sheet.getByLabel("Kertojen määrä").fill("3");
  await sheet.getByRole("button", { name: "Esikatsele ajat" }).click();
  await sheet.getByRole("button", { name: "Tarkista ja tallenna" }).click();
  await sheet.getByRole("button", { name: "Tallenna 3 aikaa" }).click();
  await page.getByRole("button", { name: "Valmis" }).click();
  await gotoDate(page, series.date);
  await page.getByRole("button", { name: /Peruutuva/ }).first().click();
  const panel = dialog(page);
  await panel.getByRole("button", { name: "Peru aika" }).click();
  await panel.getByRole("radio", { name: "Tämä ja tulevat" }).check();
  await expect(panel.getByText(/Perutaan tämä ja \d+ tulevaa aikaa/)).toBeVisible();
  await panel.getByRole("button", { name: /Vahvista \(3 aikaa\)/ }).click();
  await expect(page.getByRole("status").filter({ hasText: "3 aikaa peruttu" })).toBeVisible();
});

test("blocks hide slots with internal reasons; blocked preview explains why", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "mobile covers blocks in the essentials test");
  await openCalendar(page);
  const slot = plan("blocks", info.project.name);
  await page.getByRole("button", { name: "Luo aika" }).click();
  let sheet = dialog(page);
  await sheet.getByRole("button", { name: "Estä aika", exact: true }).click();
  await sheet.getByLabel("Päivä").fill(slot.date);
  await sheet.getByLabel("Alkaa").fill("15:00");
  await sheet.getByLabel("Päättyy").fill("15:30");
  await sheet.getByRole("button", { name: "Lounas", exact: true }).click();
  await sheet.getByRole("button", { name: "Jatka" }).click();
  await sheet.getByRole("button", { name: "Tarkista ja tallenna" }).click();
  await sheet.getByRole("button", { name: "Tallenna", exact: true }).click();
  await expect(sheet.getByRole("status").filter({ hasText: "Esto tallennettu" })).toBeVisible();
  await page.getByRole("button", { name: "Valmis" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Esto tallennettu" })).toBeVisible();
  await gotoDate(page, slot.date);
  await expect(page.getByRole("button", { name: /Estetty/ }).first()).toBeVisible();
  await startBooking(page, "Estetty Asiakas", "estetty@example.test", slot.date, "15:00");
  sheet = dialog(page);
  await sheet.getByRole("radio", { name: "Joka viikko" }).check();
  await sheet.getByRole("radio", { name: "Kertojen jälkeen" }).check();
  await sheet.getByLabel("Kertojen määrä").fill("2");
  await sheet.getByRole("button", { name: "Esikatsele ajat" }).click();
  await expect(sheet.getByText("On estetty").first()).toBeVisible();
  await expect(sheet.getByRole("button", { name: "Tarkista ja tallenna" })).toHaveCount(0);
});

test("validation speaks Finnish, double submit creates once, stale conflicts surface", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "desktop covers submit edge cases");
  await openCalendar(page);
  const slot = plan("validation", info.project.name);
  await page.getByRole("button", { name: "Luo aika" }).click();
  let sheet = dialog(page);
  await sheet.getByRole("button", { name: "Asiakasvaraus", exact: true }).click();
  await sheet.getByRole("button", { name: "Jatka" }).click();
  await expect(sheet.getByRole("alert").filter({ hasText: "Kirjoita asiakkaan nimi" })).toBeVisible();
  await sheet.getByLabel("Asiakkaan nimi").fill("Tuplatarkistus");
  await sheet.getByLabel("Sähköposti").fill("tupla@example.test");
  await sheet.getByLabel("Ensimmäinen päivä").fill(slot.date);
  await sheet.getByLabel("Kellonaika").fill(slot.time);
  await sheet.getByRole("button", { name: "Jatka" }).click();
  await sheet.getByRole("button", { name: "Tarkista ja tallenna" }).click();
  await sheet.getByRole("button", { name: "Tallenna", exact: true }).dblclick();
  await expect(page.getByRole("status").filter({ hasText: "Aika luotu" })).toBeVisible();
  await page.getByRole("button", { name: "Valmis" }).click();
  await gotoDate(page, slot.date);
  await expect(page.getByRole("button", { name: /Tuplatarkistus/ })).toHaveCount(1);

  const stale = plan("stale", info.project.name);
  await startBooking(page, "Sivu A", "a@example.test", stale.date, stale.time);
  sheet = dialog(page);
  await sheet.getByRole("radio", { name: "Joka viikko" }).check();
  await sheet.getByRole("radio", { name: "Kertojen jälkeen" }).check();
  await sheet.getByLabel("Kertojen määrä").fill("2");
  await sheet.getByRole("button", { name: "Esikatsele ajat" }).click();
  await expect(sheet.getByText("Luodaan 2 aikaa")).toBeVisible();
  await sheet.getByRole("button", { name: "Tarkista ja tallenna" }).click();
  const other = await page.context().newPage();
  await other.goto("/admin/kalenteri");
  await expect(other.getByRole("heading", { name: "Kalenteri", level: 1 })).toBeVisible();
  await other.getByRole("button", { name: "Luo aika" }).click();
  const otherSheet = other.getByRole("dialog");
  await otherSheet.getByRole("button", { name: "Asiakasvaraus", exact: true }).click();
  await otherSheet.getByLabel("Asiakkaan nimi").fill("Sivu B");
  await otherSheet.getByLabel("Sähköposti").fill("b@example.test");
  await otherSheet.getByLabel("Ensimmäinen päivä").fill(stale.date);
  await otherSheet.getByLabel("Kellonaika").fill(stale.time);
  await otherSheet.getByRole("button", { name: "Jatka" }).click();
  await otherSheet.getByRole("button", { name: "Tarkista ja tallenna" }).click();
  await otherSheet.getByRole("button", { name: "Tallenna", exact: true }).click();
  await expect(other.getByRole("status").filter({ hasText: "Aika luotu" })).toBeVisible();
  await other.close();
  await sheet.getByRole("button", { name: "Tallenna 2 aikaa" }).click();
  await expect(sheet.getByText("Tilanne muuttui tarkistuksen jälkeen")).toBeVisible();
  await expect(sheet.getByText("On jo varattu").first()).toBeVisible();
});

test("mobile calendar essentials: render, book, series, conflict, block, cancel", async ({ page }, info) => {
  test.skip(info.project.name !== "mobile", "mobile-only essentials; desktop covered above");
  await openCalendar(page);
  // Rendering with zero horizontal overflow on a small viewport.
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);

  // Single booking.
  const single = plan("m-single", info.project.name);
  await createSingle(page, "Mobiili Asiakas", "mobiili@example.test", single.date, single.time);
  await gotoDate(page, single.date);
  await expect(page.getByRole("button", { name: /Mobiili Asiakas/ }).first()).toBeVisible();

  // Recurring booking with preview.
  const series = plan("m-weekly", info.project.name);
  await startBooking(page, "Mobiili Sarja", "mobiili-sarja@example.test", series.date, series.time);
  let sheet = dialog(page);
  await sheet.getByRole("radio", { name: "Joka viikko" }).check();
  await sheet.getByRole("radio", { name: "Kertojen jälkeen" }).check();
  await sheet.getByLabel("Kertojen määrä").fill("3");
  await sheet.getByRole("button", { name: "Esikatsele ajat" }).click();
  await expect(sheet.getByText("Luodaan 3 aikaa")).toBeVisible();
  await sheet.getByRole("button", { name: "Tarkista ja tallenna" }).click();
  await sheet.getByRole("button", { name: "Tallenna 3 aikaa" }).click();
  await page.getByRole("button", { name: "Valmis" }).click();

  // Conflict display: same weekday/time as the single booking, preview only.
  await startBooking(page, "Mobiili Päällekkäinen", "mobiili-p@example.test", single.date, single.time);
  sheet = dialog(page);
  await sheet.getByRole("radio", { name: "Joka viikko" }).check();
  await sheet.getByRole("radio", { name: "Kertojen jälkeen" }).check();
  await sheet.getByLabel("Kertojen määrä").fill("2");
  await sheet.getByRole("button", { name: "Esikatsele ajat" }).click();
  await expect(sheet.getByText("On jo varattu").first()).toBeVisible();
  await expect(sheet.getByRole("button", { name: "Tarkista ja tallenna" })).toHaveCount(0);
  await page.keyboard.press("Escape");

  // Occurrence details + cancel exactly one occurrence; history row remains.
  await gotoDate(page, series.date);
  await page.getByRole("button", { name: /Mobiili Sarja/ }).first().click();
  const panel = dialog(page);
  await expect(panel.getByText("Kuuluu sarjaan")).toBeVisible();
  await panel.getByRole("button", { name: "Peru aika" }).click();
  await panel.getByRole("radio", { name: "Vain tämä aika" }).check();
  await panel.getByRole("button", { name: "Vahvista peruutus" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Aika peruttu." })).toBeVisible();

  // Recurring block on Saturdays (no customer bookings ever land there).
  const saturday = nextSaturday(single.date);
  await page.getByRole("button", { name: "Luo aika" }).click();
  sheet = dialog(page);
  await sheet.getByRole("button", { name: "Estä aika", exact: true }).click();
  await sheet.getByLabel("Päivä").fill(saturday);
  await sheet.getByLabel("Alkaa").fill("10:00");
  await sheet.getByLabel("Päättyy").fill("10:30");
  await sheet.getByRole("button", { name: "Jatka" }).click();
  await sheet.getByRole("radio", { name: "Joka viikko" }).check();
  await sheet.getByRole("radio", { name: "Päättyy päivänä" }).check();
  await sheet.getByLabel("Päättymispäivä").fill(nextSaturday(nextSaturday(saturday)));
  await sheet.getByRole("button", { name: "Esikatsele ajat" }).click();
  await expect(sheet.getByText("Estetään 3 aikaa")).toBeVisible();
  await sheet.getByRole("button", { name: "Tarkista ja tallenna" }).click();
  await sheet.getByRole("button", { name: "Tallenna 3 aikaa" }).click();
  await page.getByRole("button", { name: "Valmis" }).click();
  await gotoDate(page, saturday);
  await expect(page.getByRole("button", { name: /Estetty/ }).first()).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
});

test("keyboard flow, small viewport layout, contact handoff and accessibility", async ({ page, isMobile }, info) => {
  await openCalendar(page);
  await page.getByRole("button", { name: "Luo aika" }).focus();
  await page.keyboard.press("Enter");
  await expect(dialog(page)).toBeVisible();
  await page.keyboard.press("Tab");
  expect(await page.evaluate(() => document.activeElement?.textContent?.trim())).toBeTruthy();
  await page.keyboard.press("Escape");
  await expect(dialog(page)).toHaveCount(0);
  expect(await page.evaluate(() => document.activeElement?.textContent?.trim())).toContain("Luo aika");
  await page.getByRole("button", { name: "Viikko", exact: true }).click();
  if (!isMobile) await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
  // Contact request → booking: the handoff URL carries only the opaque contact
  // ID; name/email/phone/message never appear in any URL the browser loads.
  await page.goto("/admin/yhteydenotot");
  await expect(page.getByRole("heading", { name: "Yhteydenotot", level: 1 })).toBeVisible();
  // Unique per run so the test is repeatable against the same local state.
  const run = `${info.project.name}-${crypto.randomUUID().slice(0, 8)}`;
  const who = { name: `Yhteys Ihminen ${run}`, email: `yhteys-${run}@example.test`, phone: "040 765 4321" };
  const created = await page.request.post("/api/contact", {
    headers: { origin: new URL(page.url()).origin },
    data: { idempotencyKey: crypto.randomUUID(), turnstileToken: "contact:ok", ...who, message: "Toivoisin aikaa torstaina klo 12, kiitos." },
  });
  expect(created.status()).toBe(200);
  await page.reload();
  const card = page.getByRole("listitem").filter({ hasText: who.email });
  await expect(card).toBeVisible();
  const pii = [who.name, who.email, who.phone, who.phone.replace(/ /g, ""), "Ihminen", "example.test", "torstaina"];
  const leaks = (url: string) => {
    const decoded = decodeURIComponent(url.replace(/\+/g, " ")).toLowerCase();
    return pii.filter((v) => decoded.includes(v.toLowerCase()));
  };
  const href = await card.getByRole("link", { name: "Luo varaus" }).getAttribute("href");
  expect(href).toMatch(/^\/admin\/kalenteri\?luo=varaus&yhteys=[0-9a-f-]{36}$/);
  expect(leaks(href!)).toEqual([]);
  const seen: string[] = [];
  page.on("request", (r) => seen.push(r.url()));
  page.on("framenavigated", (f) => seen.push(f.url()));
  await card.getByRole("link", { name: "Luo varaus" }).click();
  const prefilled = dialog(page);
  await expect(prefilled.getByLabel("Asiakkaan nimi")).toHaveValue(who.name);
  await expect(prefilled.getByLabel("Sähköposti")).toHaveValue(who.email);
  await expect(prefilled.getByLabel(/Puhelin/)).toHaveValue(who.phone);
  await expect(prefilled.getByText(`Yhteydenotosta: ${who.name}`)).toBeVisible();
  await expect(page).toHaveURL(/\/admin\/kalenteri$/); // handoff params are cleared right away
  expect(seen.length).toBeGreaterThan(0);
  expect(seen.flatMap(leaks)).toEqual([]);
  // A legacy PII-style link is never used to prefill and is stripped from the address bar.
  await page.keyboard.press("Escape");
  await page.goto("/admin/kalenteri?luo=varaus&nimi=Vanha%20Linkki&sp=vanha%40example.test");
  await expect(page).toHaveURL(/\/admin\/kalenteri$/);
  await expect(dialog(page).getByLabel("Asiakkaan nimi")).toHaveValue("");
  await page.keyboard.press("Escape");
  await page.goto("/admin/yhteydenotot");
  await expect(page.getByRole("heading", { name: "Yhteydenotot", level: 1 })).toBeVisible();
  if (info.project.name !== "desktop") return;
  // Audit the settled UI. The earlier click left the pointer where the newest
  // card's "Luo varaus" link now renders; its hover colours fade in over 200 ms
  // (transition-colors), and axe could sample the mid-fade blend (1.33:1).
  await page.mouse.move(0, 0);
  await settleAnimations(page);
  const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
  expect(result.violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => `${v.id}: ${v.help}`)).toEqual([]);
});
