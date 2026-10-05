import type postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { connect, enabled, problem, resetData, serviceId, slots } from "./helpers";

// Pinned clock: Monday 2 Nov 2026 08:00 in Helsinki (UTC+2).
const NOW = "2026-11-02T06:00:00Z";
const TUE = "2026-11-03";
const FRI = "2026-11-06";
const SAT = "2026-11-07";

describe.skipIf(!enabled)("availability (canonical SQL)", () => {
  let sql: postgres.Sql;

  beforeAll(() => {
    sql = connect(NOW);
  });
  beforeEach(() => resetData(sql));
  afterAll(() => sql.end());

  it("follows business hours, breaks and service duration", async () => {
    expect(await slots(sql, "uraohjaus", TUE)).toEqual([
      "09:00", "09:30", "10:00", "10:30", "11:00",
      "13:00", "13:30", "14:00", "14:30", "15:00", "15:30", "16:00",
    ]);
    // A 30-minute service fits until the end of each window.
    const short = await slots(sql, "tutustumiskeskustelu", TUE);
    expect(short).toContain("11:30");
    expect(short).toContain("16:30");
    expect(short).not.toContain("12:00");
    expect(await slots(sql, "uraohjaus", FRI)).toEqual(["09:00", "09:30", "10:00", "10:30", "11:00", "11:30", "12:00", "12:30", "13:00"]);
    expect(await slots(sql, "uraohjaus", SAT)).toEqual([]);
  });

  it("respects the notice period and booking window", async () => {
    // Earliest bookable start is 12 h after Monday 08:00 → nothing on Monday.
    expect(await slots(sql, "uraohjaus", "2026-11-02")).toEqual([]);
    expect(await problem(sql, "uraohjaus", "2026-11-02", "16:00")).toBe("too_soon");
    await sql`update public.booking_settings set min_notice_minutes = 60`;
    expect(await slots(sql, "uraohjaus", "2026-11-02")).toEqual(
      ["09:00", "09:30", "10:00", "10:30", "11:00", "13:00", "13:30", "14:00", "14:30", "15:00", "15:30", "16:00"],
    );
    // 08:00 + 60 min = 09:00 is the earliest start: 09:00 is allowed exactly at the boundary.
    expect(await problem(sql, "uraohjaus", "2026-11-02", "09:00")).toBeNull();
    // Window: 2 Nov + 60 days = Fri 1 Jan 2027 is the last bookable date.
    expect(await problem(sql, "uraohjaus", "2027-01-01", "10:00")).toBeNull();
    expect(await problem(sql, "uraohjaus", "2027-01-04", "10:00")).toBe("too_far");
    expect(await slots(sql, "uraohjaus", "2027-01-04")).toEqual([]);
  });

  it("applies the slot grid", async () => {
    await sql`update public.booking_settings set slot_step_minutes = 60`;
    expect(await slots(sql, "uraohjaus", TUE)).toEqual(["09:00", "10:00", "11:00", "13:00", "14:00", "15:00", "16:00"]);
    expect(await problem(sql, "uraohjaus", TUE, "09:30")).toBe("off_grid");
  });

  it("removes booked time, including service buffers", async () => {
    await sql`update public.services set buffer_after = 15 where slug = 'uraohjaus'`;
    await sql`
      insert into public.bookings (service_id, customer_name, customer_email, booking_date, start_time)
      values (${await serviceId(sql, "uraohjaus")}::uuid, 'Testi', 'a@b.fi', ${TUE}, '10:00')
    `;
    // 10:00–11:00 + 15 min buffer occupies 10:00–11:15 for every service.
    const s = await slots(sql, "tutustumiskeskustelu", TUE);
    expect(s).toContain("09:30");
    expect(s).not.toContain("10:00");
    expect(s).not.toContain("10:30");
    expect(s).not.toContain("11:00");
    expect(s).toContain("11:30");
    expect(await problem(sql, "tutustumiskeskustelu", TUE, "11:00")).toBe("taken");
  });

  it("handles blocked times, whole blocked days and exceptional opening hours", async () => {
    await sql`insert into public.availability_exceptions (date, kind, start_time, end_time) values (${TUE}, 'closed', '13:00', '15:00')`;
    expect(await slots(sql, "uraohjaus", TUE)).toEqual(["09:00", "09:30", "10:00", "10:30", "11:00", "15:00", "15:30", "16:00"]);
    expect(await problem(sql, "uraohjaus", TUE, "14:00")).toBe("blocked");

    await sql`insert into public.availability_exceptions (date, kind) values (${FRI}, 'closed')`;
    expect(await slots(sql, "uraohjaus", FRI)).toEqual([]);

    // Exceptional opening on a Saturday replaces the (empty) weekly hours.
    await sql`insert into public.availability_exceptions (date, kind, start_time, end_time) values (${SAT}, 'open', '10:00', '12:00')`;
    expect(await slots(sql, "uraohjaus", SAT)).toEqual(["10:00", "10:30", "11:00"]);
  });

  it("ignores inactive services", async () => {
    await sql`update public.services set active = false where slug = 'fysioterapia'`;
    expect(await slots(sql, "fysioterapia", TUE)).toEqual([]);
    expect(await problem(sql, "fysioterapia", TUE, "10:00")).toBe("unknown_service");
  });

  it("set-based available_slots() equals slot_problem() for every grid time", async () => {
    const svc = await serviceId(sql, "uraohjaus");
    await sql`update public.services set buffer_before = 10, buffer_after = 20 where slug = 'tutustumiskeskustelu'`;
    await sql`insert into public.availability_exceptions (date, kind, start_time, end_time) values ('2026-11-04', 'closed', '10:15', '11:45')`;
    await sql`insert into public.availability_exceptions (date, kind) values ('2026-11-05', 'closed')`;
    await sql`insert into public.availability_exceptions (date, kind, start_time, end_time) values ('2026-11-08', 'open', '08:00', '10:30')`;
    await sql`
      insert into public.bookings (service_id, customer_name, customer_email, booking_date, start_time)
      select id, 'X Y', 'x@y.fi', d::date, t::time from public.services, (values
        ('2026-11-03', '14:00'), ('2026-11-10', '09:00'), ('2026-11-12', '16:30')) v(d, t)
      where slug = 'tutustumiskeskustelu'
    `;
    for (const slug of ["uraohjaus", "tutustumiskeskustelu"]) {
      const id = slug === "uraohjaus" ? svc : await serviceId(sql, slug);
      const mismatches = await sql`
        with grid as (
          select d::date as d, (time '00:00' + make_interval(mins => m)) as t
            from generate_series('2026-11-02'::date, '2026-11-16'::date, interval '1 day') d,
                 generate_series(0, 1410, 30) m
        ),
        a as (select slot_date as d, start_time as t from public.available_slots(${id}::uuid, '2026-11-02', '2026-11-16'))
        select g.d, g.t from grid g
         where (public.slot_problem(${id}::uuid, g.d, g.t) is null) <> exists (select 1 from a where a.d = g.d and a.t = g.t)
      `;
      expect(mismatches).toEqual([]);
    }
  });
});

