import { expect, type APIRequestContext, type Page } from "@playwright/test";
import postgres from "postgres";
import { E2E_ADMIN } from "./global-setup";

export function db() {
  process.loadEnvFile(".env.local");
  return postgres(process.env.DATABASE_URL!, { max: 2, onnotice: () => {} });
}

export const mockEmails = async (): Promise<{ messages: { to: string[]; subject: string }[] }> =>
  (await fetch("http://127.0.0.1:54999/__mock/emails")).json();
export const mockMode = (mode: { fail: boolean; status?: number }) =>
  fetch("http://127.0.0.1:54999/__mock/mode", { method: "POST", body: JSON.stringify(mode) });

export async function loginAsAdmin(page: Page) {
  await page.goto("/admin/login");
  await page.getByLabel("Sähköposti").fill(E2E_ADMIN.email);
  await page.getByLabel("Salasana").fill(E2E_ADMIN.password);
  await page.getByRole("button", { name: "Kirjaudu" }).click();
  await expect(page).toHaveURL(/\/admin$/);
}

export type Day = { date: string; slots: string[] };

export async function availability(request: APIRequestContext, service: string): Promise<Day[]> {
  const res = await request.get(`/api/booking/availability?service=${service}`);
  expect(res.ok()).toBe(true);
  return (await res.json()).days;
}

/** A free slot, taking the n-th from the end to avoid collisions between tests. */
export async function freeSlot(request: APIRequestContext, service: string, n = 0) {
  const days = await availability(request, service);
  const all = days.flatMap((d) => d.slots.map((t) => ({ date: d.date, time: t })));
  return all[all.length - 1 - n];
}

export const booking = (slot: { date: string; time: string }, over: Record<string, unknown> = {}) => ({
  idempotencyKey: crypto.randomUUID(),
  service: "uraohjaus",
  date: slot.date,
  time: slot.time,
  name: "E2E Asiakas",
  email: "e2e@example.fi",
  elapsedMs: 5000,
  ...over,
});

/** Walks the booking UI up to the review step for a given service. */
export async function bookingUiToReview(page: Page, serviceName: RegExp, slot: { date: string; time: string }, email: string) {
  await page.goto("/ajanvaraus");
  await page.getByRole("button", { name: serviceName }).click();
  // Navigate months until the day is visible.
  const dayLabel = new RegExp(`${Number(slot.date.slice(8))}\\.${Number(slot.date.slice(5, 7))}\\.${slot.date.slice(0, 4)}, \\d+ vapaata`);
  for (let i = 0; i < 4 && !(await page.getByRole("button", { name: dayLabel }).isVisible()); i++) {
    await page.getByRole("button", { name: "Seuraava kuukausi" }).click();
  }
  await page.getByRole("button", { name: dayLabel }).click();
  const [h, m] = slot.time.split(":");
  await page.getByRole("button", { name: `${Number(h)}.${m}`, exact: true }).click();
  await page.getByLabel(/^Nimi/).fill("E2E Asiakas");
  await page.getByLabel(/^Sähköposti/).fill(email);
  await page.getByRole("button", { name: "Jatka tarkistukseen" }).click();
  await expect(page.getByRole("heading", { name: "Tarkista varaus" })).toBeVisible();
  await page.waitForTimeout(2600); // anti-spam minimum fill time
}
