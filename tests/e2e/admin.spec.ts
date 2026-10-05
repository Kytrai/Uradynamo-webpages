import { expect, test, type Page } from "@playwright/test";
import sharp from "sharp";
import { E2E_USER } from "./global-setup";
import { availability, booking, freeSlot, loginAsAdmin } from "./helpers";

async function openMenuIfMobile(page: Page, isMobile: boolean) {
  if (isMobile) await page.getByRole("button", { name: "Valikko" }).click();
}

test.describe("admin acceptance (spec §22)", () => {
  test("login → edit → save → publish → image → block time → booking → logout", async ({ page, request, isMobile }, info) => {
    const unique = `${info.project.name}-${Date.now()}`;
    const newTitle = `Testiotsikko ${unique}`;

    // 1. Admin signs in.
    await loginAsAdmin(page);
    await expect(page.getByRole("heading", { name: "Yleiskatsaus" })).toBeVisible();

    // 2. Opens the home page editor.
    await openMenuIfMobile(page, isMobile);
    await page.getByRole("link", { name: "Etusivu" }).first().click();
    await expect(page.getByRole("heading", { name: "Etusivu", level: 1 })).toBeVisible();
    const title = page.getByLabel("Pääotsikko");
    const original = await title.inputValue();

    // 3–4. Changes text and saves a draft: the public page is unchanged.
    await title.fill(newTitle);
    await expect(page.getByText("Tallentamattomia muutoksia")).toBeVisible();
    await page.getByRole("button", { name: "Tallenna" }).click();
    await expect(page.getByText("Luonnos tallennettu")).toBeVisible();
    const before = await request.get("/");
    expect(await before.text()).not.toContain(newTitle);

    // 5–6. Publishes: the change is live without a deploy.
    await page.getByRole("button", { name: "Julkaise" }).click();
    await expect(page.getByText("Julkaistu! Muutokset näkyvät nyt sivustolla.")).toBeVisible();
    await expect.poll(async () => (await (await request.get("/")).text()).includes(newTitle)).toBe(true);

    // 7–8. Replaces the hero image with an uploaded one and publishes.
    const jpeg = await sharp({ create: { width: 1600, height: 1200, channels: 3, background: "#be8c7e" } }).jpeg().toBuffer();
    await page.getByRole("button", { name: "Vaihda kuva" }).first().click();
    const picker = page.getByRole("dialog", { name: /^Valitse kuva/ });
    await picker.locator('input[type="file"]').setInputFiles({ name: "testikuva.jpg", mimeType: "image/jpeg", buffer: jpeg });
    await expect(picker).toBeHidden({ timeout: 20_000 });
    await page.getByRole("button", { name: "Rajaa ja kuvaa" }).first().click();
    const details = page.getByRole("dialog", { name: /^Muokkaa kuvaa/ });
    await details.getByLabel("Kuvan kuvaus (alt-teksti)").fill(`Testikuva ${unique}`);
    await details.getByRole("button", { name: "Tallenna" }).click();
    await expect(details).toBeHidden();
    await page.getByRole("button", { name: "Julkaise" }).click();
    await expect(page.getByText("Julkaistu! Muutokset näkyvät nyt sivustolla.")).toBeVisible();
    const site = await page.context().newPage();
    await site.goto("/");
    const heroImg = site.getByRole("img", { name: `Testikuva ${unique}` });
    await expect(heroImg).toBeVisible();
    expect(await heroImg.getAttribute("src")).toContain(encodeURIComponent("/storage/v1/object/public/media/"));
    await expect.poll(() => heroImg.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
    await site.close();

    // 9–11. Opens the calendar and blocks one time; it disappears from booking.
    const slot = await freeSlot(request, "tutustumiskeskustelu", isMobile ? 9 : 10);
    await openMenuIfMobile(page, isMobile);
    await page.getByRole("link", { name: "Kalenteri" }).click();
    await expect(page.getByRole("heading", { name: "Kalenteri", level: 1 })).toBeVisible();
    await page.getByLabel("Päivä", { exact: true }).fill(slot.date);
    await page.getByLabel("Alkaa").fill(slot.time);
    const [h, m] = slot.time.split(":").map(Number);
    const end = `${String(h + (m === 30 ? 1 : 0)).padStart(2, "0")}:${m === 30 ? "00" : "30"}`;
    await page.getByLabel("Päättyy").fill(end);
    await page.getByLabel(/^Syy/).fill(`E2E-esto ${unique}`);
    await page.getByRole("button", { name: "Estä aika" }).click();
    await expect(page.getByText("Aika estetty.")).toBeVisible();
    const day = (await availability(request, "tutustumiskeskustelu")).find((d) => d.date === slot.date);
    expect(day?.slots ?? []).not.toContain(slot.time);

    // 12. Opens an existing booking.
    const target = await freeSlot(request, "uraohjaus", isMobile ? 12 : 13);
    const created = await request.post("/api/booking", { data: booking(target, { name: `Varaaja ${unique}`, email: `varaaja-${info.project.name}@example.fi` }) });
    expect(created.status()).toBe(201);
    await openMenuIfMobile(page, isMobile);
    await page.getByRole("link", { name: "Varaukset" }).click();
    await page.getByRole("link", { name: new RegExp(`Varaaja ${unique}`) }).click();
    await expect(page.getByText(`varaaja-${info.project.name}@example.fi`)).toBeVisible();
    await expect(page.getByRole("heading", { name: "Peru varaus" })).toBeVisible();

    // Restore the original title so other tests see the default content.
    await openMenuIfMobile(page, isMobile);
    await page.getByRole("link", { name: "Etusivu" }).first().click();
    await page.getByLabel("Pääotsikko").fill(original);
    await page.getByRole("button", { name: "Julkaise" }).click();
    await expect(page.getByText("Julkaistu! Muutokset näkyvät nyt sivustolla.")).toBeVisible();

    // 13–14. Signs out; the admin is no longer reachable.
    await openMenuIfMobile(page, isMobile);
    await page.getByRole("button", { name: "Kirjaudu ulos" }).click();
    await expect(page).toHaveURL(/\/admin\/login/);
    await expect(page.getByText("Olet kirjautunut ulos.")).toBeVisible();
    await page.goto("/admin");
    await expect(page).toHaveURL(/\/admin\/login/);
    expect((await page.request.get("/api/admin/media")).status()).toBe(401);
  });

  test("admin can cancel a booking; the slot opens again", async ({ page, request }, info) => {
    test.skip(info.project.name === "mobile");
    const slot = await freeSlot(request, "uraohjaus", 15);
    const res = await request.post("/api/booking", { data: booking(slot, { name: "Peruttava Asiakas", email: "peru@example.fi" }) });
    const { booking: b } = await res.json();
    await loginAsAdmin(page);
    await page.goto(`/admin/varaukset/${b.id}`);
    page.once("dialog", (d) => d.accept());
    await page.getByLabel(/^Syy/).fill("Sairastuminen");
    await page.getByRole("button", { name: "Peru varaus" }).click();
    // The page re-renders with the new state.
    await expect(page.getByText("Peruttu", { exact: true }).first()).toBeVisible();
    await expect(page.getByText(/Sairastuminen/)).toBeVisible();
    await expect(page.getByRole("heading", { name: "Peru varaus" })).toHaveCount(0);
    const day = (await availability(request, "uraohjaus")).find((d) => d.date === slot.date);
    expect(day?.slots).toContain(slot.time);
  });
});

test.describe("admin access control", () => {
  test("pages and APIs require an admin session", async ({ page, request }) => {
    for (const path of ["/admin", "/admin/kalenteri", "/admin/varaukset", "/admin/sisalto/etusivu", "/admin/esikatselu/etusivu", "/admin/kuvat"]) {
      await page.goto(path);
      await expect(page, path).toHaveURL(/\/admin\/login$/);
    }
    expect((await request.get("/api/admin/media")).status()).toBe(401);
    expect((await request.post("/api/admin/media", { multipart: { file: { name: "x.jpg", mimeType: "image/jpeg", buffer: Buffer.from("x") } } })).status()).toBe(401);
    const forged = await request.get("/admin", { headers: { Cookie: "ud_admin_session=forged" }, maxRedirects: 0 });
    expect(forged.status()).toBe(307);
    const robots = (await request.get("/admin/login")).headers()["x-robots-tag"];
    expect(robots).toContain("noindex");
  });

  test("a signed-in user without the admin role is refused", async ({ page }) => {
    await page.goto("/admin/login");
    await page.getByLabel("Sähköposti").fill(E2E_USER.email);
    await page.getByLabel("Salasana").fill(E2E_USER.password);
    await page.getByRole("button", { name: "Kirjaudu" }).click();
    await expect(page).toHaveURL(/virhe=tunnus/);
    await expect(page.getByText(/ei ole ylläpito-oikeutta/)).toBeVisible();
    await page.goto("/admin");
    await expect(page).toHaveURL(/\/admin\/login$/);
  });

  test("wrong password is refused", async ({ page }) => {
    await page.goto("/admin/login");
    await page.getByLabel("Sähköposti").fill("e2e-admin@uradynamo.test");
    await page.getByLabel("Salasana").fill("väärä");
    await page.getByRole("button", { name: "Kirjaudu" }).click();
    await expect(page).toHaveURL(/virhe=tunnus/);
  });
});
