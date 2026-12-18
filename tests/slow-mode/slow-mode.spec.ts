import { randomUUID } from "node:crypto";
import { expect, test, type APIRequestContext, type BrowserContext, type Page, type TestInfo } from "@playwright/test";
import { formatDateFi } from "../../src/lib/booking/time";
import { SLOW_MODE_PROFILES } from "../../src/lib/slow-mode";
import { BOOKING_E2E } from "../booking-e2e/env.mjs";
import { applyNetworkProfile, networkProfileName } from "./network";
import { activeProfile } from "./profile.mjs";

// Slow Mode journeys (docs/SLOW_MODE.md): the site must stay fully usable when
// every server answer is ~3x (SLOW) or ~10x (EXTREME) slower, optionally on a
// throttled network. Real built Worker + fresh local D1 + mocks (serve.mjs).

const BASE = BOOKING_E2E.base;
const EMAIL_API = `http://127.0.0.1:${BOOKING_E2E.emailPort}`;
const PROFILE = activeProfile() as keyof typeof SLOW_MODE_PROFILES;
const MIN_DELAY = PROFILE === "NORMAL" ? 0 : SLOW_MODE_PROFILES[PROFILE].minDelayMs;
const TURNSTILE_STUB = "window.turnstile={render(el,o){setTimeout(()=>o.callback(o.action+':ok'),30);return 'mock'},remove(){}};";

let ipCounter = 0;
async function prepare(context: BrowserContext, info: TestInfo) {
  ipCounter++;
  await context.setExtraHTTPHeaders({ "cf-connecting-ip": `10.${info.project.name === "desktop" ? 3 : 4}.0.${ipCounter}` });
  await context.route("https://challenges.cloudflare.com/turnstile/v0/api.js**", (route) =>
    route.fulfill({ contentType: "text/javascript", body: TURNSTILE_STUB }));
}
test.beforeEach(async ({ context, page }, info) => {
  await prepare(context, info);
  await applyNetworkProfile(page, networkProfileName());
});

/** Bookable Mon–Thu dates from +2 days; desktop and mobile use different ones. */
function workday(index: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + 2);
  const out: string[] = [];
  while (out.length <= index) {
    if ([1, 2, 3, 4].includes(d.getUTCDay())) out.push(d.toISOString().slice(0, 10));
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return out[index];
}
const dateFor = (info: TestInfo, n: number) => workday(info.project.name === "desktop" ? n : n + 10);

/** The X-Slow-Mode-Delay header: one value (never two layers), at least the profile's floor. */
function expectDelayHeader(value: string | null | undefined) {
  if (PROFILE === "NORMAL") { expect(value ?? null).toBeNull(); return; }
  expect(value, "Slow Mode header").toMatch(/^\d+$/);
  expect(Number(value)).toBeGreaterThanOrEqual(MIN_DELAY);
}

async function mailsTo(address: string) {
  const res = await fetch(`${EMAIL_API}/emails`);
  return ((await res.json()) as { emails: { to: string[]; text: string }[] }).emails.filter((m) => m.to.includes(address));
}
async function adminApi(request: APIRequestContext) {
  const login = await request.post("/api/admin/password-login", {
    headers: { origin: BASE, "cf-connecting-ip": `10.7.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}` },
    data: { email: BOOKING_E2E.admin.email, password: BOOKING_E2E.admin.password, turnstileToken: "admin-login:ok" },
  });
  expect(login.status()).toBe(200);
  const csrf = ((await login.json()) as { csrf: string }).csrf;
  const headers = { origin: BASE, cookie: login.headers()["set-cookie"].split(";")[0], "x-csrf-token": csrf };
  return { get: async <T>(path: string) => (await (await request.get(path, { headers })).json()) as T };
}
async function confirmedOn(request: APIRequestContext, date: string) {
  const a = await adminApi(request);
  return (await a.get<{ bookings: { status: string; customer_email: string }[] }>(`/api/admin/calendar?from=${date}&to=${date}`))
    .bookings.filter((b) => b.status === "confirmed");
}

