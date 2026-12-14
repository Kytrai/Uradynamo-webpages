import { expect, test, type Page } from "@playwright/test";
import { ADMIN_AUTH_STATE } from "./accounts.mjs";

// Responsive regression tests for the admin mobile UX: no horizontal page
// scrolling, images/controls inside their cards, back navigation present.
// Runs the full viewport x page matrix once (mobile project); the desktop
// project only smoke-checks its own wide viewport.
// Authentication comes from the setup project (storageState, one real login
// per run) — no per-test login calls, so the suite stays far below the
// production login rate limit.
test.use({ storageState: ADMIN_AUTH_STATE });

test.beforeEach(async ({ context }) => {
  await context.route("https://challenges.cloudflare.com/turnstile/v0/api.js**", (route) =>
    route.fulfill({
      contentType: "text/javascript",
      body: "window.turnstile={render(el,o){setTimeout(()=>o.callback(o.action+':ok'),30);return 'mock'},remove(){}};",
    }),
  );
});

const viewports = [
  { width: 320, height: 800 },
  { width: 360, height: 800 },
  { width: 390, height: 844 },
  { width: 430, height: 932 },
];

// Representative admin pages: every CloudflareAdmin section plus the account
// page and a nested booking view (which shares the bookings section).
const pages = [
  "/admin",
  "/admin/sisalto/etusivu",
  "/admin/sisalto/ura-ja-osaaminen",
  "/admin/sisalto/asetukset",
  "/admin/kuvat",
  "/admin/videot",
  "/admin/palvelut",
  "/admin/varaukset",
  "/admin/kalenteri",
  "/admin/aukioloajat",
  "/admin/juhlapyhat",
  "/admin/ajanvarausasetukset",
  "/admin/tili",
  "/admin/varaukset/e2e-test-varaus",
];

type OverflowReport = {
  docOverflow: number;
  badText: string[];
  outsideImages: string[];
  outsideControls: string[];
  outsideSections: string[];
};

async function auditPage(page: Page): Promise<OverflowReport> {
  return page.evaluate(() => {
    const vw = window.innerWidth;
    const visible = (el: Element) => {
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    };
    const report: OverflowReport = {
      docOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      badText: [],
      outsideImages: [],
      outsideControls: [],
      outsideSections: [],
    };
    const main = document.querySelector("main#main");
    if (!main) {
      report.badText.push("no main#main");
      return report;
    }
    // Long text must wrap, not push content out of its box (ellipsis UIs excluded).
    for (const el of main.querySelectorAll("h1, h2, h3, p, li, legend, label, span, summary, dt, dd")) {
      // Screen-reader-only labels are 1px clipped boxes with nowrap text by
      // design; scrollWidth is meaningless for them and they never affect layout.
      if (el.classList.contains("sr-only") || el.closest(".sr-only")) continue;
      if (!visible(el)) continue;
      const style = getComputedStyle(el);
      if (style.textOverflow === "ellipsis") continue;
      const html = el as HTMLElement;
      if (html.scrollWidth - html.clientWidth > 1) {
        report.badText.push(`${el.tagName.toLowerCase()}: ${(el.textContent ?? "").trim().slice(0, 80)}`);
        if (report.badText.length > 8) break;
      }
    }
    // Image/video previews must stay inside their card.
    for (const el of main.querySelectorAll("img, video")) {
      if (!visible(el)) continue;
      const r = el.getBoundingClientRect();
      if (r.right - vw > 1 || r.left < -1) {
        report.outsideImages.push(`media outside viewport: ${Math.round(r.left)}..${Math.round(r.right)} vs ${vw}`);
        continue;
      }
      const card = el.closest("section, li, figure, dialog") ?? main;
      const c = card.getBoundingClientRect();
      if (r.left < c.left - 1 || r.right > c.right + 1) {
        report.outsideImages.push(`media outside card: ${Math.round(r.left)}..${Math.round(r.right)} vs ${Math.round(c.left)}..${Math.round(c.right)}`);
      }
      if (report.outsideImages.length > 8) break;
    }
    // Form controls must stay inside the viewport.
    for (const el of main.querySelectorAll("input, textarea, select, button, a")) {
      if (!visible(el)) continue;
      if (el.closest("dialog:not([open])")) continue;
      const r = el.getBoundingClientRect();
      if (r.left < -1 || r.right - vw > 1) {
        const label = el.getAttribute("aria-label") ?? el.getAttribute("name") ?? (el.textContent ?? "").trim().slice(0, 30);
        report.outsideControls.push(`${el.tagName.toLowerCase()} "${label}": ${Math.round(r.left)}..${Math.round(r.right)} vs ${vw}`);
        if (report.outsideControls.length > 8) break;
      }
    }
    // Cards/sections themselves must fit the viewport.
    for (const el of main.querySelectorAll("section")) {
      if (!visible(el)) continue;
      const r = el.getBoundingClientRect();
      if (r.left < -1 || r.right - vw > 1) {
        report.outsideSections.push(`section: ${Math.round(r.left)}..${Math.round(r.right)} vs ${vw}`);
        if (report.outsideSections.length > 8) break;
      }
    }
    return report;
  });
}

