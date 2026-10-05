import type postgres from "postgres";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { connect, resetData, serviceId, supabase, supabaseEnabled } from "./helpers";

/**
 * Attacks the public Supabase API (PostgREST + Storage) exactly as a browser
 * with the publishable anon key could, plus a signed-in non-admin user.
 */
describe.skipIf(!supabaseEnabled)("RLS and public API access", () => {
  let sql: postgres.Sql;
  let userToken = "";

  const rest = (path: string, init: RequestInit = {}, token = supabase.anonKey) =>
    fetch(`${supabase.url}/rest/v1/${path}`, {
      ...init,
      headers: {
        apikey: supabase.anonKey,
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        ...(init.headers ?? {}),
      },
    });

  beforeAll(async () => {
    sql = connect(undefined, 5);
    await resetData(sql);
    await sql`
      insert into public.bookings (service_id, customer_name, customer_email, customer_phone, booking_date, start_time, source)
      values (${await serviceId(sql, "uraohjaus")}::uuid, 'Salainen Asiakas', 'salainen@example.fi', '+358401234567',
              current_date + 3, '10:00', 'admin')
    `;
    await sql`insert into public.pages (key, draft) values ('etusivu', '{"secret":"draft"}')`;
    // A regular (non-admin) authenticated user.
    const email = `user-${Date.now()}@example.fi`;
    const password = "Normaali-Kayttaja-123";
    const created = await fetch(`${supabase.url}/auth/v1/admin/users`, {
      method: "POST",
      headers: { apikey: supabase.serviceKey, Authorization: `Bearer ${supabase.serviceKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ email, password, email_confirm: true }),
    });
    expect(created.ok).toBe(true);
    const login = await fetch(`${supabase.url}/auth/v1/token?grant_type=password`, {
      method: "POST",
      headers: { apikey: supabase.anonKey, "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    });
    userToken = (await login.json()).access_token;
    expect(userToken).toBeTruthy();
  });

  afterAll(() => sql.end());

  const privateTables = [
    "bookings",
    "email_outbox",
    "booking_events",
    "availability_rules",
    "availability_exceptions",
    "booking_settings",
    "rate_limit_events",
    "pages",
    "page_revisions",
    "media",
    "videos",
    "admin_users",
  ];

  for (const who of ["anon", "authenticated"] as const) {
    it(`${who}: cannot read any private table`, async () => {
      const token = who === "anon" ? supabase.anonKey : userToken;
      for (const table of privateTables) {
        const res = await rest(`${table}?select=*`, {}, token);
        const body = await res.text();
        expect(res.status, `${table} → ${res.status}`).toBeGreaterThanOrEqual(400);
        expect(body).not.toContain("salainen@example.fi");
        expect(body).not.toContain("Salainen Asiakas");
      }
    });

    it(`${who}: cannot create, change or delete bookings`, async () => {
      const token = who === "anon" ? supabase.anonKey : userToken;
      const svc = await serviceId(sql, "uraohjaus");
      const insert = await rest(
        "bookings",
        {
          method: "POST",
          body: JSON.stringify({ service_id: svc, customer_name: "Hyökkääjä", customer_email: "h@x.fi", booking_date: "2030-01-01", start_time: "10:00", source: "admin" }),
        },
        token,
      );
      expect(insert.status).toBeGreaterThanOrEqual(400);
      const update = await rest("bookings?id=not.is.null", { method: "PATCH", body: JSON.stringify({ status: "cancelled" }) }, token);
      expect(update.status).toBeGreaterThanOrEqual(400);
      const del = await rest("bookings?id=not.is.null", { method: "DELETE" }, token);
      expect(del.status).toBeGreaterThanOrEqual(400);
      const [{ n, active }] = await sql`select count(*)::int as n, count(*) filter (where status = 'confirmed')::int as active from public.bookings`;
      expect({ n, active }).toEqual({ n: 1, active: 1 });
    });

    it(`${who}: cannot call internal functions`, async () => {
      const token = who === "anon" ? supabase.anonKey : userToken;
      const svc = await serviceId(sql, "uraohjaus");
      const calls: [string, Record<string, unknown>][] = [
        ["available_slots", { p_service_id: svc, p_from: "2030-01-01", p_to: "2030-01-02" }],
        ["slot_problem", { p_service_id: svc, p_date: "2030-01-01", p_start: "10:00" }],
        ["opening_windows", { p_date: "2030-01-01", p_service_id: svc }],
        ["rate_limit_hit", { p_key: "x", p_window_seconds: 60, p_max: 1 }],
        ["lock_calendar", {}],
        ["app_now", {}],
      ];
      for (const [fn, args] of calls) {
        const res = await rest(`rpc/${fn}`, { method: "POST", body: JSON.stringify(args) }, token);
        const body = await res.text();
        // 401/403 = permission denied (not 404 "function not found", which would not prove anything).
        expect([401, 403], `${fn} → ${res.status} ${body.slice(0, 120)}`).toContain(res.status);
      }
    });
  }

  it("anon can read only active services (no internal fields leak elsewhere)", async () => {
    await sql`update public.services set active = false where slug = 'fysioterapia'`;
    const res = await rest("services?select=slug");
    expect(res.status).toBe(200);
    const rows = (await res.json()) as { slug: string }[];
    expect(rows.map((r) => r.slug).sort()).toEqual(["tutustumiskeskustelu", "uraohjaus"]);
  });

  it("storage: anyone can read media, nobody but the server can upload or delete", async () => {
    const png = await sharp({ create: { width: 300, height: 300, channels: 3, background: "#1a352f" } }).png().toBuffer();
    const path = `${crypto.randomUUID()}.webp`;
    for (const token of [supabase.anonKey, userToken]) {
      const res = await fetch(`${supabase.url}/storage/v1/object/media/${path}`, {
        method: "POST",
        headers: { apikey: supabase.anonKey, Authorization: `Bearer ${token}`, "Content-Type": "image/png" },
        body: new Uint8Array(png),
      });
      expect(res.status).toBeGreaterThanOrEqual(400);
    }
    const ok = await fetch(`${supabase.url}/storage/v1/object/media/${path}`, {
      method: "POST",
      headers: { apikey: supabase.serviceKey, Authorization: `Bearer ${supabase.serviceKey}`, "Content-Type": "image/webp" },
      body: new Uint8Array(await sharp(png).webp().toBuffer()),
    });
    expect(ok.status).toBe(200);
    const pub = await fetch(`${supabase.url}/storage/v1/object/public/media/${path}`);
    expect(pub.status).toBe(200);
    const anonDelete = await fetch(`${supabase.url}/storage/v1/object/media/${path}`, {
      method: "DELETE",
      headers: { apikey: supabase.anonKey, Authorization: `Bearer ${supabase.anonKey}` },
    });
    expect((await fetch(`${supabase.url}/storage/v1/object/public/media/${path}`)).status).toBe(200);
    expect(anonDelete.status === 200 ? (await anonDelete.json()) : []).toEqual([]);
    // Disallowed type is refused by the bucket even for the server.
    const svg = await fetch(`${supabase.url}/storage/v1/object/media/${crypto.randomUUID()}.svg`, {
      method: "POST",
      headers: { apikey: supabase.serviceKey, Authorization: `Bearer ${supabase.serviceKey}`, "Content-Type": "image/svg+xml" },
      body: "<svg xmlns='http://www.w3.org/2000/svg'><script>alert(1)</script></svg>",
    });
    expect(svg.status).toBeGreaterThanOrEqual(400);
  });

  it("public sign-up is disabled", async () => {
    const res = await fetch(`${supabase.url}/auth/v1/signup`, {
      method: "POST",
      headers: { apikey: supabase.anonKey, "Content-Type": "application/json" },
      body: JSON.stringify({ email: `x${Date.now()}@example.fi`, password: "Hyokkaaja-Salasana-1" }),
    });
    expect(res.status).toBeGreaterThanOrEqual(400);
  });
});
