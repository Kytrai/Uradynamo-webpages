import { expect, test } from "@playwright/test";
import { mockEmails } from "./helpers";

test("contact form validates, sends the message by email and confirms", async ({ page }, info) => {
  const email = `yhteys-${info.project.name}@example.fi`;
  await page.goto("/yhteystiedot?aihe=koulutus");
  await page.getByRole("button", { name: "Lähetä viesti" }).click();
  await expect(page.getByText("Kirjoita nimesi.")).toBeVisible();
  await expect(page.getByLabel(/^Nimi/)).toBeFocused();

  await page.getByLabel(/^Nimi/).fill("Testi Henkilö");
  await page.getByLabel(/^Sähköposti/).fill(email);
  await page.getByLabel(/^Viesti/).fill("Haluaisimme kysyä koulutuksesta henkilöstöllemme.");
  await page.waitForTimeout(2600); // anti-spam minimum fill time
  await page.getByRole("button", { name: "Lähetä viesti" }).click();
  await expect(page.getByText("Kiitos viestistäsi!")).toBeVisible();

  const { messages } = await mockEmails();
  const sent = messages.find((m) => m.subject.startsWith("Yhteydenotto: Testi Henkilö"));
  expect(sent?.subject).toContain("Koulutus / organisaatio");
});

test("contact page still works when the database is down", async ({ page }) => {
  await page.goto("http://localhost:3101/yhteystiedot");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Kerro, miten voimme auttaa.");
  await expect(page.getByRole("button", { name: "Lähetä viesti" })).toBeVisible();
});
