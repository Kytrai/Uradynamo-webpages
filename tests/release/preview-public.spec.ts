import { readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page, type TestInfo } from "@playwright/test";
import { formatDateFi, formatDayShortFi } from "../../src/lib/booking/time";

// Public booking smoke on the deployed preview. Everything up to the
// Turnstile-gated "Vahvista" click is automated (selection, navigation, server
// re-check, stale conflict, review); the real Turnstile widget must load.
// Each project owns its own preview dates (Dec–Jan, away from seeded data).

function helsinkiToday(): string {
  const p = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Helsinki", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
  const g = (t: string) => p.find((x) => x.type === t)!.value;
  return `${g("year")}-${g("month")}-${g("day")}`;
}
function workdays(fromOffset: number, count: number): string[] {
  const out: string[] = [];
  const d = new Date(`${helsinkiToday()}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + fromOffset);
  while (out.length < count) { if ([1, 2, 3, 4].includes(d.getUTCDay())) out.push(d.toISOString().slice(0, 10)); d.setUTCDate(d.getUTCDate() + 1); }
  return out;
}
const days = (info: TestInfo) => workdays({ desktop: 56, mobile: 70, webkit: 84 }[info.project.name] ?? 98, 6);
const timeFi = (t: string) => `${Number(t.slice(0, 2))}.${t.slice(3)}`;
const line = (d: string, t: string) => `${formatDayShortFi(d)} klo ${timeFi(t)}–${timeFi(`${String(Number(t.slice(0, 2)) + 1).padStart(2, "0")}:${t.slice(3)}`)}`;
const noOverflow = async (page: Page) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
const dayButton = (page: Page, date: string) => page.getByRole("button", { name: new RegExp(`^${formatDateFi(date).replace(/\./g, "\\.")},`) });
async function openDay(page: Page, date: string) {
  const prev = page.getByRole("button", { name: "Edellinen kuukausi" });
  while (await prev.isEnabled()) await prev.click();
  for (let i = 0; i < 6 && !(await dayButton(page, date).isVisible()); i++) await page.getByRole("button", { name: "Seuraava kuukausi" }).click();
  await dayButton(page, date).click();
}
const timeButton = (page: Page, t: string) => page.getByRole("button", { name: timeFi(t), exact: true });
async function start(page: Page) {
  await page.goto("/ajanvaraus");
  await page.getByRole("button", { name: /^Fysioterapia/ }).click();
  await expect(page.getByRole("button", { name: /vapaata aikaa/ }).first()).toBeVisible();
}
async function pick(page: Page, date: string, t: string) {
  const other = page.getByRole("button", { name: "Valitse toinen päivä" });
  if (await other.isVisible()) await other.click();
  await openDay(page, date);
  await timeButton(page, t).click();
  await expect(timeButton(page, t)).toHaveAttribute("aria-pressed", "true");
}
async function details(page: Page) {
  await page.getByLabel("Nimi").fill("RC Preview Smoke");
  await page.getByLabel("Sähköposti").fill("rc-smoke@example.invalid");
  await page.getByRole("button", { name: "Jatka tarkistukseen" }).click();
  await expect(page.getByRole("heading", { name: "Tarkista varaus" })).toBeVisible();
}

test("home page loads with its main heading, no horizontal overflow", async ({ page }) => {
  const res = await page.goto("/");
  expect(res?.status()).toBe(200);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByRole("link", { name: "Varaa aika" }).first()).toBeVisible();
  await noOverflow(page);
});

test("booking page loads; single flow reaches review with the real Turnstile widget", async ({ page }, info) => {
  await page.goto("/ajanvaraus");
  await expect(page.getByRole("heading", { level: 1, name: "Varaa aika" })).toBeVisible();
  await noOverflow(page);
  const a11y = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
  expect(a11y.violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => v.id)).toEqual([]);
  const [d] = days(info);
  await start(page);
  await openDay(page, d);
  await timeButton(page, "10:00").click();
  await details(page);
  await expect(page.getByText(`${formatDateFi(d)} klo 10.00`)).toBeVisible();
  // Real Turnstile (preview widget, in a shadow root) loads; confirm stays disabled without a human-solved token.
  await expect.poll(() => page.frames().some((f) => f.url().includes("challenges.cloudflare.com")), { timeout: 30_000 }).toBe(true);
  await expect(page.getByRole("button", { name: "Vahvista varaus" })).toBeDisabled();
  await noOverflow(page);
});

test("multi-select: two dates, month change keeps selections, server re-check, review", async ({ page }, info) => {
  const [d1, , , d4] = days(info);
  await start(page);
  await page.getByRole("button", { name: "Valitse useampi aika" }).click();
  await pick(page, d1, "12:00");
  await page.getByRole("button", { name: "Valitse toinen päivä" }).click();
  await page.getByRole("button", { name: "Seuraava kuukausi" }).click().catch(() => {});
  await pick(page, d4, "14:00");
  await expect(page.getByText(/^2 aikaa valittu/)).toBeVisible();
  await page.getByRole("button", { name: "Valitse toinen päivä" }).click();
  const prev = page.getByRole("button", { name: "Edellinen kuukausi" });
  while (!(await dayButton(page, d1).isVisible()) && (await prev.isEnabled())) await prev.click();
  await expect(dayButton(page, d1)).toHaveAccessibleName(/1 valittu$/);
  await noOverflow(page);
  await page.getByRole("button", { name: "Näytä valitut ajat" }).click();
  await expect(page.locator("#booking-selected-times").getByRole("listitem")).toHaveCount(2);
  const recheck = page.waitForResponse((r) => r.url().endsWith("/api/booking/group/preview"));
  await page.getByRole("button", { name: "Jatka", exact: true }).click();
  expect((await recheck).status()).toBe(200);
  await expect(page.getByRole("heading", { name: "Sinun tietosi" })).toBeVisible();
  const review = page.getByRole("region", { name: "Valitut ajat" });
  await expect(review.getByRole("listitem")).toHaveText([line(d1, "12:00"), line(d4, "14:00")]);
  await expect(review.getByText("2 aikaa")).toBeVisible();
  await details(page);
  await expect(page.getByRole("button", { name: "Vahvista 2 aikaa" })).toBeDisabled();
  await noOverflow(page);
});

test("stale slot: owner blocks a selected time, the server re-check names it, nothing booked", async ({ page, request }, info) => {
  test.skip(info.project.name === "webkit", "one stale-conflict pass per engine family is enough");
  const [, d2, d3] = days(info);
  await start(page);
  await page.getByRole("button", { name: "Valitse useampi aika" }).click();
  await pick(page, d2, "13:00");
  await pick(page, d3, "13:00");
  const { token, csrf } = JSON.parse(readFileSync(".wrangler/rc/preview-session.json", "utf8")) as { token: string; csrf: string };
  const base = test.info().project.use.baseURL!;
  const blocked = await request.post("/api/admin/availability-blocks", {
    headers: { origin: base, cookie: `__Host-uradynamo_session=${token}`, "x-csrf-token": csrf },
    data: { date: d3, start: "13:00", end: "14:00", reason: "RC smoke (internal)" },
  });
  expect(blocked.status()).toBe(201);
  await page.getByRole("button", { name: "Jatka", exact: true }).click();
  await expect(page.getByText(`Yksi valitsemistasi ajoista ei ole enää vapaa: ${formatDayShortFi(d3)} klo 13.00`)).toBeVisible();
  await expect(page.getByText("RC smoke (internal)")).toHaveCount(0);
  await expect(page.locator("#booking-selected-times").getByRole("listitem")).toHaveCount(2);
  await page.getByRole("button", { name: `Poista ${formatDateFi(d3)} klo 13.00` }).click();
  await expect(page.getByText(/^1 aika valittu/)).toBeVisible();
  await noOverflow(page);
});