describe.skipIf(!enabled)("time zone (Europe/Helsinki)", () => {
  let sql: postgres.Sql;
  afterAll(() => sql?.end());

  it("stores correct UTC instants in winter and summer time", async () => {
    sql = connect("2026-10-20T06:00:00Z");
    await resetData(sql);
    await sql`update public.booking_settings set max_days_ahead = 365, min_notice_minutes = 0`;
    const svc = await serviceId(sql, "uraohjaus");
    await sql`
      insert into public.bookings (service_id, customer_name, customer_email, booking_date, start_time)
      values (${svc}::uuid, 'Kesä', 'k@b.fi', '2026-10-22', '10:00'), (${svc}::uuid, 'Talvi', 't@b.fi', '2026-10-27', '10:00')
    `;
    const rows = await sql<{ name: string; starts: string }[]>`
      select customer_name as name, to_char(starts_at at time zone 'UTC', 'YYYY-MM-DD HH24:MI') as starts
        from public.bookings order by booking_date
    `;
    expect(rows).toEqual([
      { name: "Kesä", starts: "2026-10-22 07:00" }, // EEST, UTC+3
      { name: "Talvi", starts: "2026-10-27 08:00" }, // EET, UTC+2
    ]);
  });

  it("never offers local times that do not exist (spring forward)", async () => {
    sql ??= connect("2026-10-20T06:00:00Z");
    await resetData(sql);
    await sql`update public.booking_settings set max_days_ahead = 365, min_notice_minutes = 0`;
    // 28 Mar 2027: clocks jump from 03:00 to 04:00.
    await sql`insert into public.availability_exceptions (date, kind, start_time, end_time) values ('2027-03-28', 'open', '02:00', '05:30')`;
    const s = await slots(sql, "tutustumiskeskustelu", "2027-03-28");
    expect(s).toEqual(["02:00", "04:00", "04:30", "05:00"]);
    expect(await problem(sql, "tutustumiskeskustelu", "2027-03-28", "03:00")).toBe("nonexistent_local_time");
    // The database refuses such a booking even if inserted directly.
    await expect(
      sql`insert into public.bookings (service_id, customer_name, customer_email, booking_date, start_time)
          values (${await serviceId(sql, "tutustumiskeskustelu")}::uuid, 'X Y', 'x@y.fi', '2027-03-28', '03:00')`,
    ).rejects.toThrow(/slot_not_open/);
  });

  it("handles the fall-back night (clocks go back from 04:00 to 03:00)", async () => {
    sql ??= connect("2026-10-20T06:00:00Z");
    await resetData(sql);
    await sql`update public.booking_settings set max_days_ahead = 365, min_notice_minutes = 0`;
    await sql`insert into public.availability_exceptions (date, kind, start_time, end_time) values ('2026-10-25', 'open', '01:00', '06:00')`;
    const s = await slots(sql, "uraohjaus", "2026-10-25");
    expect(s[0]).toBe("01:00");
    expect(s.at(-1)).toBe("05:00");
    const svc = await serviceId(sql, "uraohjaus");
    await sql`
      insert into public.bookings (service_id, customer_name, customer_email, booking_date, start_time)
      values (${svc}::uuid, 'Yö', 'y@b.fi', '2026-10-25', '05:00')
    `;
    const [row] = await sql<{ starts: string; ends: string }[]>`
      select to_char(starts_at at time zone 'UTC', 'HH24:MI') as starts, to_char(ends_at at time zone 'UTC', 'HH24:MI') as ends
        from public.bookings
    `;
    expect(row).toEqual({ starts: "03:00", ends: "04:00" }); // 05:00 EET = 03:00 UTC
  });

  it("uses the Helsinki date, not the UTC date, around midnight", async () => {
    // 22:30 UTC on Monday = 00:30 Tuesday in Helsinki.
    const late = connect("2026-11-02T22:30:00Z", 2);
    try {
      await resetData(late);
      await late`update public.booking_settings set min_notice_minutes = 0`;
      const [{ today }] = await late<{ today: string }[]>`select (public.app_now() at time zone 'Europe/Helsinki')::date::text as today`;
      expect(today).toBe("2026-11-03");
      expect(await slots(late, "uraohjaus", "2026-11-02")).toEqual([]); // already past in Helsinki
      expect((await slots(late, "uraohjaus", "2026-11-03"))[0]).toBe("09:00");
    } finally {
      await late.end();
    }
  });
});
