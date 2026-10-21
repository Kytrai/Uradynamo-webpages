import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type APIRequestContext, type BrowserContext, type Page, type TestInfo } from "@playwright/test";
import { formatDateFi, formatDayShortFi } from "../../src/lib/booking/time";
import { BOOKING_E2E } from "./env.mjs";

// Public booking: the unchanged single-appointment flow and the opt-in
// multi-appointment flow (several explicit times, one service, one booking
// group). Real Worker + local D1 + email mock; see serve.mjs.
//
// Data isolation: desktop and mobile share one D1, so every test owns its own
// (workday, hour) slots via WD below. Rate limits stay at production values;
// each test gets its own client address (CF-Connecting-IP, which Cloudflare
// sets itself in production) so tests never share a limiter bucket.

const BASE = BOOKING_E2E.base;
const EMAIL_API = `http://127.0.0.1:${BOOKING_E2E.emailPort}`;

function helsinkiToday(): string {
  const p = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Helsinki", year: "numeric", month: "2-digit", day: "2-digit" })
    .formatToParts(new Date());
  const get = (t: string) => p.find((x) => x.type === t)!.value;
  return `${get("year")}-${get("month")}-${get("day")}`;
}
/** Bookable Mon–Thu dates (seed hours 09–17) from +2 days, in order: WD[i] is unique per i. */
const WD: string[] = (() => {
  const out: string[] = [];
  const d = new Date(`${helsinkiToday()}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 2);
  while (out.length < 30) {
    if ([1, 2, 3, 4].includes(d.getUTCDay())) out.push(d.toISOString().slice(0, 10));
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return out;
})();
/** The next date the seed opening hours cover (Mon–Fri): where "Seuraava vapaa päivä" goes. */
function nextOpen(date: string): string {
  const d = new Date(`${date}T12:00:00Z`);
  do d.setUTCDate(d.getUTCDate() + 1); while (![1, 2, 3, 4, 5].includes(d.getUTCDay()));
  return d.toISOString().slice(0, 10);
}
const timeFi = (t: string) => `${Number(t.slice(0, 2))}.${t.slice(3, 5)}`;
const endFi = (t: string) => timeFi(`${String(Number(t.slice(0, 2)) + 1).padStart(2, "0")}:${t.slice(3, 5)}`);
/** Short line as shown in the UI: "to 15.10. klo 12.00–13.00". */
const shortLine = (date: string, time: string) => `${formatDayShortFi(date)} klo ${timeFi(time)}–${endFi(time)}`;
/** Long line as in the email: "torstai 15.10.2026 klo 12.00–13.00". */
const emailLine = (date: string, time: string) => `${formatDateFi(date)} klo ${timeFi(time)}–${endFi(time)}`;

let ipCounter = 0;
async function prepare(context: BrowserContext, info: TestInfo) {
  ipCounter++;
  await context.setExtraHTTPHeaders({ "cf-connecting-ip": `10.${info.project.name === "desktop" ? 1 : 2}.${Math.floor(ipCounter / 250)}.${ipCounter % 250}` });
  // The real Turnstile widget cannot run offline; the stand-in issues tokens
  // the local siteverify mock accepts.
  await context.route("https://challenges.cloudflare.com/turnstile/v0/api.js**", (route) =>
    route.fulfill({
      contentType: "text/javascript",
      body: "window.turnstile={render(el,o){setTimeout(()=>o.callback(o.action+':ok'),30);return 'mock'},remove(){}};",
    }),
  );
}
test.beforeEach(async ({ context }, info) => { await prepare(context, info); });

const desktopOnly = (info: TestInfo) => test.skip(info.project.name !== "desktop", "desktop scenario; mobile has its own direct tests");
const mobileOnly = (info: TestInfo) => test.skip(info.project.name !== "mobile", "mobile-only scenario");

async function noOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
}
async function seriousA11y(page: Page) {
  const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  return result.violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => `${v.id}: ${v.help}`);
}

async function startBooking(page: Page) {
  await page.goto("/ajanvaraus");
  await page.getByRole("button", { name: /^Fysioterapia/ }).click();
  await expect(page.getByRole("heading", { name: "Valitse päivä" })).toBeVisible();
  await expect(page.getByRole("button", { name: /vapaata aikaa/ }).first()).toBeVisible();
}
const dayButton = (page: Page, date: string) =>
  page.getByRole("button", { name: new RegExp(`^${formatDateFi(date).replace(/\./g, "\\.")},`) });

/** From the calendar (step 1), opens `date`, paging months as needed. */
async function openDay(page: Page, date: string) {
  const prev = page.getByRole("button", { name: "Edellinen kuukausi" });
  while (await prev.isEnabled()) await prev.click();
  for (let i = 0; i < 4 && !(await dayButton(page, date).isVisible()); i++) {
    await page.getByRole("button", { name: "Seuraava kuukausi" }).click();
  }
  await dayButton(page, date).click();
}
const timeButton = (page: Page, time: string) => page.getByRole("button", { name: timeFi(time), exact: true });

async function enterMulti(page: Page) {
  await page.getByRole("button", { name: "Valitse useampi aika" }).click();
  await expect(page.getByText("Valitse kaikki haluamasi ajat.")).toBeVisible();
}
/** Multi mode: go to `date` (via the calendar) and toggle each time on. */
async function pick(page: Page, date: string, times: string[]) {
  const otherDay = page.getByRole("button", { name: "Valitse toinen päivä" });
  if (await otherDay.isVisible()) await otherDay.click();
  await openDay(page, date);
  await expect(page.getByRole("heading", { name: "Valitse ajat" })).toBeVisible();
  for (const t of times) {
    await timeButton(page, t).click();
    await expect(timeButton(page, t)).toHaveAttribute("aria-pressed", "true");
  }
}
const countText = (page: Page) => page.getByText(/^\d+ aikaa? valittu/);

async function toDetails(page: Page) {
  await page.getByRole("button", { name: /^(Jatka|Tarkista uudelleen)$/ }).click();
  await expect(page.getByRole("heading", { name: "Sinun tietosi" })).toBeVisible();
}
async function fillDetails(page: Page, name: string, email: string) {
  await page.getByLabel("Nimi").fill(name);
  await page.getByLabel("Sähköposti").fill(email);
  await page.getByRole("button", { name: "Jatka tarkistukseen" }).click();
  await expect(page.getByRole("heading", { name: "Tarkista varaus" })).toBeVisible();
}
const confirmButton = (page: Page) => page.getByRole("button", { name: /^Vahvista (varaus|\d+ aikaa)$/ });
async function confirm(page: Page) {
  await expect(confirmButton(page)).toBeEnabled();
  await confirmButton(page).click();
}

type Mail = { id: string; idempotencyKey: string | null; to: string[]; subject: string; text: string; html: string };
async function mailsTo(address: string): Promise<Mail[]> {
  const res = await fetch(`${EMAIL_API}/emails`);
  return ((await res.json()) as { emails: Mail[] }).emails.filter((m) => m.to.includes(address));
}

/** A competing customer books one slot directly (another browser, same API). */
async function competitorBooks(request: APIRequestContext, date: string, time: string) {
  const res = await request.post("/api/booking", {
    headers: { origin: BASE, "cf-connecting-ip": `10.9.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}` },
    data: { idempotencyKey: randomUUID(), turnstileToken: "booking:ok", service: "fysioterapia", date, time, name: "Kilpailija", email: "kilpailija@example.test" },
  });
  expect(res.status()).toBe(201);
}
/** Owner-side API session (adds blocks, reads the calendar and outbox). */
async function admin(request: APIRequestContext) {
  const login = await request.post("/api/admin/password-login", {
    headers: { origin: BASE, "cf-connecting-ip": `10.8.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}` },
    data: { email: BOOKING_E2E.admin.email, password: BOOKING_E2E.admin.password, turnstileToken: "admin-login:ok" },
  });
  expect(login.status()).toBe(200);
  const csrf = ((await login.json()) as { csrf: string }).csrf;
  const cookie = login.headers()["set-cookie"].split(";")[0];
  const headers = { origin: BASE, cookie, "x-csrf-token": csrf };
  return {
    post: (path: string, data: unknown) => request.post(path, { headers, data }),
    get: async <T>(path: string) => (await (await request.get(path, { headers })).json()) as T,
  };
}
type CalendarBooking = { booking_date: string; start_time: string; status: string; group_id: string | null; customer_email: string };
async function bookingsOn(request: APIRequestContext, date: string) {
  const a = await admin(request);
  return (await a.get<{ bookings: CalendarBooking[] }>(`/api/admin/calendar?from=${date}&to=${date}`)).bookings
    .filter((b) => b.status === "confirmed");
}

// ───────────────────────── Single booking regression ─────────────────────────

test("single booking flow is unchanged: one time, details, confirm, one email", async ({ page }, info) => {
  const date = info.project.name === "desktop" ? WD[0] : WD[14];
  const email = `yksi-${info.project.name}@example.test`;
  await startBooking(page);
  // The default is still one appointment; multi-select is only a secondary action.
  await expect(page.getByRole("button", { name: "Valitse useampi aika" })).toBeVisible();
  await expect(page.getByText(/aikaa? valittu/)).toHaveCount(0);
  await openDay(page, date);
  await expect(page.getByRole("heading", { name: "Valitse aika" })).toBeVisible();
  await timeButton(page, "09:00").click();
  await expect(page.getByRole("heading", { name: "Sinun tietosi" })).toBeVisible();
  await expect(page.getByText("Valitut ajat")).toHaveCount(0);
  await fillDetails(page, "Yksi Asiakas", email);
  await expect(page.getByText(`${formatDateFi(date)} klo 9.00`)).toBeVisible();
  await expect(confirmButton(page)).toHaveText("Vahvista varaus");
  await confirm(page);
  await expect(page.getByRole("heading", { name: "Varaus vahvistettu" })).toBeVisible();
  await expect(page.getByText(`${formatDateFi(date)} klo 9.00–10.00`)).toBeVisible();
  await expect.poll(async () => (await mailsTo(email)).length).toBe(1);
  expect((await mailsTo(email))[0].subject).toContain(`Varausvahvistus: Fysioterapia ${formatDateFi(date)}`);
  await noOverflow(page);
});

// ───────────────────────────── Multi-select UX ──────────────────────────────

test("multi-select: several times on several dates survive date changes; deselect and remove", async ({ page }, info) => {
  desktopOnly(info);
  await startBooking(page);
  await enterMulti(page);
  await pick(page, WD[0], ["10:00", "11:00"]);
  await expect(countText(page)).toHaveText("2 aikaa valittu");
  // Overlapping time on the same day cannot be added.
  // Still focusable (aria-disabled), named for screen readers, and refused.
  const overlapping = page.getByRole("button", { name: "10.30, päällekkäin valitun ajan kanssa" });
  await overlapping.click({ force: true });
  await expect(overlapping).toHaveAttribute("aria-pressed", "false");
  await expect(page.getByText("menee päällekkäin")).toBeVisible();

  // Next available day without leaving the times view.
  const day2 = nextOpen(WD[0]);
  await page.getByRole("button", { name: "Seuraava vapaa päivä" }).click();
  await expect(page.getByText(formatDateFi(day2), { exact: true })).toBeVisible();
  await timeButton(page, "10:00").click();
  await expect(countText(page)).toHaveText("3 aikaa valittu");

  // Back to the calendar: chosen dates carry a count (not colour alone).
  await page.getByRole("button", { name: "Valitse toinen päivä" }).click();
  await expect(dayButton(page, WD[0])).toHaveAccessibleName(/2 valittu$/);
  await expect(dayButton(page, day2)).toHaveAccessibleName(/1 valittu$/);
  // Changing month and back keeps everything.
  if (await page.getByRole("button", { name: "Seuraava kuukausi" }).isEnabled()) {
    await page.getByRole("button", { name: "Seuraava kuukausi" }).click();
  }
  await openDay(page, WD[0]);
  await expect(timeButton(page, "10:00")).toHaveAttribute("aria-pressed", "true");
  await expect(timeButton(page, "11:00")).toHaveAttribute("aria-pressed", "true");

  // Tapping a selected time deselects it.
  await timeButton(page, "11:00").click();
  await expect(timeButton(page, "11:00")).toHaveAttribute("aria-pressed", "false");
  await expect(countText(page)).toHaveText("2 aikaa valittu");

  // Summary: date, start–end, service; remove one by its accessible name.
  await page.getByRole("button", { name: "Näytä valitut ajat" }).click();
  const list = page.locator("#booking-selected-times");
  await expect(list.getByText(shortLine(WD[0], "10:00"))).toBeVisible();
  await expect(list.getByText(shortLine(day2, "10:00"))).toBeVisible();
  await expect(list.getByText("Fysioterapia")).toHaveCount(2);
  await page.getByRole("button", { name: `Poista ${formatDateFi(day2)} klo 10.00` }).click();
  await expect(countText(page)).toHaveText("1 aika valittu");
  await pick(page, WD[2], ["13:00"]);

  // Review before details: "Valitut ajat" with every time and the count.
  await toDetails(page);
  const review = page.getByRole("region", { name: "Valitut ajat" });
  await expect(review.getByText("Fysioterapia")).toBeVisible();
  await expect(review.getByText("1 h")).toBeVisible();
  await expect(review.getByRole("listitem")).toHaveText([shortLine(WD[0], "10:00"), shortLine(WD[2], "13:00")]);
  await expect(review.getByText("2 aikaa")).toBeVisible();
});

test("selection is capped at 20 while selecting; 20 times book as one group", async ({ page }, info) => {
  desktopOnly(info);
  const hours = ["09:00", "10:00", "11:00", "12:00", "13:00", "14:00", "15:00", "16:00"];
  await startBooking(page);
  await enterMulti(page);
  await pick(page, WD[11], hours);
  await pick(page, WD[12], hours);
  await pick(page, WD[13], hours.slice(0, 4));
  await expect(countText(page)).toContainText("20 aikaa valittu");
  await expect(page.getByText("Voit valita enintään 20 aikaa kerralla.").first()).toBeVisible();
  // Slot 21 is refused at selection time, never discovered on submission.
  await timeButton(page, "15:00").click({ force: true }); // aria-disabled: focusable, explains, refuses
  await expect(timeButton(page, "15:00")).toHaveAttribute("aria-pressed", "false");
  await expect(timeButton(page, "15:00")).toHaveAttribute("aria-disabled", "true");
  await expect(countText(page)).toContainText("20 aikaa valittu");
  await toDetails(page);
  await fillDetails(page, "Kaksikymmentä Kertaa", "kaksikymmenta@example.test");
  await expect(confirmButton(page)).toHaveText("Vahvista 20 aikaa");
  await confirm(page);
  await expect(page.getByRole("heading", { name: "Varaus vahvistettu" })).toBeVisible();
  await expect(page.getByText("(20 aikaa)")).toBeVisible();
  await expect.poll(async () => (await mailsTo("kaksikymmenta@example.test")).length).toBe(1);
  expect((await mailsTo("kaksikymmenta@example.test"))[0].subject).toBe("Varausvahvistus: Fysioterapia (20 aikaa)");
});

// ──────────────────────────────── Submission ────────────────────────────────

test("multi-date group: one set of details, one group ID, every row, one email listing all", async ({ page, request }, info) => {
  desktopOnly(info);
  const email = "ryhma@example.test";
  const chosen: [string, string][] = [[WD[1], "12:00"], [WD[2], "12:00"], [WD[3], "15:00"]];
  await startBooking(page);
  await enterMulti(page);
  for (const [d, t] of chosen) await pick(page, d, [t]);
  await expect(countText(page)).toHaveText("3 aikaa valittu");
  await toDetails(page);
  // Contact details are asked once, for all times.
  await expect(page.getByLabel("Nimi")).toHaveCount(1);
  await fillDetails(page, "Ryhmä Asiakas", email);
  const posted = page.waitForRequest((r) => r.url().endsWith("/api/booking/group") && r.method() === "POST");
  const answered = page.waitForResponse((r) => r.url().endsWith("/api/booking/group") && r.request().method() === "POST");
  await confirm(page);
  const body = (await posted).postDataJSON() as { idempotencyKey: string; slots: unknown[]; name: string };
  expect(body.slots).toHaveLength(3);
  expect(body.name).toBe("Ryhmä Asiakas");
  const result = (await (await answered).json()) as { groupId: string; occurrences: { date: string }[] };
  await expect(page.getByRole("heading", { name: "Varaus vahvistettu" })).toBeVisible();
  for (const [d, t] of chosen) await expect(page.getByText(shortLine(d, t))).toBeVisible();

  // Backend: one group, one row per time, all carrying the group ID.
  const status = (await (await request.get(`/api/booking/group/status?key=${body.idempotencyKey}`)).json()) as {
    status: string; group: { groupId: string; occurrences: { date: string; startTime: string }[] };
  };
  expect(status.status).toBe("active");
  expect(status.group.groupId).toBe(result.groupId);
  expect(status.group.occurrences.map((o) => [o.date, o.startTime])).toEqual(chosen);
  for (const [d, t] of chosen) {
    const rows = (await bookingsOn(request, d)).filter((b) => b.start_time === t);
    expect(rows).toHaveLength(1);
    expect(rows[0].group_id).toBe(result.groupId);
  }

  // One customer confirmation listing every appointment (+ one owner notice).
  await expect.poll(async () => (await mailsTo(email)).length).toBe(1);
  const mail = (await mailsTo(email))[0];
  expect(mail.subject).toBe("Varausvahvistus: Fysioterapia (3 aikaa)");
  expect(mail.idempotencyKey).toBe(`booking-group-confirmation/${result.groupId}`);
  for (const [d, t] of chosen) expect(mail.text).toContain(emailLine(d, t));
  expect(mail.text).toContain("Ajat (3)");
  expect(mail.text).toContain("24 tuntia");
  await expect.poll(async () => (await mailsTo(BOOKING_E2E.ownerEmail)).filter((m) => m.text.includes(result.groupId)).length).toBe(1);
});

test("double-click on confirm creates exactly one group", async ({ page }, info) => {
  desktopOnly(info);
  const email = "tupla@example.test";
  await startBooking(page);
  await enterMulti(page);
  await pick(page, WD[1], ["14:00"]);
  await pick(page, WD[2], ["14:00"]);
  await toDetails(page);
  await fillDetails(page, "Tupla Klikkaaja", email);
  const posts: string[] = [];
  page.on("request", (r) => { if (r.url().endsWith("/api/booking/group") && r.method() === "POST") posts.push(r.postData() ?? ""); });
  await expect(confirmButton(page)).toBeEnabled();
  await confirmButton(page).dblclick();
  await expect(page.getByRole("heading", { name: "Varaus vahvistettu" })).toBeVisible();
  expect(posts).toHaveLength(1);
  await expect.poll(async () => (await mailsTo(email)).length).toBe(1);
  await page.waitForTimeout(1500);
  expect(await mailsTo(email)).toHaveLength(1);
});

// ──────────────────────────────── Conflicts ─────────────────────────────────

test("a time taken before submit: nothing is created, others stay, fix and book", async ({ page, request }, info) => {
  desktopOnly(info);
  const email = "vanhentunut@example.test";
  await startBooking(page);
  await enterMulti(page);
  await pick(page, WD[4], ["12:00"]);
  await pick(page, WD[5], ["12:00"]);
  await pick(page, WD[6], ["15:00"]);
  await toDetails(page);
  await fillDetails(page, "Vanha Valinta", email);
  await competitorBooks(request, WD[5], "12:00");
  const groupPosts: string[] = [];
  page.on("request", (r) => { if (r.url().endsWith("/api/booking/group") && r.method() === "POST") groupPosts.push("x"); });
  await confirm(page);
  // The authoritative re-check stops before creation and names the time.
  await expect(page.getByText(`Yksi valitsemistasi ajoista ei ole enää vapaa: ${formatDayShortFi(WD[5])} klo 12.00`)).toBeVisible();
  expect(groupPosts).toHaveLength(0);
  const list = page.locator("#booking-selected-times");
  await expect(list.getByRole("listitem")).toHaveCount(3);
  await expect(list.getByRole("listitem").filter({ hasText: shortLine(WD[5], "12:00") })).toContainText("Ei enää vapaa");
  await expect(list.getByRole("listitem").filter({ hasText: shortLine(WD[4], "12:00") })).not.toContainText("Ei enää vapaa");
  // The taken time is no longer offered.
  await expect(page.getByText(formatDateFi(WD[5]), { exact: true })).toBeVisible();
  await expect(timeButton(page, "12:00")).toHaveCount(0);
  expect((await bookingsOn(request, WD[4])).filter((b) => b.customer_email === email)).toHaveLength(0);

  // Remove the unavailable time, pick another, recheck, book.
  await page.getByRole("button", { name: `Poista ${formatDateFi(WD[5])} klo 12.00` }).click();
  await timeButton(page, "13:00").click();
  await toDetails(page);
  await expect(page.getByLabel("Sähköposti")).toHaveValue(email); // details kept
  await page.getByRole("button", { name: "Jatka tarkistukseen" }).click();
  await confirm(page);
  await expect(page.getByRole("heading", { name: "Varaus vahvistettu" })).toBeVisible();
  await expect(page.getByText(shortLine(WD[5], "13:00"))).toBeVisible();
  await expect.poll(async () => (await mailsTo(email)).length).toBe(1);
});

test("stale preview: the server's all-or-nothing check rejects the whole group", async ({ page, request }, info) => {
  desktopOnly(info);
  const email = "atominen@example.test";
  await startBooking(page);
  await enterMulti(page);
  await pick(page, WD[4], ["10:00"]);
  await pick(page, WD[5], ["10:00"]);
  await toDetails(page);
  await fillDetails(page, "Atomi Asiakas", email);
  await competitorBooks(request, WD[5], "10:00");
  // Simulate the race window: the re-check still says "free", the slot is gone.
  await page.route("**/api/booking/group/preview", (route) =>
    route.fulfill({ contentType: "application/json", body: JSON.stringify({ occurrences: [], occurrenceCount: 2, conflicts: [], tooMany: false }) }));
  const answered = page.waitForResponse((r) => r.url().endsWith("/api/booking/group") && r.request().method() === "POST");
  await confirm(page);
  expect((await answered).status()).toBe(409);
  await expect(page.getByText(`Yksi valitsemistasi ajoista ei ole enää vapaa: ${formatDayShortFi(WD[5])} klo 10.00`)).toBeVisible();
  // Atomic: the still-free time was NOT booked on its own.
  expect((await bookingsOn(request, WD[4])).filter((b) => b.customer_email === email)).toHaveLength(0);
  await page.waitForTimeout(1500);
  expect(await mailsTo(email)).toHaveLength(0);
  await expect(page.locator("#booking-selected-times").getByRole("listitem")).toHaveCount(2);
});

test("a blocked time is reported and nothing is booked", async ({ page, request }, info) => {
  desktopOnly(info);
  const email = "esto@example.test";
  await startBooking(page);
  await enterMulti(page);
  await pick(page, WD[6], ["10:00"]);
  await pick(page, WD[7], ["10:00"]);
  await toDetails(page);
  await fillDetails(page, "Esto Asiakas", email);
  const owner = await admin(request);
  expect((await owner.post("/api/admin/availability-blocks", { date: WD[7], start: "10:00", end: "10:30", reason: "E2E koulutus" })).status()).toBe(201);
  await confirm(page);
  await expect(page.getByText(`Yksi valitsemistasi ajoista ei ole enää vapaa: ${formatDayShortFi(WD[7])} klo 10.00`)).toBeVisible();
  expect((await bookingsOn(request, WD[6])).filter((b) => b.customer_email === email)).toHaveLength(0);
  // Internal block reason is never shown to the customer.
  await expect(page.getByText("E2E koulutus")).toHaveCount(0);
});

test("two customers, same time, confirming at once: exactly one gets it", async ({ page, browser, request }, info) => {
  desktopOnly(info);
  const other = await browser.newContext({ baseURL: BASE, viewport: page.viewportSize() });
  await prepare(other, info);
  const pageB = await other.newPage();
  const shared: [string, string] = [WD[3], "10:00"];
  for (const [p, extra, email] of [[page, "12:00", "kilpa-a@example.test"], [pageB, "14:00", "kilpa-b@example.test"]] as const) {
    await startBooking(p);
    await enterMulti(p);
    await pick(p, shared[0], [shared[1]]);
    await pick(p, WD[7], [extra]);
    await toDetails(p);
    await fillDetails(p, "Kilpa Asiakas", email);
    await expect(confirmButton(p)).toBeEnabled();
  }
  await Promise.all([confirmButton(page).click(), confirmButton(pageB).click()]);
  const won = page.getByRole("heading", { name: "Varaus vahvistettu" });
  const wonB = pageB.getByRole("heading", { name: "Varaus vahvistettu" });
  const lost = (p: Page) => p.getByText(`Yksi valitsemistasi ajoista ei ole enää vapaa: ${formatDayShortFi(shared[0])} klo 10.00`);
  await expect.poll(async () => (await won.isVisible()) !== (await wonB.isVisible()) && ((await lost(page).isVisible()) || (await lost(pageB).isVisible())),
    { timeout: 20_000 }).toBe(true);
  const rows = (await bookingsOn(request, shared[0])).filter((b) => b.start_time === shared[1]);
  expect(rows).toHaveLength(1);
  // The loser booked nothing at all (not even the uncontested time).
  const extras = (await bookingsOn(request, WD[7])).filter((b) => b.customer_email.startsWith("kilpa-"));
  expect(extras).toHaveLength(1);
  await other.close();
});

// ──────────────────────────────── Reliability ───────────────────────────────

test("network failure: nothing saved, clear message, retry books once", async ({ page }, info) => {
  desktopOnly(info);
  const email = "verkko@example.test";
  await startBooking(page);
  await enterMulti(page);
  await pick(page, WD[8], ["10:00", "12:00"]);
  await toDetails(page);
  await fillDetails(page, "Verkko Katko", email);
  let aborted = 0;
  await page.route("**/api/booking/group", (route) => { aborted++; return route.abort("internetdisconnected"); });
  await confirm(page);
  await expect(page.getByText("Yhteys katkesi, eikä varausta tallennettu.")).toBeVisible({ timeout: 20_000 });
  expect(aborted).toBe(3); // same idempotency key each time, then a status lookup
  await page.unroute("**/api/booking/group");
  await confirm(page);
  await expect(page.getByRole("heading", { name: "Varaus vahvistettu" })).toBeVisible();
  await expect.poll(async () => (await mailsTo(email)).length).toBe(1);
});

test("lost response: the browser retries with the same key and the server replays", async ({ page, request }, info) => {
  desktopOnly(info);
  const email = "uusinta@example.test";
  await startBooking(page);
  await enterMulti(page);
  await pick(page, WD[8], ["14:00"]);
  await pick(page, WD[9], ["14:00"]);
  await toDetails(page);
  await fillDetails(page, "Uusinta Asiakas", email);
  const keys: string[] = [];
  let first = true;
  await page.route("**/api/booking/group", async (route) => {
    keys.push((route.request().postDataJSON() as { idempotencyKey: string }).idempotencyKey);
    if (first) {
      first = false;
      await route.fetch(); // the server commits the group …
      return route.abort("connectionreset"); // … but the answer never arrives
    }
    return route.continue();
  });
  await confirm(page);
  await expect(page.getByRole("heading", { name: "Varaus vahvistettu" })).toBeVisible({ timeout: 20_000 });
  expect(keys).toHaveLength(2);
  expect(keys[1]).toBe(keys[0]);
  const status = (await (await request.get(`/api/booking/group/status?key=${keys[0]}`)).json()) as { group: { occurrences: unknown[] } };
  expect(status.group.occurrences).toHaveLength(2);
  expect((await bookingsOn(request, WD[8])).filter((b) => b.customer_email === email)).toHaveLength(1);
  await expect.poll(async () => (await mailsTo(email)).length).toBe(1);
  await page.waitForTimeout(1500);
  expect(await mailsTo(email)).toHaveLength(1);
});

test("refresh while the answer is pending: the page recovers the saved group", async ({ page, request }, info) => {
  desktopOnly(info);
  const email = "paivitys@example.test";
  await startBooking(page);
  await enterMulti(page);
  await pick(page, WD[9], ["10:00", "12:00"]);
  await toDetails(page);
  await fillDetails(page, "Päivitys Asiakas", email);
  let key = "";
  await page.route("**/api/booking/group", async (route) => {
    key = (route.request().postDataJSON() as { idempotencyKey: string }).idempotencyKey;
    await route.fetch(); // committed; the response never reaches the page …
    await new Promise(() => {}); // … which is refreshed while still waiting
  });
  await confirm(page);
  await expect.poll(async () => (await mailsTo(email)).length).toBe(1);
  // Refresh while the request is still in flight (the navigation cancels it).
  await page.reload();
  await page.unrouteAll({ behavior: "ignoreErrors" });
  await expect(page.getByRole("heading", { name: "Varaus vahvistettu" })).toBeVisible();
  await expect(page.getByText(shortLine(WD[9], "10:00"))).toBeVisible();
  await expect(page.getByText(shortLine(WD[9], "12:00"))).toBeVisible();
  const status = (await (await request.get(`/api/booking/group/status?key=${key}`)).json()) as { group: { occurrences: unknown[] } };
  expect(status.group.occurrences).toHaveLength(2);
  expect((await bookingsOn(request, WD[9])).filter((b) => b.customer_email === email)).toHaveLength(2);
});

test("email outage after commit keeps the booking; the retry delivers once", async ({ page, request }, info) => {
  desktopOnly(info);
  test.setTimeout(180_000);
  const email = "postikatko@example.test";
  await fetch(`${EMAIL_API}/control`, { method: "POST", body: JSON.stringify({ failNext: 2 }) });
  await startBooking(page);
  await enterMulti(page);
  await pick(page, WD[10], ["10:00", "12:00"]);
  await toDetails(page);
  await fillDetails(page, "Posti Katko", email);
  const answered = page.waitForResponse((r) => r.url().endsWith("/api/booking/group") && r.request().method() === "POST");
  await confirm(page);
  const { groupId } = (await (await answered).json()) as { groupId: string };
  await expect(page.getByRole("heading", { name: "Varaus vahvistettu" })).toBeVisible();
  const owner = await admin(request);
  type Job = { event_type: string; entity_id: string; status: string; last_error: string | null };
  const job = async () => (await owner.get<{ jobs: Job[] }>("/api/admin/outbox")).jobs
    .find((j) => j.entity_id === groupId && j.event_type === "booking-group-confirmation");
  await expect.poll(async () => (await job())?.last_error, { timeout: 20_000 }).toBe("resend_http_503");
  expect((await job())?.status).toBe("pending");
  expect(await mailsTo(email)).toHaveLength(0);
  expect((await bookingsOn(request, WD[10])).filter((b) => b.group_id === groupId)).toHaveLength(2);

  // Backoff is one minute; then the scheduled recovery re-sends.
  await page.waitForTimeout(62_000);
  await fetch(`${BASE}/__scheduled?cron=*/5+*+*+*+*`);
  await expect.poll(async () => (await mailsTo(email)).length, { timeout: 30_000 }).toBe(1);
  await fetch(`${BASE}/__scheduled?cron=*/5+*+*+*+*`);
  await page.waitForTimeout(2000);
  expect(await mailsTo(email)).toHaveLength(1);
  expect((await job())?.status).toBe("sent");
  expect((await bookingsOn(request, WD[10])).filter((b) => b.group_id === groupId)).toHaveLength(2);
});

// ───────────────────────── Keyboard and accessibility ───────────────────────

test("keyboard: enter multi-select, toggle times, change day, remove; axe clean", async ({ page }, info) => {
  desktopOnly(info);
  await startBooking(page);
  const toggle = page.getByRole("button", { name: "Valitse useampi aika" });
  await toggle.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByText("Valitse kaikki haluamasi ajat.")).toBeVisible();
  const prev = page.getByRole("button", { name: "Edellinen kuukausi" });
  while (await prev.isEnabled()) await prev.click();
  for (let i = 0; i < 4 && !(await dayButton(page, WD[15]).isVisible()); i++) await page.getByRole("button", { name: "Seuraava kuukausi" }).click();
  await dayButton(page, WD[15]).focus();
  await page.keyboard.press("Enter");
  // Focus moves to the step heading after a step change.
  await expect(page.getByRole("heading", { name: "Valitse ajat" })).toBeFocused();
  await timeButton(page, "09:00").focus();
  await page.keyboard.press("Space");
  await expect(timeButton(page, "09:00")).toHaveAttribute("aria-pressed", "true");
  await expect(timeButton(page, "09:00")).toBeFocused();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter"); // 10.00 (9.30 is skipped: it overlaps and is aria-disabled but focusable)
  // Day change keeps focus on the control used and keeps selections.
  const next = page.getByRole("button", { name: "Seuraava vapaa päivä" });
  await next.focus();
  await page.keyboard.press("Enter");
  await expect(next).toBeFocused();
  await expect(page.getByText(formatDateFi(nextOpen(WD[15])), { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Edellinen vapaa päivä" }).click();
  await expect(timeButton(page, "09:00")).toHaveAttribute("aria-pressed", "true");
  const summary = page.getByRole("button", { name: "Näytä valitut ajat" });
  await summary.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "Piilota valitut ajat" })).toHaveAttribute("aria-expanded", "true");
  expect(await seriousA11y(page)).toEqual([]);
  await page.getByRole("button", { name: `Poista ${formatDateFi(WD[15])} klo 9.00` }).focus();
  await page.keyboard.press("Enter");
  // Removed row is gone; focus lands on the selection count, not the page body.
  await expect(countText(page)).toBeFocused();
  await expect(page.getByRole("button", { name: `Poista ${formatDateFi(WD[15])} klo 9.00` })).toHaveCount(0);
});

// ─────────────────────────────── Mobile (direct) ────────────────────────────

test("mobile: multi-select across dates, summary, remove one, book; no overflow; axe", async ({ page }, info) => {
  mobileOnly(info);
  const email = "mobiili-ryhma@example.test";
  await startBooking(page);
  await noOverflow(page);
  await enterMulti(page);
  await pick(page, WD[14], ["12:00"]);
  await noOverflow(page);
  // Change date with the day arrows, then via the calendar.
  const day2 = nextOpen(WD[14]);
  await page.getByRole("button", { name: "Seuraava vapaa päivä" }).click();
  await expect(page.getByText(formatDateFi(day2), { exact: true })).toBeVisible();
  await timeButton(page, "12:00").click();
  await pick(page, WD[16], ["15:00", "10:00"]);
  await expect(countText(page)).toHaveText("4 aikaa valittu");
  // The summary bar stays in view at the bottom of the screen.
  const bar = page.getByRole("region", { name: "Valitut ajat" });
  await expect(bar).toBeInViewport();
  await page.getByRole("button", { name: "Näytä valitut ajat" }).click();
  await expect(page.locator("#booking-selected-times").getByRole("listitem")).toHaveCount(4);
  await noOverflow(page);
  expect(await seriousA11y(page)).toEqual([]);
  // Touch targets: remove and toggle controls are at least 44 px tall.
  for (const box of [await page.getByRole("button", { name: /^Poista / }).first().boundingBox(), await timeButton(page, "15:00").boundingBox()]) {
    expect(box!.height).toBeGreaterThanOrEqual(44);
  }
  await page.getByRole("button", { name: `Poista ${formatDateFi(WD[16])} klo 10.00` }).click();
  await expect(countText(page)).toHaveText("3 aikaa valittu");
  await toDetails(page);
  await expect(page.getByRole("region", { name: "Valitut ajat" }).getByRole("listitem"))
    .toHaveText([shortLine(WD[14], "12:00"), shortLine(day2, "12:00"), shortLine(WD[16], "15:00")]);
  await noOverflow(page);
  await fillDetails(page, "Mobiili Ryhmä", email);
  await noOverflow(page);
  await confirm(page);
  await expect(page.getByRole("heading", { name: "Varaus vahvistettu" })).toBeVisible();
  await expect(page.getByText("(3 aikaa)")).toBeVisible();
  await noOverflow(page);
  expect(await seriousA11y(page)).toEqual([]);
  await expect.poll(async () => (await mailsTo(email)).length).toBe(1);
  for (const [d, t] of [[WD[14], "12:00"], [day2, "12:00"], [WD[16], "15:00"]]) expect((await mailsTo(email))[0].text).toContain(emailLine(d, t));
});

test("mobile: stale time is flagged, nothing booked, corrected booking succeeds", async ({ page, request }, info) => {
  mobileOnly(info);
  const email = "mobiili-ristiriita@example.test";
  await startBooking(page);
  await enterMulti(page);
  await pick(page, WD[17], ["12:00"]);
  await pick(page, WD[18], ["12:00"]);
  await toDetails(page);
  await fillDetails(page, "Mobiili Ristiriita", email);
  await competitorBooks(request, WD[18], "12:00");
  await confirm(page);
  await expect(page.getByText(`Yksi valitsemistasi ajoista ei ole enää vapaa: ${formatDayShortFi(WD[18])} klo 12.00`)).toBeVisible();
  await noOverflow(page);
  expect((await bookingsOn(request, WD[17])).filter((b) => b.customer_email === email)).toHaveLength(0);
  await page.getByRole("button", { name: `Poista ${formatDateFi(WD[18])} klo 12.00` }).click();
  await timeButton(page, "14:00").click();
  await toDetails(page);
  await page.getByRole("button", { name: "Jatka tarkistukseen" }).click();
  // A lost read-only recheck must recover without resubmitting a booking.
  let interrupted=0;
  await page.route('**/api/booking/group/preview',route=>{
    if(interrupted++===0)return route.abort('connectionreset');
    return route.continue();
  });
  await confirm(page);
  await expect(page.getByRole("heading", { name: "Varaus vahvistettu" })).toBeVisible();
  expect(interrupted).toBe(2);
  await expect.poll(async () => (await mailsTo(email)).length).toBe(1);
});
