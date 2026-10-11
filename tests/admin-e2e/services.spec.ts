import { expect, test } from "@playwright/test";
import { ADMIN_AUTH_STATE } from "./accounts.mjs";

// Owner workflow for a "coming" service (client feedback 2026-10): booking can
// be switched on early, but the service stays unbookable until its status is
// published as "Saatavilla". Uses the shared admin session (storageState).
test.use({ storageState: ADMIN_AUTH_STATE });

const bookableSlugs = async (request: import("@playwright/test").APIRequestContext) =>
  ((await (await request.get("/api/booking/services")).json()) as { services: { slug: string }[] }).services.map((s) => s.slug);

test("owner releases a coming service: status → Saatavilla + booking on", async ({ page, request }, info) => {
  test.skip(info.project.name !== "desktop", "changes shared site content");

  // 1. Booking switched on too early: the admin shows why it is not bookable yet.
  await page.goto("/admin/palvelut");
  const card = page.locator("section").filter({ has: page.getByRole("heading", { name: "Uraohjaus", exact: true }) });
  const checkbox = card.getByLabel("Ajanvarauksessa");
  await expect(checkbox).not.toBeChecked();
  await checkbox.check();
  await card.getByRole("button", { name: "Tallenna palvelu" }).click();
  await expect(page.getByRole("status").first()).toContainText("Tallennettu");
  await expect(card.getByRole("note")).toContainText("Ei vielä varattavissa");
  expect(await bookableSlugs(request)).not.toContain("uraohjaus");

  // 2. Publish the status change on the service page.
  await page.goto("/admin/sisalto/ura-ja-osaaminen");
  const item = page.locator("ol > li").filter({ hasText: "· Uraohjaus" });
  await expect(item.getByLabel("Tila", { exact: true })).toHaveValue("coming");
  await item.getByLabel("Tila", { exact: true }).selectOption("available");
  await page.getByRole("button", { name: "Julkaise" }).click();
  await expect(page.getByText("Julkaistu.")).toBeVisible();

  // 3. Public site and booking API now offer it.
  expect(await bookableSlugs(request)).toContain("uraohjaus");
  const site = await page.context().newPage();
  await site.goto("/ura-ja-osaaminen");
  const publicItem = site.locator("li", { has: site.getByRole("heading", { name: "Uraohjaus", exact: true }) });
  await expect(publicItem.getByText(/^Tulossa/)).toHaveCount(0);
  await expect(publicItem.getByRole("link", { name: /Varaa aika/ })).toHaveAttribute("href", "/ajanvaraus?palvelu=uraohjaus");
  await site.close();

  // 4. Hiding it closes booking again immediately.
  await page.reload();
  await page.locator("ol > li").filter({ hasText: "· Uraohjaus" }).getByLabel("Tila", { exact: true }).selectOption("hidden");
  await page.getByRole("button", { name: "Julkaise" }).click();
  await expect(page.getByText("Julkaistu.")).toBeVisible();
  expect(await bookableSlugs(request)).not.toContain("uraohjaus");
  const hidden = await page.context().newPage();
  await hidden.goto("/ura-ja-osaaminen");
  await expect(hidden.getByRole("heading", { name: "Uraohjaus", exact: true })).toHaveCount(0);
  await hidden.close();
});