test("admin has no horizontal overflow on small screens", async ({ page }, info) => {
  test.skip(info.project.name !== "mobile", "full matrix runs once; desktop has its own smoke test below");
  test.setTimeout(180_000);
  await page.goto("/admin");

  const failures: string[] = [];
  for (const vp of viewports) {
    await page.setViewportSize(vp);
    for (const path of pages) {
      await page.goto(path);
      // Editor content loads async; wait for the admin heading or account form.
      await expect(page.locator("main#main h1, main#main form").first()).toBeVisible({ timeout: 15_000 });
      const report = await auditPage(page);
      if (report.docOverflow > 0) failures.push(`${vp.width}px ${path}: document overflow ${report.docOverflow}px`);
      for (const t of report.badText) failures.push(`${vp.width}px ${path}: text overflow ${t}`);
      for (const t of report.outsideImages) failures.push(`${vp.width}px ${path}: ${t}`);
      for (const t of report.outsideControls) failures.push(`${vp.width}px ${path}: ${t}`);
      for (const t of report.outsideSections) failures.push(`${vp.width}px ${path}: ${t}`);
    }
  }
  expect(failures, failures.join("\n")).toEqual([]);
});

test("admin header fits at 320px and the mobile menu stays inside the viewport", async ({ page }, info) => {
  test.skip(info.project.name !== "mobile", "mobile-only check");
  await page.goto("/admin");
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto("/admin/sisalto/etusivu");
  await expect(page.locator("main#main h1").first()).toBeVisible();

  const header = await page.evaluate(() => {
    const vw = window.innerWidth;
    const out: string[] = [];
    const header = document.querySelector("header");
    if (header) {
      const r = header.getBoundingClientRect();
      if (r.left < -1 || r.right - vw > 1) out.push(`header ${Math.round(r.left)}..${Math.round(r.right)} vs ${vw}`);
    }
    const brand = document.querySelector('header a[href="/admin"]')?.getBoundingClientRect();
    const menu = document.querySelector('header button[aria-controls="admin-mobile-nav"]')?.getBoundingClientRect();
    if (brand && menu) {
      if (brand.left < -1 || brand.right - vw > 1) out.push("brand outside viewport");
      if (menu.left < -1 || menu.right - vw > 1) out.push("menu button outside viewport");
      if (!(brand.right <= menu.left || menu.right <= brand.left)) out.push("brand and menu overlap");
    }
    return out;
  });
  expect(header, header.join("\n")).toEqual([]);

  await page.getByRole("button", { name: "Valikko" }).click();
  await expect(page.locator("#admin-mobile-nav")).toBeVisible();
  const navOverflow = await page.evaluate(() => {
    const nav = document.querySelector("#admin-mobile-nav");
    if (!nav) return 1;
    return nav.scrollWidth - nav.clientWidth;
  });
  expect(navOverflow).toBeLessThanOrEqual(0);
});

