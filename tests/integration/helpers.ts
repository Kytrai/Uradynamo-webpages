import postgres from "postgres";

/**
 * Integration tests run against a LOCAL Supabase (npx supabase start) only:
 * they truncate tables. Set TEST_DATABASE_URL (and TEST_SUPABASE_URL,
 * TEST_SUPABASE_ANON_KEY, TEST_SUPABASE_SERVICE_ROLE_KEY for auth/storage/API
 * tests), e.g. from `npx supabase status -o env`.
 */
export const TEST_DB = process.env.TEST_DATABASE_URL ?? "";
export const enabled = /@(127\.0\.0\.1|localhost)[:/]/.test(TEST_DB);
export const supabase = {
  url: process.env.TEST_SUPABASE_URL ?? "",
  anonKey: process.env.TEST_SUPABASE_ANON_KEY ?? "",
  serviceKey: process.env.TEST_SUPABASE_SERVICE_ROLE_KEY ?? "",
};
export const supabaseEnabled = enabled && !!supabase.url && !!supabase.anonKey && !!supabase.serviceKey;

/** A client whose database clock is pinned (see public.app_now()). */
export function connect(now?: string, max = 20) {
  return postgres(TEST_DB, {
    max,
    onnotice: () => {},
    connection: now ? { "uradynamo.now": now } : {},
  });
}

/** Restores a known state: seed services/rules, default settings, no data. */
export async function resetData(sql: postgres.Sql) {
  await sql`truncate public.bookings, public.email_outbox, public.booking_events, public.availability_exceptions,
            public.rate_limit_events, public.page_revisions, public.pages, public.media, public.videos cascade`;
  await sql`delete from public.availability_rules`;
  await sql`delete from public.services`;
  await sql`update public.booking_settings set slot_step_minutes = 30, min_notice_minutes = 720, max_days_ahead = 60 where id = 1`;
  await sql`
    insert into public.services (slug, name, description, duration, sort_order) values
      ('uraohjaus', 'Uraohjaus', '', 60, 10),
      ('fysioterapia', 'Fysioterapia', '', 60, 20),
      ('tutustumiskeskustelu', 'Tutustumiskeskustelu', '', 30, 30)
  `;
  // Mon–Thu 9–17 with a lunch break 12–13; Fri 9–14.
  await sql`
    insert into public.availability_rules (weekday, start_time, end_time) values
      (1,'09:00','12:00'),(1,'13:00','17:00'),(2,'09:00','12:00'),(2,'13:00','17:00'),
      (3,'09:00','12:00'),(3,'13:00','17:00'),(4,'09:00','12:00'),(4,'13:00','17:00'),(5,'09:00','14:00')
  `;
}

export async function serviceId(sql: postgres.Sql, slug: string): Promise<string> {
  const [row] = await sql<{ id: string }[]>`select id::text from public.services where slug = ${slug}`;
  return row.id;
}

export async function slots(sql: postgres.Sql, slug: string, from: string, to = from): Promise<string[]> {
  const rows = await sql<{ d: string; t: string }[]>`
    select slot_date::text as d, to_char(start_time, 'HH24:MI') as t
      from public.available_slots(${await serviceId(sql, slug)}::uuid, ${from}::date, ${to}::date)
  `;
  return rows.map((r) => (from === to ? r.t : `${r.d} ${r.t}`));
}

export async function problem(sql: postgres.Sql, slug: string, date: string, time: string): Promise<string | null> {
  const [row] = await sql<{ p: string | null }[]>`
    select public.slot_problem(${await serviceId(sql, slug)}::uuid, ${date}::date, ${time}::time) as p
  `;
  return row.p;
}

export const uuid = () => crypto.randomUUID();
