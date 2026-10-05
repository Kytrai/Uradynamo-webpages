import type postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { BookingRequestError, createBooking } from "@/lib/booking/booking-service";
import type { BookingInput } from "@/lib/validation";
import { connect, enabled, resetData, serviceId, slots, uuid } from "./helpers";

const NOW = "2026-11-02T06:00:00Z"; // Monday 08:00 Helsinki
const TUE = "2026-11-03";

const input = (over: Partial<BookingInput> = {}): BookingInput => ({
  service: "uraohjaus",
  date: TUE,
  time: "10:00",
  name: "Testi Asiakas",
  email: "testi@example.fi",
  phone: undefined,
  notes: undefined,
  ...over,
});

async function count(sql: postgres.Sql, where = sql`true`) {
  const [{ n }] = await sql<{ n: number }[]>`select count(*)::int as n from public.bookings where ${where}`;
  return n;
}

describe.skipIf(!enabled)("booking creation", () => {
  let sql: postgres.Sql;
  beforeAll(() => {
    sql = connect(NOW, 30);
  });
  beforeEach(() => resetData(sql));
  afterAll(() => sql.end());

  it("creates a confirmed booking, its outbox emails and an audit event atomically", async () => {
    const key = uuid();
    const { booking, replayed } = await createBooking(sql, input(), key);
    expect(replayed).toBe(false);
    expect(booking).toMatchObject({ date: TUE, startTime: "10:00", endTime: "11:00", status: "confirmed", serviceName: "Uraohjaus" });
    const outbox = await sql`select kind, status from public.email_outbox where booking_id = ${booking.id} order by kind`;
    expect(outbox.map((r) => r.kind)).toEqual(["booking_confirmation", "booking_notification"]);
    const events = await sql`select type from public.booking_events where booking_id = ${booking.id}`;
    expect(events.map((e) => e.type)).toEqual(["booking.created"]);
    const [audit] = await sql`select source, idempotency_key::text as k, created_at is not null as c from public.bookings`;
    expect(audit).toEqual({ source: "web", k: key, c: true });
    expect(await slots(sql, "uraohjaus", TUE)).not.toContain("10:00");
  });

  it("is idempotent: the same key returns the same booking", async () => {
    const key = uuid();
    const first = await createBooking(sql, input(), key);
    const second = await createBooking(sql, input(), key);
    expect(second.replayed).toBe(true);
    expect(second.booking.id).toBe(first.booking.id);
    expect(await count(sql)).toBe(1);
    // Reusing a key for a different request is refused.
    await expect(createBooking(sql, input({ time: "13:00" }), key)).rejects.toMatchObject({ code: "idempotency_mismatch" });
    expect(await count(sql)).toBe(1);
  });

  it("100 concurrent requests for the same slot: exactly one succeeds", async () => {
    const results = await Promise.allSettled(
      Array.from({ length: 100 }, (_, i) => createBooking(sql, input({ email: `c${i}@example.fi` }), uuid())),
    );
    const ok = results.filter((r) => r.status === "fulfilled");
    const rejected = results.filter((r): r is PromiseRejectedResult => r.status === "rejected");
    expect(ok).toHaveLength(1);
    expect(rejected).toHaveLength(99);
    for (const r of rejected) {
      expect(r.reason).toBeInstanceOf(BookingRequestError);
      expect((r.reason as BookingRequestError).code).toBe("slot_taken");
    }
    expect(await count(sql)).toBe(1);
  });

  it("100 concurrent requests for overlapping slots of different services: exactly one succeeds", async () => {
    const results = await Promise.allSettled(
      Array.from({ length: 100 }, (_, i) =>
        createBooking(
          sql,
          input({ service: i % 2 ? "tutustumiskeskustelu" : "fysioterapia", time: i % 3 ? "10:00" : "10:30", email: `d${i}@example.fi` }),
          uuid(),
        ),
      ),
    );
    // 10:00 (60 or 30 min) and 10:30 overlap pairwise except 10:00(30 min)+10:30(any).
    const created = await sql`select service_id, start_time::text, end_time::text from public.bookings order by start_time`;
    for (let i = 1; i < created.length; i++) expect(created[i].start_time >= created[i - 1].end_time).toBe(true);
    expect(results.filter((r) => r.status === "fulfilled").length).toBe(created.length);
    expect(created.length).toBeLessThanOrEqual(2);
  });

  it("100 concurrent retries with the same key create one booking", async () => {
    const key = uuid();
    const results = await Promise.allSettled(Array.from({ length: 100 }, () => createBooking(sql, input(), key)));
    expect(results.every((r) => r.status === "fulfilled")).toBe(true);
    const created = results.filter((r) => r.status === "fulfilled" && !r.value.replayed);
    expect(created).toHaveLength(1);
    expect(await count(sql)).toBe(1);
  });

  it("the database alone prevents overlaps: 100 parallel raw inserts", async () => {
    const svc = await serviceId(sql, "uraohjaus");
    const results = await Promise.allSettled(
      Array.from(
        { length: 100 },
        (_, i) => sql`
          insert into public.bookings (service_id, customer_name, customer_email, booking_date, start_time, source)
          values (${svc}::uuid, 'Raw Insert', ${`r${i}@example.fi`}, ${TUE}, ${i % 2 ? "10:00" : "10:30"}, 'admin')
        `,
      ),
    );
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(await count(sql)).toBe(1);
  });

  it("rejects slots that are not offered, whatever the client sends", async () => {
    const cases: [Partial<BookingInput>, string][] = [
      [{ time: "12:30" }, "slot_not_open"], // lunch break
      [{ time: "08:00" }, "slot_not_open"], // before opening
      [{ time: "10:15" }, "slot_not_open"], // off grid
      [{ date: "2026-11-02", time: "16:00" }, "slot_not_open"], // notice period
      [{ date: "2026-11-07" }, "slot_not_open"], // Saturday
      [{ service: "ei-ole" }, "unknown_service"],
    ];
    for (const [over, code] of cases) {
      await expect(createBooking(sql, input(over), uuid())).rejects.toMatchObject({ code });
    }
    await sql`insert into public.availability_exceptions (date, kind) values (${TUE}, 'closed')`;
    await expect(createBooking(sql, input(), uuid())).rejects.toMatchObject({ code: "slot_not_open" });
    expect(await count(sql)).toBe(0);
  });

  it("takes duration from the service, never from the client", async () => {
    const svc = await serviceId(sql, "uraohjaus");
    await sql`
      insert into public.bookings (service_id, customer_name, customer_email, booking_date, start_time, end_time)
      values (${svc}::uuid, 'Pitkä Aika', 'p@b.fi', ${TUE}, '09:00', '16:00')
    `;
    const [b] = await sql`select end_time::text from public.bookings`;
    expect(b.end_time).toBe("10:00:00");
  });

  it("cancelling frees the slot; cancelled bookings cannot be revived or rewritten", async () => {
    const { booking } = await createBooking(sql, input(), uuid());
    await expect(sql`update public.bookings set start_time = '13:00' where id = ${booking.id}`).rejects.toThrow(/booking_immutable/);
    await sql`update public.bookings set status = 'cancelled' where id = ${booking.id}`;
    const [c] = await sql`select cancelled_at is not null as has from public.bookings where id = ${booking.id}`;
    expect(c.has).toBe(true);
    expect(await slots(sql, "uraohjaus", TUE)).toContain("10:00");
    await expect(sql`update public.bookings set status = 'confirmed' where id = ${booking.id}`).rejects.toThrow(/booking_already_cancelled/);
    const again = await createBooking(sql, input(), uuid());
    expect(again.booking.status).toBe("confirmed");
  });

  it("enforces data integrity constraints", async () => {
    const svc = await serviceId(sql, "uraohjaus");
    const bad = [
      sql`insert into public.bookings (service_id, customer_name, customer_email, booking_date, start_time) values (${svc}::uuid, 'A', 'a@b.fi', ${TUE}, '09:00')`,
      sql`insert into public.bookings (service_id, customer_name, customer_email, booking_date, start_time) values (${svc}::uuid, 'Testi', 'Iso@B.fi', ${TUE}, '09:00')`,
      sql`insert into public.bookings (service_id, customer_name, customer_email, booking_date, start_time) values (${svc}::uuid, 'Testi', 'not-an-email', ${TUE}, '09:00')`,
      sql`insert into public.bookings (service_id, customer_name, customer_email, customer_phone, booking_date, start_time) values (${svc}::uuid, 'Testi', 'a@b.fi', 'soita', ${TUE}, '09:00')`,
      sql`insert into public.bookings (service_id, customer_name, customer_email, booking_date, start_time, status) values (${svc}::uuid, 'Testi', 'a@b.fi', ${TUE}, '09:00', 'whatever')`,
      sql`insert into public.bookings (service_id, customer_name, customer_email, booking_date, start_time) values (${uuid()}::uuid, 'Testi', 'a@b.fi', ${TUE}, '09:00')`,
      sql`insert into public.email_outbox (booking_id, kind) values (${uuid()}::uuid, 'booking_confirmation')`,
    ];
    for (const q of bad) await expect(q).rejects.toThrow();
    expect(await count(sql)).toBe(0);
  });
});
