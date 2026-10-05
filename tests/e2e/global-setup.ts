import { existsSync } from "node:fs";
import postgres from "postgres";

export const E2E_ADMIN = { email: "e2e-admin@uradynamo.test", password: "E2e-Yllapito-Salasana-1" };
export const E2E_USER = { email: "e2e-user@uradynamo.test", password: "E2e-Kayttaja-Salasana-1" };

/** Resets the LOCAL database and creates the E2E admin and a non-admin user. */
export default async function globalSetup() {
  if (existsSync(".env.local")) process.loadEnvFile(".env.local");
  const url = process.env.DATABASE_URL ?? "";
  if (!/@(localhost|127\.0\.0\.1)[:/]/.test(url)) throw new Error("E2E tests require a local DATABASE_URL");
  const sql = postgres(url, { max: 1, onnotice: () => {} });
  try {
    await sql`truncate public.bookings, public.email_outbox, public.booking_events, public.availability_exceptions,
              public.rate_limit_events, public.page_revisions, public.pages, public.media, public.videos cascade`;
    await sql`update public.booking_settings set slot_step_minutes = 30, min_notice_minutes = 720, max_days_ahead = 60`;
    for (const u of [E2E_ADMIN, E2E_USER]) {
      const res = await fetch(`${process.env.SUPABASE_URL}/auth/v1/admin/users`, {
        method: "POST",
        headers: {
          apikey: process.env.SUPABASE_SERVICE_ROLE_KEY!,
          Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ email: u.email, password: u.password, email_confirm: true }),
      });
      if (!res.ok && res.status !== 422) throw new Error(`Could not create ${u.email}: ${res.status}`);
    }
    await sql`
      insert into public.admin_users (user_id, email)
      select id, lower(email) from auth.users where lower(email) = ${E2E_ADMIN.email}
      on conflict (user_id) do nothing
    `;
    await sql`delete from public.admin_users where email = ${E2E_USER.email}`;
  } finally {
    await sql.end();
  }
}
