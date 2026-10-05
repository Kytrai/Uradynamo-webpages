import { expect, test, type Locator, type Page } from "@playwright/test";
import sharp from "sharp";
import { loginAsAdmin } from "./helpers";

const PUBLISHED = "Julkaistu! Muutokset näkyvät nyt sivustolla.";

const jpeg = (background: string, width = 1600, height = 1000) =>
  sharp({ create: { width, height, channels: 3, background } }).jpeg().toBuffer();

/** Dispatches a real browser drop event (as from the file manager) on a target. */
async function dropFiles(page: Page, target: Locator, files: { name: string; mimeType: string; buffer: Buffer }[]) {
  const payload = files.map((f) => ({ name: f.name, type: f.mimeType, data: f.buffer.toString("base64") }));
  const dataTransfer = await page.evaluateHandle((list) => {
    const dt = new DataTransfer();
    for (const f of list) {
      const bytes = Uint8Array.from(atob(f.data), (c) => c.charCodeAt(0));
      dt.items.add(new File([bytes], f.name, { type: f.type }));
    }
    return dt;
  }, payload);
  for (const type of ["dragenter", "dragover", "drop"]) await target.dispatchEvent(type, { dataTransfer });
}

test.describe("admin image management", () => {
  test.beforeEach(async ({ page }) => {
    await loginAsAdmin(page);
  });

  test("library: drag & drop several images, wrong type is rejected, describe + crop", async ({ page }, info) => {
    const tag = `${info.project.name}-${Date.now()}`;
    await page.goto("/admin/kuvat");
    const zone = page.getByTestId("library-dropzone");
    await dropFiles(page, zone, [
      { name: `kirjasto-a-${tag}.jpg`, mimeType: "image/jpeg", buffer: await jpeg("#1a352f") },
      { name: `kirjasto-b-${tag}.jpg`, mimeType: "image/jpeg", buffer: await jpeg("#ddb3a5") },
      { name: "muistio.txt", mimeType: "text/plain", buffer: Buffer.from("ei kuva") },
    ]);
    await expect(page.getByRole("alert").filter({ hasText: "muistio.txt" })).toBeVisible();
    await expect(page.getByText("Valmis ✓")).toHaveCount(2, { timeout: 30_000 });
    const card = page.getByRole("button", { name: `Muokkaa kuvaa kirjasto-a-${tag}.jpg` });
    await expect(card).toBeVisible();
    await expect(card).toContainText("Kuvaus puuttuu");

    // Describe and set the focal point with the keyboard.
    await card.click();
    const dialog = page.getByRole("dialog", { name: `Muokkaa kuvaa kirjasto-a-${tag}.jpg` });
    const handle = dialog.getByRole("button", { name: /^Tärkein kohta/ });
    await handle.focus();
    await page.keyboard.press("Shift+ArrowLeft");
    await page.keyboard.press("Shift+ArrowUp");
    await expect(handle).toHaveAccessibleName(/40 % vasemmalta, 40 % ylhäältä/);
    await dialog.getByLabel("Kuvan kuvaus (alt-teksti)").fill(`Vihreä testikuva ${tag}`);
    await dialog.getByRole("button", { name: "Tallenna" }).click();
    await expect(dialog).toBeHidden();
    await expect(card).toContainText(`Vihreä testikuva ${tag}`);

    // Persisted: survives a reload.
    await page.reload();
    await page.getByRole("button", { name: `Muokkaa kuvaa kirjasto-a-${tag}.jpg` }).click();
    await expect(page.getByLabel("Kuvan kuvaus (alt-teksti)")).toHaveValue(`Vihreä testikuva ${tag}`);
    await expect(page.getByRole("button", { name: /^Tärkein kohta: 40 % vasemmalta, 40 % ylhäältä/ })).toBeVisible();
  });

  test("page: drop an image on the slot, crop it, build a gallery, publish, replace file", async ({ page, request }, info) => {
    const tag = `${info.project.name}-${Date.now()}`;
    const service = "fysioterapia-ja-toimintakyky";

    // Drop a photo straight onto the main image slot.
    await page.goto(`/admin/sisalto/${service}`);
    const slot = page.getByTestId("f-image-drop");
    await dropFiles(page, slot, [{ name: `hero-${tag}.jpg`, mimeType: "image/jpeg", buffer: await jpeg("#be8c7e") }]);
    const heroBlock = slot.locator("xpath=..");
    await expect(heroBlock.getByText("Kuvaus puuttuu")).toBeVisible({ timeout: 20_000 });
    await heroBlock.getByRole("button", { name: "Rajaa ja kuvaa" }).click();
    const details = page.getByRole("dialog", { name: /^Muokkaa kuvaa/ });
    await details.getByLabel("Kuvan kuvaus (alt-teksti)").fill(`Pääkuva ${tag}`);
    await details.getByRole("button", { name: /^Tärkein kohta/ }).focus();
    await page.keyboard.press("Shift+ArrowDown");
    await details.getByRole("button", { name: "Tallenna" }).click();
    await expect(details).toBeHidden();
    await expect(heroBlock.getByText("Kuvaus puuttuu")).toHaveCount(0);

    // Gallery: two photos dropped at once, one more uploaded through the library dialog.
    const galleryZone = page.getByTestId("f-gallery-images-dropzone");
    await galleryZone.scrollIntoViewIfNeeded();
    await dropFiles(page, galleryZone, [
      { name: `galleria-1-${tag}.jpg`, mimeType: "image/jpeg", buffer: await jpeg("#1a352f") },
      { name: `galleria-2-${tag}.jpg`, mimeType: "image/jpeg", buffer: await jpeg("#f6efe8") },
    ]);
    const list = page.getByRole("list", { name: /^Kuvat: \d+ kuvaa/ });
    await expect(list).toHaveAccessibleName("Kuvat: 2 kuvaa", { timeout: 30_000 });

    await page.getByRole("button", { name: "Valitse kirjastosta" }).click();
    const picker = page.getByRole("dialog", { name: "Lisää kuvia galleriaan" });
    await picker.locator('input[type="file"]').setInputFiles({ name: `galleria-3-${tag}.png`, mimeType: "image/png", buffer: await sharp(await jpeg("#ddb3a5")).png().toBuffer() });
    await expect(picker.getByRole("button", { name: "Lisää valitut (1)" })).toBeEnabled({ timeout: 20_000 });
    await picker.getByRole("button", { name: "Lisää valitut (1)" }).click();
    await expect(picker).toBeHidden();
    await expect(list).toHaveAccessibleName("Kuvat: 3 kuvaa");
    // Long file names must not widen the page (dialogs would end up off-screen on phones).
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

    // Captions and reordering.
    await page.getByLabel("Kuvateksti, kuva 1").fill(`Ensimmäinen ${tag}`);
    await page.getByLabel("Kuvateksti, kuva 3").fill(`Kolmas ${tag}`);
    await page.getByRole("button", { name: "Siirrä kuva 3 aiemmaksi" }).click();
    await expect(page.getByLabel("Kuvateksti, kuva 2")).toHaveValue(`Kolmas ${tag}`);
    await page.getByLabel("Gallerian otsikko").fill(`Tunnelmia ${tag}`);

    await page.getByRole("button", { name: "Julkaise" }).click();
    await expect(page.getByText(PUBLISHED)).toBeVisible();

    // Public page shows the new hero (alt + focal point) and the gallery in order.
    const site = await page.context().newPage();
    await site.goto(`/${service}`);
    const hero = site.getByRole("img", { name: `Pääkuva ${tag}` });
    await expect(hero).toBeVisible();
    expect(await hero.evaluate((img) => (img as HTMLElement).style.objectPosition)).toBe("50% 60%");
    const gallery = site.getByRole("region", { name: `Tunnelmia ${tag}` });
    await expect(gallery).toBeVisible();
    await expect(gallery.locator("figcaption")).toHaveText([`Ensimmäinen ${tag}`, `Kolmas ${tag}`]);
    await expect(gallery.getByRole("listitem")).toHaveCount(3);
    const oldSrc = await hero.getAttribute("src");

    // Replace the hero file: the same image is updated everywhere.
    await heroBlock.getByRole("button", { name: "Rajaa ja kuvaa" }).click();
    await details.getByText("Vaihda kuvatiedosto").click();
    await details.locator('input[type="file"]').setInputFiles({ name: `uusi-${tag}.jpg`, mimeType: "image/jpeg", buffer: await jpeg("#2b5045") });
    await expect(details.getByText("Tiedosto vaihdettu.")).toBeVisible({ timeout: 20_000 });
    await details.getByRole("button", { name: "Tallenna" }).click();
    await expect(details).toBeHidden();
    await expect
      .poll(async () => {
        await site.reload();
        return site.getByRole("img", { name: `Pääkuva ${tag}` }).getAttribute("src");
      }, { timeout: 20_000 })
      .not.toBe(oldSrc);
    const newSrc = await site.getByRole("img", { name: `Pääkuva ${tag}` }).getAttribute("src");
    const raw = decodeURIComponent(new URL(newSrc!, "http://x").searchParams.get("url") ?? newSrc!);
    expect((await request.get(raw)).status()).toBe(200);
    await site.close();

    // Clean up: back to default content so other tests are unaffected.
    await heroBlock.getByRole("button", { name: "Palauta oletuskuva" }).click();
    for (let i = 3; i >= 1; i--) await page.getByRole("button", { name: `Poista kuva ${i} galleriasta` }).click();
    await expect(page.getByRole("list", { name: /^Kuvat:/ })).toHaveCount(0);
    await page.getByRole("button", { name: "Julkaise" }).click();
    await expect(page.getByText(PUBLISHED)).toBeVisible();
  });
});
