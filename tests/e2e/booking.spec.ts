import { expect, test } from "@playwright/test";
import { availability, booking, bookingUiToReview, db, freeSlot, loginAsAdmin, mockEmails, mockMode } from "./helpers";

test.describe("booking (critical path)", () => {
  test.afterEach(async () => {
    await mockMode({ fail: false });
  });

  test("full flow: book → confirmation → visible in admin → slot gone → email sent", async ({ page, browser, request }, info) => {
    const slot = await freeSlot(request, "uraohjaus", info.project.name === "mobile" ? 2 : 0);
    const email = `flow-${info.project.name}@example.fi`;
    await bookingUiToReview(page, /^Uraohjaus/, slot, email);

    const [response] = await Promise.all([
      page.waitForResponse((r) => r.url().endsWith("/api/booking") && r.request().method() === "POST"),
      page.getByRole("button", { name: "Vahvista varaus" }).click(),
    ]);
    expect(response.status()).toBe(201);
    const { booking: created } = await response.json();
    await expect(page.getByRole("heading", { name: "Varaus vahvistettu" })).toBeVisible();
    await expect(page.getByText(email)).toBeVisible();

    // The slot is no longer offered.
    const day = (await availability(request, "uraohjaus")).find((d) => d.date === slot.date);
    expect(day?.slots ?? []).not.toContain(slot.time);

    // A second visitor cannot book the same time.
    const second = await request.post("/api/booking", { data: booking(slot, { email: "toinen@example.fi" }) });
    expect(second.status()).toBe(409);
    expect((await second.json()).message).toBe("Tämä aika varattiin juuri. Valitse toinen aika.");

    // Confirmation + internal notification were delivered.
    await expect
      .poll(async () => (await mockEmails()).messages.filter((m) => m.to.includes(email) || m.subject.includes("E2E Asiakas")).length)
      .toBeGreaterThanOrEqual(2);

    // The booking appears in the admin panel with the customer's details.
    const adminPage = await (await browser.newContext()).newPage();
    await loginAsAdmin(adminPage);
    await adminPage.goto(`/admin/varaukset/${created.id}`);
    await expect(adminPage.getByText(email)).toBeVisible();
    await expect(adminPage.getByText("Vahvistettu")).toBeVisible();
    await expect(adminPage.getByText("Vahvistus asiakkaalle")).toBeVisible();
    await adminPage.goto("/admin/varaukset");
    await expect(adminPage.getByText("E2E Asiakas").first()).toBeVisible();
  });

  test("lost response: the browser retries with the same key and gets the same booking", async ({ page, request }, info) => {
    test.skip(info.project.name === "mobile", "network simulation runs once");
    const slot = await freeSlot(request, "uraohjaus", 4);
    const email = "katkos@example.fi";
    await bookingUiToReview(page, /^Uraohjaus/, slot, email);

    let first = true;
    await page.route("**/api/booking", async (route) => {
      if (first && route.request().method() === "POST") {
        first = false;
        await route.fetch(); // the server processes and commits the booking…
        await route.abort("connectionreset"); // …but the response never arrives
        return;
      }
      await route.continue();
    });
    await page.getByRole("button", { name: "Vahvista varaus" }).click();
    await expect(page.getByRole("heading", { name: "Varaus vahvistettu" })).toBeVisible({ timeout: 20_000 });

    const sql = db();
    const rows = await sql`select count(*)::int as n from public.bookings where customer_email = ${email}`;
    const replays = await sql`select count(*)::int as n from public.booking_events where type = 'booking.idempotent_replay'`;
    await sql.end();
    expect(rows[0].n).toBe(1);
    expect(replays[0].n).toBeGreaterThanOrEqual(1);
  });

  test("double click on confirm creates one booking", async ({ page, request }, info) => {
    test.skip(info.project.name === "mobile");
    const slot = await freeSlot(request, "tutustumiskeskustelu", 1);
    const email = "tuplaklikki@example.fi";
    await bookingUiToReview(page, /^Tutustumiskeskustelu/, slot, email);
    const button = page.getByRole("button", { name: "Vahvista varaus" });
    await button.dblclick();
    await expect(page.getByRole("heading", { name: "Varaus vahvistettu" })).toBeVisible();
    const sql = db();
    const [{ n }] = await sql`select count(*)::int as n from public.bookings where customer_email = ${email}`;
    await sql.end();
    expect(n).toBe(1);
  });

  test("two customers on the same slot: the second is told to pick another time", async ({ browser, request }, info) => {
    test.skip(info.project.name === "mobile");
    const slot = await freeSlot(request, "uraohjaus", 6);
    const a = await (await browser.newContext()).newPage();
    const b = await (await browser.newContext()).newPage();
    await bookingUiToReview(a, /^Uraohjaus/, slot, "eka@example.fi");
    await bookingUiToReview(b, /^Uraohjaus/, slot, "toka@example.fi");
    await a.getByRole("button", { name: "Vahvista varaus" }).click();
    await expect(a.getByRole("heading", { name: "Varaus vahvistettu" })).toBeVisible();
    await b.getByRole("button", { name: "Vahvista varaus" }).click();
    await expect(b.getByText("Tämä aika varattiin juuri. Valitse toinen aika.")).toBeVisible();
    await expect(b.getByRole("heading", { name: "Valitse aika" })).toBeVisible();
    await expect(b.getByRole("heading", { name: "Varaus vahvistettu" })).toHaveCount(0);
  });

  test("100 concurrent HTTP requests for one slot: exactly one booking", async ({ request }, info) => {
    test.skip(info.project.name === "mobile");
    const slot = await freeSlot(request, "fysioterapia", 0);
    const responses = await Promise.all(
      Array.from({ length: 100 }, (_, i) =>
        request.post("/api/booking", { data: booking(slot, { service: "fysioterapia", email: `rinnakkain${i}@example.fi` }) }),
      ),
    );
    const statuses = responses.map((r) => r.status());
    expect(statuses.filter((s) => s === 201)).toHaveLength(1);
    expect(statuses.filter((s) => s === 409)).toHaveLength(99);
    const sql = db();
    const [{ n }] = await sql`
      select count(*)::int as n from public.bookings b join public.services s on s.id = b.service_id
       where s.slug = 'fysioterapia' and b.booking_date = ${slot.date}::date and b.start_time = ${slot.time}::time
    `;
    await sql.end();
    expect(n).toBe(1);
  });

  test("email service outage: booking still succeeds, email is retried and delivered", async ({ page, request }, info) => {
    test.skip(info.project.name === "mobile");
    await mockMode({ fail: true, status: 503 });
    const slot = await freeSlot(request, "tutustumiskeskustelu", 3);
    const email = "postikatko@example.fi";
    await bookingUiToReview(page, /^Tutustumiskeskustelu/, slot, email);
    await page.getByRole("button", { name: "Vahvista varaus" }).click();
    await expect(page.getByRole("heading", { name: "Varaus vahvistettu" })).toBeVisible();

    const sql = db();
    await expect
      .poll(async () => (await sql`select o.status, o.attempts from public.email_outbox o join public.bookings b on b.id = o.booking_id where b.customer_email = ${email}`).map((r) => `${r.status}:${r.attempts}`))
      .toEqual(["pending:1", "pending:1"]);

    await mockMode({ fail: false });
    await sql`update public.email_outbox set next_attempt_at = now() where status = 'pending'`;
    expect((await request.get("/api/cron/outbox")).status()).toBe(401);
    const cron = await request.get("/api/cron/outbox", { headers: { Authorization: "Bearer e2e-cron-secret" } });
    expect(cron.status()).toBe(200);
    const rows = await sql`select o.status from public.email_outbox o join public.bookings b on b.id = o.booking_id where b.customer_email = ${email}`;
    await sql.end();
    expect(rows.map((r) => r.status)).toEqual(["sent", "sent"]);
    expect((await mockEmails()).messages.some((m) => m.to.includes(email))).toBe(true);
  });

  test("restores the result after a reload during submission", async ({ page, request }, info) => {
    test.skip(info.project.name === "mobile");
    const slot = await freeSlot(request, "tutustumiskeskustelu", 5);
    await bookingUiToReview(page, /^Tutustumiskeskustelu/, slot, "reload@example.fi");
    // Server commits, response is lost, and the customer reloads the page.
    await page.route("**/api/booking", async (route) => {
      await route.fetch();
      await route.abort("connectionreset");
    });
    await page.getByRole("button", { name: "Vahvista varaus" }).click();
    await page.waitForTimeout(500);
    await page.unroute("**/api/booking");
    await page.reload();
    await expect(page.getByRole("heading", { name: "Varaus vahvistettu" })).toBeVisible({ timeout: 15_000 });
  });

  test("database unavailable: clear message, never a fake success", async ({ page, request }) => {
    await page.goto("http://localhost:3101/ajanvaraus");
    await expect(page.getByText("Ajanvaraus ei ole juuri nyt käytettävissä. Yritä hetken kuluttua uudelleen.")).toBeVisible();
    const res = await request.post("http://localhost:3101/api/booking", { data: booking({ date: "2030-01-07", time: "10:00" }) });
    expect(res.status()).toBe(503);
    expect((await res.json()).message).toBe("Ajanvaraus ei ole juuri nyt käytettävissä. Yritä hetken kuluttua uudelleen.");
    expect((await request.get("http://localhost:3101/api/booking/availability?service=uraohjaus")).status()).toBe(503);
  });

  test("validation, bots and cross-site requests are rejected", async ({ request }) => {
    const bad = await request.post("/api/booking", { data: { ...booking({ date: "x", time: "y" }), email: "no" } });
    expect(bad.status()).toBe(422);
    const noKey = await request.post("/api/booking", { data: { ...booking({ date: "2030-01-07", time: "10:00" }), idempotencyKey: "1" } });
    expect(noKey.status()).toBe(400);
    const bot = await request.post("/api/booking", { data: booking({ date: "2030-01-07", time: "10:00" }, { website: "spam" }) });
    expect(bot.status()).toBe(400);
    const crossSite = await request.post("/api/booking", {
      data: booking({ date: "2030-01-07", time: "10:00" }),
      headers: { Origin: "https://evil.example" },
    });
    expect(crossSite.status()).toBe(403);
  });
});
