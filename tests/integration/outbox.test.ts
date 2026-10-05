import type { Server } from "node:http";
import type postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { connect, enabled, resetData, uuid } from "./helpers";

const PORT = 54998;
const NOW = "2026-11-02T06:00:00Z";

// Configure the real Resend transport against the mock before modules load.
process.env.EMAIL_TRANSPORT = "resend";
process.env.RESEND_API_KEY = "re_test_key";
process.env.RESEND_API_URL = `http://127.0.0.1:${PORT}`;
process.env.EMAIL_NOTIFY_TO = "uradynamo@example.test";

const mock = (path: string, body?: unknown) =>
  fetch(`http://127.0.0.1:${PORT}${path}`, body === undefined ? {} : { method: "POST", body: JSON.stringify(body) }).then((r) => r.json());

describe.skipIf(!enabled)("email outbox", () => {
  let sql: postgres.Sql;
  let server: Server;
  let createBooking: typeof import("@/lib/booking/booking-service").createBooking;
  let processOutbox: typeof import("@/lib/booking/outbox").processOutbox;

  beforeAll(async () => {
    const { startResendMock } = await import("../mocks/resend-mock.mjs");
    server = await startResendMock(PORT);
    ({ createBooking } = await import("@/lib/booking/booking-service"));
    ({ processOutbox } = await import("@/lib/booking/outbox"));
    sql = connect(NOW, 5);
  });
  beforeEach(async () => {
    await resetData(sql);
    await mock("/__mock/reset", {});
  });
  afterAll(async () => {
    await sql.end();
    server.close();
  });

  const book = () =>
    createBooking(
      sql,
      { service: "uraohjaus", date: "2026-11-03", time: "10:00", name: "Testi Asiakas", email: "asiakas@example.fi", phone: undefined, notes: undefined },
      uuid(),
    );

  it("sends the confirmation (with calendar file) and the internal notification", async () => {
    const { booking } = await book();
    expect(await processOutbox(sql, { bookingId: booking.id })).toEqual({ sent: 2, retry: 0, failed: 0 });
    const { messages } = await mock("/__mock/emails");
    expect(messages).toHaveLength(2);
    const confirmation = messages.find((m: { to: string[] }) => m.to[0] === "asiakas@example.fi");
    expect(confirmation.subject).toContain("Varausvahvistus: Uraohjaus");
    expect(confirmation.hasAttachment).toBe(true);
    const internal = messages.find((m: { to: string[] }) => m.to[0] === "uradynamo@example.test");
    expect(internal.replyTo).toBe("asiakas@example.fi");
    const rows = await sql`select status, sent_at is not null as sent from public.email_outbox`;
    expect(rows.every((r) => r.status === "sent" && r.sent)).toBe(true);
  });

  it("keeps the booking when the email service is down, retries later and never sends twice", async () => {
    await mock("/__mock/mode", { fail: true, status: 503 });
    const { booking } = await book();
    expect(await processOutbox(sql, { bookingId: booking.id })).toEqual({ sent: 0, retry: 2, failed: 0 });

    const [b] = await sql`select status from public.bookings where id = ${booking.id}`;
    expect(b.status).toBe("confirmed");
    const pending = await sql`select status, attempts, last_error, next_attempt_at > now() as later from public.email_outbox`;
    expect(pending.every((r) => r.status === "pending" && r.attempts === 1 && r.last_error === "resend_http_503" && r.later)).toBe(true);

    // Not due yet → nothing is attempted.
    expect(await processOutbox(sql)).toEqual({ sent: 0, retry: 0, failed: 0 });

    // Service recovers; the retry becomes due.
    await mock("/__mock/mode", { fail: false });
    await sql`update public.email_outbox set next_attempt_at = now()`;
    expect(await processOutbox(sql)).toEqual({ sent: 2, retry: 0, failed: 0 });

    // A duplicate delivery attempt (e.g. after an unclear timeout) is deduplicated by Resend.
    await sql`update public.email_outbox set status = 'pending', sent_at = null, next_attempt_at = now()`;
    await processOutbox(sql);
    const { messages } = await mock("/__mock/emails");
    expect(messages).toHaveLength(2);

    const events = await sql`select type from public.booking_events where booking_id = ${booking.id} order by id`;
    expect(events.map((e) => e.type)).toEqual(
      expect.arrayContaining(["booking.created", "email.retry_scheduled", "email.sent"]),
    );
  });

  it("marks emails failed after the maximum attempts, visible for the admin", async () => {
    await mock("/__mock/mode", { fail: true, status: 500 });
    const { booking } = await book();
    await sql`update public.email_outbox set max_attempts = 2`;
    await processOutbox(sql, { bookingId: booking.id });
    await sql`update public.email_outbox set next_attempt_at = now()`;
    expect(await processOutbox(sql)).toEqual({ sent: 0, retry: 0, failed: 2 });
    const rows = await sql`select status from public.email_outbox`;
    expect(rows.every((r) => r.status === "failed")).toBe(true);
    const [b] = await sql`select status from public.bookings`;
    expect(b.status).toBe("confirmed");
  });

  it("concurrent workers never deliver the same email twice", async () => {
    const { booking } = await book();
    await Promise.all(Array.from({ length: 10 }, () => processOutbox(sql, { bookingId: booking.id })));
    const { messages, requests } = await mock("/__mock/emails");
    expect(messages).toHaveLength(2);
    expect(requests).toBe(2);
  });
});
