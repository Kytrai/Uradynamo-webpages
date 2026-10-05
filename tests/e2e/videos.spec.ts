import { readFileSync } from "node:fs";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { db, loginAsAdmin } from "./helpers";

const PUBLISHED = "Julkaistu! Muutokset näkyvät nyt sivustolla.";
// MP4 (H.264) is what most phones and cameras produce. Playwright's Chromium
// build has no H.264 decoder, so playback is verified with a WebM (VP9) file.
const video = () => readFileSync("tests/fixtures/esittely.mp4");
const webm = () => readFileSync("tests/fixtures/luento.webm");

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

test.describe("admin videos", () => {
  test.beforeEach(async ({ page }) => {
    await loginAsAdmin(page);
  });

  test("library: drop videos; fake and wrong files are rejected; unused video can be deleted", async ({ page }, info) => {
    const tag = `${info.project.name}-${Date.now()}`;
    await page.goto("/admin/videot");
    await dropFiles(page, page.getByTestId("video-library-dropzone"), [
      { name: `kirjasto-${tag}.mp4`, mimeType: "video/mp4", buffer: video() },
      { name: `vaara-${tag}.mp4`, mimeType: "video/mp4", buffer: Buffer.from("tämä ei ole video, vaikka nimi on .mp4".repeat(10)) },
      { name: "muistio.txt", mimeType: "text/plain", buffer: Buffer.from("teksti") },
    ]);
    await expect(page.getByRole("alert").filter({ hasText: "muistio.txt" })).toBeVisible();
    await expect(page.getByText("Valmis ✓")).toHaveCount(1, { timeout: 30_000 });
    await expect(page.getByText("Tiedosto ei ole kelvollinen video.")).toBeVisible({ timeout: 30_000 });

    // The fake file was removed from storage and the database.
    const sql = db();
    const rows = await sql`select status from public.videos where original_name = ${`vaara-${tag}.mp4`}`;
    await sql.end();
    expect(rows).toHaveLength(0);

    await page.reload();
    const card = page.getByRole("listitem").filter({ hasText: `kirjasto-${tag}.mp4` });
    await expect(card).toContainText("Ei käytössä");
    await expect(card.getByLabel(/^Esikatselu/)).toHaveJSProperty("tagName", "VIDEO");
    page.once("dialog", (d) => d.accept());
    await card.getByRole("button", { name: `Poista video kirjasto-${tag}.mp4` }).click();
    await expect(page.getByText("Video poistettu.")).toBeVisible();
    await expect(page.getByRole("listitem").filter({ hasText: `kirjasto-${tag}.mp4` })).toHaveCount(0);
  });

  test("page: upload a video and add a YouTube link, publish; YouTube loads only on play", async ({ page }, info) => {
    const tag = `${info.project.name}-${Date.now()}`;
    const service = "opetus-ja-koulutus";
    const sql = db();
    await sql`delete from public.pages where key = ${service}`;
    await sql.end();
    await page.goto(`/admin/sisalto/${service}`);

    // Drop a video file into the page's video section.
    const zone = page.getByTestId("f-videos-items-dropzone");
    await zone.scrollIntoViewIfNeeded();
    await dropFiles(page, zone, [{ name: `luento-${tag}.webm`, mimeType: "video/webm", buffer: webm() }]);
    const list = page.getByRole("list", { name: /^Videot: / });
    await expect(list).toHaveAccessibleName("Videot: 1 video", { timeout: 30_000 });
    const title1 = page.getByLabel("Videon nimi (näkyy sivulla)").first();
    await expect(title1).toHaveValue(`luento ${tag.replace(/-/g, " ")}`);
    await title1.fill(`Luentovideo ${tag}`);

    // An unknown link is refused; a YouTube link is added.
    const link = page.getByLabel("Tai lisää YouTube- tai Vimeo-linkki");
    await link.fill("https://example.com/video");
    await page.getByRole("button", { name: "Lisää linkki" }).click();
    await expect(page.getByText(/Linkkiä ei tunnistettu/)).toBeVisible();
    await link.fill("https://youtu.be/dQw4w9WgXcQ");
    await link.press("Enter");
    await expect(list).toHaveAccessibleName("Videot: 2 videota");
    await page.getByLabel("Videon nimi (näkyy sivulla)").nth(1).fill(`Tervetuloa ${tag}`);

    // Cover image for the YouTube video from the default photos.
    await page.getByRole("button", { name: "Valitse kansikuva, video 2" }).click();
    const picker = page.getByRole("dialog", { name: "Valitse videon kansikuva" });
    await picker.getByRole("tab", { name: "Oletuskuvat" }).click();
    await picker.locator("ul button").first().click();
    await expect(picker).toBeHidden();
    await expect(page.getByRole("button", { name: "Poista kansikuva, video 2" })).toBeVisible();

    // Reorder: YouTube first.
    await page.getByRole("button", { name: "Siirrä video 2 aiemmaksi" }).click();
    await expect(page.getByLabel("Videon nimi (näkyy sivulla)").first()).toHaveValue(`Tervetuloa ${tag}`);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

    await page.getByRole("button", { name: "Julkaise" }).click();
    await expect(page.getByText(PUBLISHED)).toBeVisible();

    // Public page.
    const site = await page.context().newPage();
    const providerRequests: string[] = [];
    site.on("request", (r) => {
      if (/youtube|ytimg|vimeo/.test(new URL(r.url()).hostname)) providerRequests.push(r.url());
    });
    await site.route(/youtube-nocookie\.com/, (route) => route.fulfill({ status: 200, contentType: "text/html", body: "<p>player</p>" }));
    await site.goto(`/${service}`);
    const section = site.getByRole("region", { name: "Videot" });
    await expect(section.locator("figcaption")).toHaveText([`Tervetuloa ${tag}`, `Luentovideo ${tag}`]);
    const own = section.locator("video");
    await expect(own).toHaveAttribute("aria-label", `Luentovideo ${tag}`);
    expect(await own.locator("source").getAttribute("src")).toContain("/storage/v1/object/public/media/");
    await expect.poll(() => own.evaluate((v: HTMLVideoElement) => v.readyState), { timeout: 15_000 }).toBeGreaterThan(0);

    const play = section.getByRole("button", { name: `Toista video: Tervetuloa ${tag} (YouTube)` });
    await expect(play).toBeVisible();
    await expect(section.locator("iframe")).toHaveCount(0);
    expect(providerRequests).toEqual([]);
    await play.click();
    const iframe = section.locator("iframe");
    await expect(iframe).toHaveAttribute("src", /^https:\/\/www\.youtube-nocookie\.com\/embed\/dQw4w9WgXcQ\?/);
    await expect(iframe).toHaveAttribute("title", `Tervetuloa ${tag}`);
    await site.close();

    // The video library shows where the video is used; it cannot be deleted.
    await page.goto("/admin/videot");
    const card = page.getByRole("listitem").filter({ hasText: `luento-${tag}.webm` });
    await expect(card).toContainText("Käytössä: Opetus");
    await expect(card.getByRole("button", { name: /ei voi poistaa/ })).toBeDisabled();

    // Clean up: remove the videos from the page so other tests see defaults.
    await page.goto(`/admin/sisalto/${service}`);
    await page.getByRole("button", { name: "Poista video 2 sivulta" }).click();
    await page.getByRole("button", { name: "Poista video 1 sivulta" }).click();
    await expect(page.getByRole("list", { name: /^Videot: / })).toHaveCount(0);
    await page.getByRole("button", { name: "Julkaise" }).click();
    await expect(page.getByText(PUBLISHED)).toBeVisible();
  });

  test("video API requires an admin and refuses unknown uploads", async ({ page }) => {
    const anon = await page.context().browser()!.newContext({ baseURL: "http://localhost:3100" });
    expect((await anon.request.get("/api/admin/videos")).status()).toBe(401);
    const forged = await anon.request.post("/api/admin/videos", {
      data: { name: "x.mp4", size: 10, type: "video/mp4" },
      headers: { Origin: "http://localhost:3100" },
    });
    expect(forged.status()).toBe(401);
    await anon.close();

    const res = await page.request.post("/api/admin/videos", {
      data: { name: "iso.mp4", size: 60 * 1024 * 1024, type: "video/mp4" },
      headers: { Origin: "http://localhost:3100" },
    });
    expect(res.status()).toBe(422);
    expect((await res.json()).error).toBe("too_large");
    const exe = await page.request.post("/api/admin/videos", {
      data: { name: "x.exe", size: 10, type: "application/octet-stream" },
      headers: { Origin: "http://localhost:3100" },
    });
    expect((await exe.json()).error).toBe("unsupported_type");
    const unknown = await page.request.post(`/api/admin/videos/${crypto.randomUUID()}/complete`, {
      data: {},
      headers: { Origin: "http://localhost:3100" },
    });
    expect(unknown.status()).toBe(404);
  });
});
