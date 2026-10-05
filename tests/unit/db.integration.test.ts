/**
 * Integration tests against a real Postgres. Run with:
 *   TEST_DATABASE_URL=postgres://postgres@localhost:54329/uradynamo_test npm test
 * The database is recreated from supabase/migrations + seed.sql. Skipped when
 * TEST_DATABASE_URL is not set.
 */
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createBooking, getAvailability } from "@/lib/booking/booking-service";
import { getActiveServiceBySlug } from "@/lib/booking/repository";

const url = process.env.TEST_DATABASE_URL;
const root = path.resolve(import.meta.dirname, "../../supabase");
// Fixed "now": Monday 2030-01-07 06:00 Helsinki → earliest slot is 18:00 the same day.
const now = new Date("2030-01-07T04:00:00Z");

describe.skipIf(!url)("database (integration)", () => {
  let sql: postgres.Sql;

  beforeAll(async () => {
    sql = postgres(url!, { max: 10, onnotice: () => {} });
    await sql.unsafe(`
      drop schema if exists public cascade; create schema public;
      do $$ begin
        if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
        if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
      end $$;
      grant usage on schema public to anon, authenticated;
    `);
    for (const f of (await readdir(path.join(root, "migrations"))).sort()) {
      await sql.unsafe(await readFile(path.join(root, "migrations", f), "utf8"));
    }
    await sql.unsafe(await readFile(path.join(root, "seed.sql"), "utf8"));
  });

  afterAll(async () => {
    await sql?.end();
  });

  const input = {
    service: "uraohjaus",
    date: "2030-01-08",
    time: "10:00",
    name: "Testi Asiakas",
    email: "testi@example.fi",
    phone: undefined,
    notes: undefined,
  };

  it("lists available slots from seeded opening hours", async () => {
    const service = (await getActiveServiceBySlug(sql, "uraohjaus"))!;
    const days = await getAvailability(sql, service, now);
    expect(days[0].date).toBe("2030-01-08"); // Monday is past the 12h notice window.
    expect(days[0].slots[0]).toBe("09:00");
    expect(days[0].slots.at(-1)).toBe("16:00");
  });

  it("allows exactly one booking when many people book the same slot concurrently", async () => {
    const results = await Promise.allSettled(Array.from({ length: 8 }, () => createBooking(sql, input, now)));
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const [{ count }] = await sql`select count(*)::int as count from bookings where booking_date = '2030-01-08'`;
    expect(count).toBe(1);
  });

  it("rejects overlapping bookings of another service at the database level", async () => {
    await expect(
      createBooking(sql, { ...input, service: "tutustumiskeskustelu", time: "10:30" }, now),
    ).rejects.toThrow(/ei ole enää vapaana|ehdittiin/);
    await expect(
      sql`insert into bookings (service_id, customer_name, customer_email, booking_date, start_time, end_time)
          select id, 'X Y', 'x@y.fi', '2030-01-08', '10:30', '11:00' from services where slug = 'fysioterapia'`,
    ).rejects.toMatchObject({ code: "23P01" });
  });

  it("frees the slot when a booking is cancelled", async () => {
    await sql`update bookings set status = 'cancelled' where booking_date = '2030-01-08'`;
    await expect(createBooking(sql, input, now)).resolves.toBeTruthy();
  });

  it("hides bookings from the public API roles (RLS)", async () => {
    await expect(sql.begin(async (tx) => {
      await tx`set local role anon`;
      return tx`select * from bookings`;
    })).rejects.toThrow(/permission denied/);
    const visible = await sql.begin(async (tx) => {
      await tx`set local role anon`;
      return tx`select slug from services`;
    });
    expect(visible.length).toBeGreaterThan(0);
  });

  it("rate limits via rate_limit_hit", async () => {
    const hits = [];
    for (let i = 0; i < 3; i++) hits.push((await sql`select rate_limit_hit('t', 60, 2) as ok`)[0].ok);
    expect(hits).toEqual([true, true, false]);
  });
});
