import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { ADMIN_E2E } from "./accounts.mjs";

// The real Turnstile widget cannot run offline; the page gets a stand-in that
// issues "<action>:ok" tokens, which the local siteverify mock accepts.
test.beforeEach(async ({ context }) => {
  await context.route("https://challenges.cloudflare.com/turnstile/v0/api.js**", (route) =>
    route.fulfill({
      contentType: "text/javascript",
      body: "window.turnstile={render(el,o){setTimeout(()=>o.callback(o.action+':ok'),30);return 'mock'},remove(){}};",
    }),
  );
});

const account = (id: string) => ADMIN_E2E.accounts.find((a) => a.id === id)!;

async function signIn(page: Page, email: string, password: string) {
  await page.goto("/admin/login");
  await page.getByLabel("Sähköposti").fill(email);
  await page.getByLabel("Salasana", { exact: true }).fill(password);
  const button = page.getByRole("button", { name: "Kirjaudu", exact: true });
  await expect(button).toBeEnabled();
  await button.click();
}

async function openMenu(page: Page, isMobile: boolean) {
  if (isMobile) await page.getByRole("button", { name: "Valikko" }).click();
}

async function seriousA11yViolations(page: Page) {
  const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
  return result.violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => `${v.id}: ${v.help}`);
}

test("admin pages require signing in", async ({ page }) => {
  for (const path of ["/admin", "/admin/kalenteri", "/admin/sisalto/etusivu", "/admin/kuvat", "/admin/tili"]) {
    await page.goto(path);
    await expect(page, path).toHaveURL(/\/admin\/login$/);
  }
});

test("wrong credentials are refused with a clear message", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "keeps the shared sign-in rate limit low");
  // The shipped default account cannot be opened with guessable passwords.
  await signIn(page, "admin@uradynamo.fi", "admin");
  await expect(page.getByRole("alert").filter({ hasText: "Sähköposti tai salasana on väärin" })).toBeVisible();
  await signIn(page, account("e2e-editor").email, "väärä salasana");
  await expect(page.getByRole("alert").filter({ hasText: "Sähköposti tai salasana on väärin" })).toBeVisible();
  await expect(page).toHaveURL(/\/admin\/login$/);
  expect(await seriousA11yViolations(page)).toEqual([]);
});

