import { expect, test } from "@playwright/test";

// These tests create data (a booking, a contact email). Tagged @writes so they
// can be excluded when smoke-testing production.

test("contact form validates and sends @writes", async ({ page }) => {
  await page.goto("/yhteystiedot?aihe=koulutus");
  await page.getByRole("button", { name: "Lähetä viesti" }).click();
  await expect(page.getByText("Kirjoita nimesi.")).toBeVisible();
  await expect(page.getByLabel(/^Nimi/)).toBeFocused();

  await page.getByLabel(/^Nimi/).fill("Testi Henkilö");
  await page.getByLabel(/^Sähköposti/).fill("testi@example.fi");
  await page.getByLabel(/^Viesti/).fill("Haluaisimme kysyä koulutuksesta henkilöstöllemme.");
  await page.waitForTimeout(2600); // minimum fill time (anti-spam)
  await page.getByRole("button", { name: "Lähetä viesti" }).click();
  await expect(page.getByText("Kiitos viestistäsi!")).toBeVisible();
});

test("booking flow end to end, then the slot is gone @writes", async ({ page, request }) => {
  await page.goto("/ajanvaraus");
  await page.getByRole("button", { name: /Tutustumiskeskustelu/ }).click();

  const days = page.getByRole("button", { name: /vapaata aikaa/ });
  await expect(days.first()).toBeVisible();
  await days.first().click();

  const slots = page.locator("ul button[aria-pressed]");
  await expect(slots.first()).toBeVisible();
  const slotCount = await slots.count();
  const chosen = slots.nth(slotCount - 1);
  await chosen.click();

  await page.getByLabel(/^Nimi/).fill("E2E Asiakas");
  await page.getByLabel(/^Sähköposti/).fill("e2e@example.fi");
  await page.getByLabel(/^Puhelin/).fill("+358 40 123 4567");
  await page.getByRole("button", { name: "Jatka tarkistukseen" }).click();

  await expect(page.getByRole("heading", { name: "Tarkista varaus" })).toBeVisible();
  await expect(page.getByText("e2e@example.fi")).toBeVisible();
  await page.waitForTimeout(2600);
  const [response] = await Promise.all([
    page.waitForResponse((r) => r.url().endsWith("/api/booking") && r.request().method() === "POST"),
    page.getByRole("button", { name: "Vahvista varaus" }).click(),
  ]);
  expect(response.status()).toBe(201);
  const { booking } = await response.json();
  await expect(page.getByRole("heading", { name: "Varaus vahvistettu" })).toBeVisible();

  // The booked start time is no longer offered.
  const availability = await (await request.get("/api/booking/availability?service=tutustumiskeskustelu")).json();
  const day = (availability.days as { date: string; slots: string[] }[]).find((d) => d.date === booking.date);
  expect(day?.slots ?? []).not.toContain(booking.startTime);
});

test("booking API rejects a double booking @writes", async ({ request }) => {
  const av = await (await request.get("/api/booking/availability?service=uraohjaus")).json();
  const day = av.days.at(-1);
  const time = day.slots.at(-1);
  const body = {
    service: "uraohjaus",
    date: day.date,
    time,
    name: "API Testi",
    email: "api@example.fi",
    elapsedMs: 5000,
  };
  const first = await request.post("/api/booking", { data: body });
  expect(first.status()).toBe(201);
  const second = await request.post("/api/booking", { data: body });
  expect(second.status()).toBe(409);
});

test("booking API validates input and ignores bots", async ({ request }) => {
  const bad = await request.post("/api/booking", { data: { service: "uraohjaus", date: "x", time: "y", name: "", email: "no", elapsedMs: 5000 } });
  expect(bad.status()).toBe(422);
  const bot = await request.post("/api/booking", { data: { website: "spam", elapsedMs: 5000 } });
  expect(bot.status()).toBe(400);
  const crossSite = await request.post("/api/contact", {
    data: { name: "X", email: "a@b.fi", message: "1234567890" },
    headers: { Origin: "https://evil.example" },
  });
  expect(crossSite.status()).toBe(403);
});