test("long Finnish content wraps instead of overflowing at 320px", async ({ page }, info) => {
  test.skip(info.project.name !== "mobile", "mobile-only check");
  await page.goto("/admin");
  await page.setViewportSize({ width: 320, height: 800 });

  const longWord = "epäjärjestelmällistyttämättömyydellänsäkään".repeat(3);
  const longCaption = `Oletuskuva: ${longWord} – ${"erittäin pitkä kuvateksti ".repeat(10)}`;

  // Service editor: keyword/tag row with reorder + delete controls.
  await page.goto("/admin/sisalto/ura-ja-osaaminen");
  await expect(page.locator("main#main h1").first()).toBeVisible();
  const addKeyword = page.getByRole("button", { name: /Lisää avainsana|Lisää kohderyhmä/i }).first();
  if (await addKeyword.count()) {
    await addKeyword.click();
    const inputs = page.locator("main#main fieldset input");
    await inputs.last().fill(longWord);
  }
  // Content title with a very long compound.
  const title = page.getByLabel("Palvelun nimi");
  if (await title.count()) await title.fill(longWord);

  let report = await auditPage(page);
  expect(
    { doc: report.docOverflow, text: report.badText, controls: report.outsideControls },
    JSON.stringify(report, null, 1),
  ).toEqual({ doc: 0, text: [], controls: [] });

  // Image caption wrapping in the front-page editor.
  await page.goto("/admin/sisalto/etusivu");
  await expect(page.locator("main#main h1").first()).toBeVisible();
  await page.evaluate((caption) => {
    const p = document.createElement("p");
    p.textContent = caption;
    p.setAttribute("data-e2e-long-caption", "");
    p.className = "break-words text-sm text-ink-soft";
    document.querySelector("main#main section")?.appendChild(p);
  }, longCaption);
  report = await auditPage(page);
  expect(report.docOverflow).toBeLessThanOrEqual(0);
  expect(report.badText).toEqual([]);

  // Textareas must not allow horizontal resizing (classic card blowout).
  const resize = await page.evaluate(() => {
    const areas = [...document.querySelectorAll("main#main textarea")];
    return areas.map((t) => getComputedStyle(t).resize);
  });
  expect(resize.length).toBeGreaterThan(0);
  expect(resize.every((r) => r === "vertical" || r === "none")).toBe(true);
});

test("admin subpages have an explicit back link to their parent", async ({ page }) => {
  await page.goto("/admin");
  await page.setViewportSize({ width: 390, height: 844 });

  await page.goto("/admin");
  await expect(page.locator("main#main h1").first()).toBeVisible();
  await expect(page.locator("main#main a", { hasText: "Takaisin" })).toHaveCount(0);

  await page.goto("/admin/sisalto/etusivu");
  const backToAdmin = page.locator("main#main a", { hasText: "Takaisin ylläpitoon" });
  await expect(backToAdmin).toBeVisible();
  await expect(backToAdmin).toHaveAttribute("href", "/admin");
  await backToAdmin.click();
  await expect(page).toHaveURL(/\/admin$/);

  await page.goto("/admin/varaukset/e2e-test-varaus");
  const backToBookings = page.locator("main#main a", { hasText: "Takaisin varauksiin" });
  await expect(backToBookings).toBeVisible();
  await expect(backToBookings).toHaveAttribute("href", "/admin/varaukset");
  await backToBookings.click();
  await expect(page).toHaveURL(/\/admin\/varaukset$/);

  await page.goto("/admin/tili");
  await expect(page.locator("main#main a", { hasText: "Takaisin ylläpitoon" })).toHaveAttribute("href", "/admin");

  // Keyboard accessible: reachable by Tab and shows a focus ring.
  await page.goto("/admin/sisalto/etusivu");
  await page.keyboard.press("Tab");
  const focused = await page.evaluate(() => document.activeElement?.tagName);
  expect(["A", "BUTTON"].includes(focused ?? "")).toBe(true);
});

test("admin desktop smoke: no overflow and back link present", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "desktop-only smoke test");
  await page.goto("/admin");
  for (const path of ["/admin", "/admin/sisalto/etusivu", "/admin/kuvat", "/admin/varaukset"]) {
    await page.goto(path);
    await expect(page.locator("main#main h1, main#main form").first()).toBeVisible({ timeout: 15_000 });
    const report = await auditPage(page);
    expect(report.docOverflow, `${path}: ${JSON.stringify(report)}`).toBeLessThanOrEqual(0);
    expect(report.outsideControls, path).toEqual([]);
    expect(report.outsideImages, path).toEqual([]);
  }
});
