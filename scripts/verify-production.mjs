#!/usr/bin/env node
/**
 * Production acceptance test for the booking system (docs/BOOKING.md §Production verification).
 * Makes ONE real test booking, verifies idempotency, double-booking protection,
 * admin access and email delivery, then cancels the booking.
 *
 *   BASE_URL=https://uradynamo.fi ADMIN_EMAIL=… ADMIN_PASSWORD=… \
 *   TEST_EMAIL=<inbox you can read> npm run verify:production
 *
 * Exit code 0 only if every check passes. Never prints secrets.
 */
const BASE = (process.env.BASE_URL ?? "").replace(/\/+$/, "");
const { ADMIN_EMAIL, ADMIN_PASSWORD, TEST_EMAIL } = process.env;
const SERVICE = process.env.TEST_SERVICE ?? "tutustumiskeskustelu";
if (!BASE || !ADMIN_EMAIL || !ADMIN_PASSWORD || !TEST_EMAIL) {
  console.error("Set BASE_URL, ADMIN_EMAIL, ADMIN_PASSWORD and TEST_EMAIL.");
  process.exit(1);
}

let failures = 0;
const check = (ok, label, extra = "") => {
  console.log(`${ok ? "✓" : "✗"} ${label}${extra ? ` – ${extra}` : ""}`);
  if (!ok) failures++;
  return ok;
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const origin = { Origin: BASE };

// 1. Public pages
for (const path of ["/", "/ura-ja-osaaminen", "/opetus-ja-koulutus", "/fysioterapia-ja-toimintakyky", "/liike-ja-hyvinvointi", "/uradynamo", "/ajanvaraus", "/yhteystiedot", "/tietosuoja", "/sitemap.xml", "/robots.txt"]) {
  const res = await fetch(BASE + path);
  check(res.status === 200, `GET ${path}`, String(res.status));
}

// 2. Availability (canonical, server-side)
const av = await fetch(`${BASE}/api/booking/availability?service=${SERVICE}`);
const { days = [], window } = av.ok ? await av.json() : {};
check(av.ok && days.length > 0, "availability returns bookable days", `${days.length} days, window ${window?.today}–${window?.lastDate}`);
const day = days.at(-1);
const slot = day && { date: day.date, time: day.slots.at(-1) };
if (!slot) process.exit(1);

// 3. Real booking + idempotent replay + duplicate prevention
const key = crypto.randomUUID();
const payload = { idempotencyKey: key, service: SERVICE, date: slot.date, time: slot.time, name: "TUOTANTOTESTI Poista", email: TEST_EMAIL, notes: "Automaattinen tuotantotesti – peruutetaan heti.", elapsedMs: 5000 };
const post = (body) => fetch(`${BASE}/api/booking`, { method: "POST", headers: { "Content-Type": "application/json", ...origin }, body: JSON.stringify(body) });
const created = await post(payload);
const createdBody = await created.json().catch(() => ({}));
check(created.status === 201, "booking created (201)", `${slot.date} ${slot.time}`);
const id = createdBody.booking?.id;
const replay = await post(payload);
check(replay.status === 200 && (await replay.json()).booking?.id === id, "same idempotency key returns the same booking (200)");
const dup = await post({ ...payload, idempotencyKey: crypto.randomUUID(), email: "toinen@example.invalid" });
check(dup.status === 409, "second booking for the same slot is refused (409)");
const status = await fetch(`${BASE}/api/booking/status?key=${key}`).then((r) => r.json());
check(status.status === "confirmed", "status endpoint confirms the booking");
const after = await fetch(`${BASE}/api/booking/availability?service=${SERVICE}&from=${slot.date}&to=${slot.date}`).then((r) => r.json());
check(!(after.days?.[0]?.slots ?? []).includes(slot.time), "slot removed from availability");

// 4. Admin
const form = new URLSearchParams({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD });
const login = await fetch(`${BASE}/api/admin/login`, { method: "POST", headers: { ...origin, "Content-Type": "application/x-www-form-urlencoded" }, body: form, redirect: "manual" });
const cookie = (login.headers.get("set-cookie") ?? "").split(";")[0];
check(login.status === 303 && cookie.startsWith("ud_admin_session="), "admin login");
const detail = await fetch(`${BASE}/admin/varaukset/${id}`, { headers: { Cookie: cookie } });
const html = await detail.text();
check(detail.status === 200 && html.includes("TUOTANTOTESTI"), "booking visible in admin");

// 5. Email path (outbox → Resend)
let sent = false;
for (let i = 0; i < 10 && !sent; i++) {
  await sleep(3000);
  const page = await fetch(`${BASE}/admin/varaukset/${id}`, { headers: { Cookie: cookie } }).then((r) => r.text());
  sent = (page.match(/Lähetetty/g) ?? []).length >= 2;
}
check(sent, "confirmation and notification emails sent", `check the inbox of ${TEST_EMAIL}`);

// 6. Cancel the test booking and verify the slot is free again
const cancel = await fetch(`${BASE}/api/admin/bookings/${id}/cancel`, {
  method: "POST",
  headers: { ...origin, Cookie: cookie, "Content-Type": "application/json" },
  body: JSON.stringify({ reason: "Tuotantotesti", notify: true }),
});
check(cancel.status === 200, "test booking cancelled");
const freed = await fetch(`${BASE}/api/booking/availability?service=${SERVICE}&from=${slot.date}&to=${slot.date}`).then((r) => r.json());
check((freed.days?.[0]?.slots ?? []).includes(slot.time), "slot available again after cancellation");

// 7. Logout and access control
await fetch(`${BASE}/api/admin/logout`, { method: "POST", headers: { ...origin, Cookie: cookie }, redirect: "manual" });
const denied = await fetch(`${BASE}/admin`, { headers: { Cookie: cookie }, redirect: "manual" });
check([302, 303, 307].includes(denied.status), "admin not reachable after logout");
const anon = await fetch(`${BASE}/api/admin/media`);
check(anon.status === 401, "admin API refuses anonymous requests");

console.log(failures ? `\n${failures} check(s) FAILED` : "\nAll production checks passed.");
process.exit(failures ? 1 : 0);