// ─────────────────────── 1. Initial load, 3. navigation ───────────────────────

test("initial load is delayed once, stays stable and navigation has no races", async ({ page }) => {
  const response = await page.goto("/");
  expectDelayHeader(response?.headers()["x-slow-mode-delay"]);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

  // Layout stability while slow resources arrive.
  const cls = await page.evaluate(() => new Promise<number>((resolve) => {
    let total = 0;
    new PerformanceObserver((list) => {
      for (const e of list.getEntries() as (PerformanceEntry & { value: number; hadRecentInput: boolean })[]) if (!e.hadRecentInput) total += e.value;
    }).observe({ type: "layout-shift", buffered: true });
    setTimeout(() => resolve(total), 1_000);
  }));
  expect(cls).toBeLessThan(0.1);

  // Ordinary navigation between pages.
  for (const path of ["/palvelut", "/hinnasto", "/yhteystiedot"]) {
    const r = await page.goto(path);
    expect(r?.status()).toBe(200);
    expectDelayHeader(r?.headers()["x-slow-mode-delay"]);
    await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
  }
  const contactHeading = (await page.getByRole("heading", { level: 1 }).textContent()) ?? "";

  // Rapid navigation: the user changes their mind before the first page answers.
  await page.goto("/");
  const first = page.getByRole("link", { name: /^Hinnasto$/ }).filter({ visible: true }).first();
  const second = page.getByRole("link", { name: /^Yhteystiedot$/ }).filter({ visible: true }).first();
  if (await first.count() && await second.count()) {
    await first.click({ noWaitAfter: true });
    await page.goto("/yhteystiedot");
    await expect(page).toHaveURL(/\/yhteystiedot$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(contactHeading);
    // Wait past the slowest answer: the earlier navigation must not win late.
    await page.waitForTimeout(MIN_DELAY * 3);
    await expect(page).toHaveURL(/\/yhteystiedot$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(contactHeading);
  }
});

// ────────────── 6. creating records, 8. saving, 11. error handling ──────────────

test("contact form: feedback while sending, values kept, double click sends once", async ({ page }, info) => {
  const email = `hidas-${info.project.name}@example.test`;
  let posts = 0;
  page.on("request", (r) => { if (r.url().endsWith("/api/contact") && r.method() === "POST") posts++; });
  await page.goto("/yhteystiedot");
  const name = page.getByRole("textbox", { name: "Nimi", exact: true });
  const mail = page.getByRole("textbox", { name: "Sähköposti", exact: true });
  const message = page.getByRole("textbox", { name: "Viesti", exact: true });
  await name.fill("Hidas Testaaja");
  await mail.fill(email);
  await message.fill("Hitaan tilan testiviesti.");
  const button = page.getByRole("button", { name: /Lähetä viesti|Lähetetään…/ });
  await button.scrollIntoViewIfNeeded();
  await expect(button).toBeEnabled();
  const answer = page.waitForResponse((r) => r.url().endsWith("/api/contact") && r.request().method() === "POST");
  await button.dblclick();
  if (PROFILE !== "NORMAL") {
    // While the server is slow: visible progress, no second submit, values kept.
    await expect(button).toHaveText("Lähetetään…");
    await expect(button).toBeDisabled();
    await expect(button).toHaveAttribute("aria-busy", "true");
    await expect(name).toHaveValue("Hidas Testaaja");
    await expect(message).toHaveValue("Hitaan tilan testiviesti.");
  }
  const res = await answer;
  expect(res.status()).toBe(200);
  expectDelayHeader(res.headers()["x-slow-mode-delay"]);
  await expect(page.getByRole("status")).toContainText("Kiitos");
  expect(posts).toBe(1);
  await expect.poll(async () => (await mailsTo(BOOKING_E2E.ownerEmail)).filter((m) => m.text.includes(email)).length).toBe(1);
});

test("contact form: a failed request ends loading, explains and keeps the values", async ({ page }) => {
  await page.route("**/api/contact", (route) => route.abort("connectionreset"));
  await page.goto("/yhteystiedot");
  await page.getByRole("textbox", { name: "Nimi", exact: true }).fill("Virhe Testaaja");
  await page.getByRole("textbox", { name: "Sähköposti", exact: true }).fill("virhe@example.test");
  await page.getByRole("textbox", { name: "Viesti", exact: true }).fill("Tämä ei mene perille.");
  const button = page.getByRole("button", { name: "Lähetä viesti" });
  await button.scrollIntoViewIfNeeded();
  await expect(button).toBeEnabled();
  await button.click();
  await expect(page.getByText("Yhteysvirhe. Tarkista verkkoyhteys ja yritä uudelleen.")).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Viesti", exact: true })).toHaveValue("Tämä ei mene perille.");
  await expect(page.getByRole("button", { name: "Lähetä viesti" })).toBeVisible();
});

// ─────────── 4. viewing records, 6. creating, 12. simultaneous users ───────────

async function bookOne(page: Page, date: string, time: string, email: string, doubleClick = false) {
  await page.goto("/ajanvaraus");
  await page.getByRole("button", { name: /^Fysioterapia/ }).click();
  await expect(page.getByRole("heading", { name: "Valitse päivä" })).toBeVisible();
  await expect(page.getByRole("button", { name: /vapaata aikaa/ }).first()).toBeVisible();
  const day = page.getByRole("button", { name: new RegExp(`^${formatDateFi(date).replace(/\./g, "\\.")},`) });
  for (let i = 0; i < 4 && !(await day.isVisible()); i++) await page.getByRole("button", { name: "Seuraava kuukausi" }).click();
  await day.click();
  await expect(page.getByRole("heading", { name: "Valitse aika" })).toBeVisible();
  await page.getByRole("button", { name: `${Number(time.slice(0, 2))}.00`, exact: true }).click();
  await expect(page.getByRole("heading", { name: "Sinun tietosi" })).toBeVisible();
  await page.getByLabel("Nimi").fill("Hidas Asiakas");
  await page.getByLabel("Sähköposti").fill(email);
  await page.getByRole("button", { name: "Jatka tarkistukseen" }).click();
  await expect(page.getByRole("heading", { name: "Tarkista varaus" })).toBeVisible();
  const confirm = page.getByRole("button", { name: "Vahvista varaus" });
  await expect(confirm).toBeEnabled();
  if (doubleClick) await confirm.dblclick(); else await confirm.click();
  if (PROFILE !== "NORMAL") await expect(page.getByRole("button", { name: "Vahvistetaan…" })).toBeDisabled();
  await expect(page.getByRole("heading", { name: "Varaus vahvistettu" })).toBeVisible();
}

test("booking: slow answers keep the flow usable and a double click books once", async ({ page, request }, info) => {
  const date = dateFor(info, 0);
  const email = `varaus-${info.project.name}@example.test`;
  await bookOne(page, date, "10:00", email, true);
  await expect.poll(async () => (await confirmedOn(request, date)).filter((b) => b.customer_email === email).length).toBe(1);
  await expect.poll(async () => (await mailsTo(email)).length).toBe(1);
});

test("two customers book at the same time on a slow server: both succeed, nothing duplicated", async ({ browser, request }, info) => {
  const date = dateFor(info, 1);
  const pages = await Promise.all([0, 1].map(async () => {
    const context = await browser.newContext({ baseURL: BASE });
    await prepare(context, info);
    const page = await context.newPage();
    await applyNetworkProfile(page, networkProfileName());
    return page;
  }));
  await Promise.all([
    bookOne(pages[0], date, "11:00", `rinnakkain-a-${info.project.name}@example.test`),
    bookOne(pages[1], date, "13:00", `rinnakkain-b-${info.project.name}@example.test`),
  ]);
  const rows = await confirmedOn(request, date);
  expect(rows.filter((b) => b.customer_email.startsWith("rinnakkain-")).length).toBe(2);
  await Promise.all(pages.map((p) => p.context().close()));
});

// ───── 2. login, 5. search, 7. edit, 9. delete, 10. files, logout (admin) ─────

test("admin under Slow Mode: sign in, search, cancel, upload and delete a file, sign out", async ({ page, request }, info) => {
  test.skip(info.project.name !== "desktop", "one admin session; the admin UI has its own mobile suite");
  // Something to find: a booking made through the API.
  const date = dateFor(info, 2);
  const customer = `haettava-${randomUUID().slice(0, 8)}@example.test`;
  const made = await request.post("/api/booking", {
    headers: { origin: BASE, "cf-connecting-ip": "10.6.0.1" },
    data: { idempotencyKey: randomUUID(), turnstileToken: "booking:ok", service: "fysioterapia", date, time: "14:00", name: "Haettava Asiakas", email: customer },
  });
  expect(made.status()).toBe(201);
  expectDelayHeader(made.headers()["x-slow-mode-delay"]);

  // Login: the button shows progress and cannot be pressed twice.
  await page.goto("/admin/login");
  await page.getByLabel("Sähköposti").fill(BOOKING_E2E.admin.email);
  await page.getByLabel("Salasana", { exact: true }).fill(BOOKING_E2E.admin.password);
  const signIn = page.getByRole("button", { name: "Kirjaudu", exact: true });
  await expect(signIn).toBeEnabled();
  await signIn.click();
  if (PROFILE !== "NORMAL") await expect(page.getByRole("button", { name: "Odota…" })).toBeDisabled();
  await expect(page).toHaveURL(/\/admin$/);

  // Search and open the record.
  // The loading state is shown while the slow data arrives, then replaced.
  await page.goto("/admin/varaukset", { waitUntil: "commit" });
  if (PROFILE !== "NORMAL") await expect(page.getByRole("status").filter({ hasText: "Ladataan…" })).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Hae nimellä tai sähköpostilla" })).toBeVisible();
  await expect(page.getByText("Ladataan…")).toHaveCount(0);
  await page.getByRole("textbox", { name: "Hae nimellä tai sähköpostilla" }).fill(customer);
  await page.getByRole("button", { name: "Hae", exact: true }).click();
  await expect(page.getByRole("status")).toHaveText("Haku päivitetty.");
  const row = page.getByRole("listitem").filter({ hasText: customer });
  await expect(row).toHaveCount(1);
  await expect(row).toContainText("Vahvistettu");

  // Update the record (cancel the booking); the dialog is accepted once.
  page.once("dialog", (d) => d.accept());
  await row.getByRole("button", { name: "Peru varaus" }).click();
  await expect(page.getByRole("status")).toHaveText("Varaus peruttu. Ilmoitus on lähetysjonossa.");
  await expect(page.getByRole("listitem").filter({ hasText: customer })).toContainText("Peruttu");

  // File upload and deletion.
  await page.goto("/admin/kuvat");
  await expect(page.getByLabel("Lataa kuva")).toBeVisible();
  const before = await page.getByRole("button", { name: "Poista käyttämätön kuva" }).count();
  await page.getByLabel("Lataa kuva").setInputFiles("public/images/johanna-koysi-640.jpg");
  if (PROFILE !== "NORMAL") await expect(page.getByLabel("Lataa kuva")).toBeDisabled();
  await expect(page.getByRole("status")).toHaveText("Kuva ladattu. Lisää kuva sivulle sisällön editorissa.");
  await expect(page.getByRole("button", { name: "Poista käyttämätön kuva" })).toHaveCount(before + 1);
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Poista käyttämätön kuva" }).last().click();
  await expect(page.getByRole("status")).toHaveText("Kuva poistettu.");
  await expect(page.getByRole("button", { name: "Poista käyttämätön kuva" })).toHaveCount(before);

  // Sign out.
  await page.getByRole("button", { name: "Kirjaudu ulos" }).click();
  await expect(page).toHaveURL(/\/admin\/login$/);
});
