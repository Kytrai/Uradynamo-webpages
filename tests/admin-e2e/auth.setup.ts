import { mkdir } from "node:fs/promises";
import { dirname } from "node:path";
import { expect, test as setup } from "@playwright/test";
import { ADMIN_E2E, ADMIN_AUTH_STATE } from "./accounts.mjs";

// Authenticates ONCE per Playwright run and persists the session.
// All admin specs reuse this storageState instead of calling the real
// password-login endpoint per test, keeping the suite far below the
// production login rate limit (10 / 15 min / IP, unchanged).
setup("authenticate the shared admin session", async ({ page, context }) => {
  await context.route("https://challenges.cloudflare.com/turnstile/v0/api.js**", (route) =>
    route.fulfill({
      contentType: "text/javascript",
      body: "window.turnstile={render(el,o){setTimeout(()=>o.callback(o.action+':ok'),30);return 'mock'},remove(){}};",
    }),
  );
  const account = ADMIN_E2E.accounts.find((a) => a.id === "e2e-session")!;
  await page.goto("/admin/login");
  await page.getByLabel("Sähköposti").fill(account.email);
  const password = page.getByLabel("Salasana", { exact: true });
  await password.fill(account.password);
  await expect(password).toHaveValue(account.password);
  const button = page.getByRole("button", { name: "Kirjaudu", exact: true });
  await expect(button).toBeEnabled();
  await button.click();
  await expect(page).toHaveURL(/\/admin$/, { timeout: 30000 });
  await mkdir(dirname(ADMIN_AUTH_STATE), { recursive: true });
  await page.context().storageState({ path: ADMIN_AUTH_STATE });
});