test("first sign-in with the default credentials forces a new password, then the admin opens", async ({ page, isMobile }, info) => {
  const a = account(info.project.name === "mobile" ? "e2e-mobile" : "e2e-desktop");
  await signIn(page, a.email, a.password);
  await expect(page).toHaveURL(/\/admin\/tili$/);
  await expect(page.getByRole("alert").filter({ hasText: "Vaihda oletussalasana ennen jatkamista" })).toBeVisible();

  // Nothing else opens before the change.
  await openMenu(page, isMobile);
  await expect(page.getByText("Vaihda salasana, niin muu ylläpito avautuu.").filter({ visible: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Kalenteri" })).toHaveCount(0);
  await page.goto("/admin/varaukset");
  await expect(page).toHaveURL(/\/admin\/tili$/);
  if (info.project.name === "desktop") expect(await seriousA11yViolations(page)).toEqual([]);

  const save = page.getByRole("button", { name: "Tallenna muutokset" });
  await page.getByLabel("Nykyinen salasana").fill(a.password);
  await page.getByLabel("Uusi salasana", { exact: true }).fill("lyhyt");
  await page.getByLabel("Uusi salasana uudelleen").fill("lyhyt");
  await expect(save).toBeDisabled();
  const next = `${a.password} – uusi ja pidempi`;
  await page.getByLabel("Uusi salasana", { exact: true }).fill(next);
  await page.getByLabel("Uusi salasana uudelleen").fill(`${next}x`);
  await expect(save).toBeDisabled();
  await page.getByLabel("Uusi salasana uudelleen").fill(next);
  await expect(page.getByText("✓ Vähintään 12 merkkiä")).toBeVisible();
  await expect(page.getByText("✓ Salasanat ovat samat")).toBeVisible();
  await save.click();

  await expect(page).toHaveURL(/\/admin$/);
  await expect(page.getByRole("heading", { name: "Yleiskatsaus", level: 1 })).toBeVisible();
  await openMenu(page, isMobile);
  await expect(page.getByRole("link", { name: "Kalenteri" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
});

test("an admin edits and publishes content, changes the sign-in email and signs in with it", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "one shared editor account");
  const a = account("e2e-editor");
  await signIn(page, a.email, a.password);
  await expect(page).toHaveURL(/\/admin$/);

  // Content: edit the home page title and publish.
  const title = `E2E-otsikko ${Date.now()}`;
  const site = await page.context().newPage();
  await site.goto('/');
  await expect(site.getByRole('heading', {level:1})).not.toContainText(title);
  await page.goto("/admin/sisalto/etusivu");
  await page.getByLabel("Pääotsikko").fill(title);
  await page.getByRole("button", { name: "Julkaise" }).click();
  await expect(page.getByText("Julkaistu.")).toBeVisible();
  // Render memoization must never keep published content across requests.
  await site.reload();
  await expect(site.getByRole("heading", { level: 1 })).toContainText(title);
  await site.close();

  // Account: the address alone turns on saving; saving itself is then
  // confirmed with the current password. The stored password never changes.
  await page.getByRole("link", { name: "Oma tili (sähköposti ja salasana)" }).click();
  await expect(page.getByRole("heading", { name: "Oma tili", level: 1 })).toBeVisible();
  const newEmail = "toimittaja.uusi@example.test";
  const save = page.getByRole("button", { name: "Tallenna muutokset" });
  // Nothing changed yet, so there is nothing to save.
  await expect(save).toBeDisabled();
  // (6) An invalid address is refused and never enables saving.
  await page.getByLabel("Sähköposti").fill("toimittaja.ei-sahkopostia");
  await expect(page.getByText("Tarkista sähköpostiosoite.")).toBeVisible();
  await expect(save).toBeDisabled();
  // (1) Changing only the address enables saving on its own, (2) with every
  // password field empty – the confirmation is asked for only when saving.
  await page.getByLabel("Sähköposti").fill(newEmail);
  await expect(save).toBeEnabled();
  await expect(page.getByLabel("Uusi salasana", { exact: true })).toHaveValue("");
  await expect(page.getByLabel("Uusi salasana uudelleen")).toHaveValue("");
  await expect(page.getByLabel("Nykyinen salasana")).toHaveValue("");
  const confirm = page.getByLabel("Vahvista nykyisellä salasanalla", { exact: true });
  await expect(confirm).toBeVisible();
  await expect(confirm).toHaveValue("");
  // Saving without the confirmation is refused in the browser; nothing is sent.
  await save.click();
  await expect(page.getByRole("alert").filter({ hasText: "Vahvista sähköpostin vaihto nykyisellä salasanalla." })).toBeVisible();
  await expect(page.getByLabel("Sähköposti")).toHaveValue(newEmail);
  // A wrong confirmation is refused by the server.
  await confirm.fill("väärä salasana");
  await save.click();
  await expect(page.getByRole("alert").filter({ hasText: "Nykyinen salasana on väärin." })).toBeVisible();
  // The right one saves the address; the password fields stay untouched.
  await confirm.fill(a.password);
  await save.click();
  await expect(page.getByRole("status")).toContainText(`Kirjaudu jatkossa osoitteella ${newEmail}`);
  await expect(page.getByRole("status")).not.toContainText("Salasana on vaihdettu");
  // (7) What is saved is also what the page shows after a reload.
  await page.reload();
  await expect(page.getByLabel("Sähköposti")).toHaveValue(newEmail);
  await expect(page.getByLabel("Uusi salasana", { exact: true })).toHaveValue("");
  await expect(page.getByLabel("Nykyinen salasana")).toHaveValue("");

  // Sign out; (5) the old address no longer signs in, (4) the new one does with the old password.
  await page.getByRole("button", { name: "Kirjaudu ulos" }).click();
  await expect(page).toHaveURL(/\/admin\/login$/);
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/admin\/login$/);
  await signIn(page, a.email, a.password);
  await expect(page.getByRole("alert").filter({ hasText: "Sähköposti tai salasana on väärin" })).toBeVisible();
  await expect(page).toHaveURL(/\/admin\/login$/);
  await signIn(page, newEmail, a.password);
  await expect(page).toHaveURL(/\/admin$/);
});

test("forgotten password: the email link explains when email is not set up yet", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "keeps the shared sign-in rate limit low");
  await page.goto("/admin/login");
  await page.getByRole("button", { name: "Unohditko salasanan?" }).click();
  await expect(page.getByRole("heading", { name: "Unohtunut salasana" })).toBeVisible();
  await expect(page.getByLabel("Salasana", { exact: true })).toHaveCount(0);
  await page.getByLabel("Sähköposti").fill("admin@uradynamo.fi");
  await page.getByRole("button", { name: "Lähetä kirjautumislinkki" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "ei ole vielä käytössä" })).toBeVisible();
  await page.getByRole("button", { name: "Takaisin salasanakirjautumiseen" }).click();
  await expect(page.getByLabel("Salasana", { exact: true })).toBeVisible();
});
