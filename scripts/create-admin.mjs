#!/usr/bin/env node
/**
 * Creates (or promotes) an admin user. There is no public sign-up: this is the
 * only way to get access to /admin.
 *
 *   SUPABASE_URL=… SUPABASE_SERVICE_ROLE_KEY=… DATABASE_URL=… \
 *   ADMIN_EMAIL=johanna@example.fi ADMIN_PASSWORD='…' npm run admin:create
 *
 * Without ADMIN_PASSWORD an existing Supabase Auth user is promoted.
 * Remove access:  delete from public.admin_users where email = '…';
 * Never prints secrets or passwords.
 */
import postgres from "postgres";

const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, DATABASE_URL, ADMIN_EMAIL, ADMIN_PASSWORD } = process.env;
if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY || !DATABASE_URL || !ADMIN_EMAIL) {
  console.error("Set SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, DATABASE_URL and ADMIN_EMAIL.");
  process.exit(1);
}
const email = ADMIN_EMAIL.trim().toLowerCase();
if (ADMIN_PASSWORD && ADMIN_PASSWORD.length < 12) {
  console.error("Use a password of at least 12 characters.");
  process.exit(1);
}

const headers = {
  apikey: SUPABASE_SERVICE_ROLE_KEY,
  Authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,
  "Content-Type": "application/json",
};
const base = SUPABASE_URL.replace(/\/+$/, "");
const isLocal = /@(localhost|127\.0\.0\.1)[:/]/.test(DATABASE_URL);
const sql = postgres(DATABASE_URL, { ssl: isLocal ? false : "require", max: 1, onnotice: () => {} });

try {
  let userId;
  if (ADMIN_PASSWORD) {
    const res = await fetch(`${base}/auth/v1/admin/users`, {
      method: "POST",
      headers,
      body: JSON.stringify({ email, password: ADMIN_PASSWORD, email_confirm: true }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok) userId = data.id;
    else if (res.status !== 422) throw new Error(`Supabase Auth responded ${res.status}`);
  }
  if (!userId) {
    const [row] = await sql`select id::text from auth.users where lower(email) = ${email}`;
    if (!row) throw new Error("No Supabase Auth user with that email. Provide ADMIN_PASSWORD to create one.");
    userId = row.id;
  }
  await sql`
    insert into public.admin_users (user_id, email) values (${userId}::uuid, ${email})
    on conflict (user_id) do update set email = excluded.email
  `;
  console.log(`Admin access granted to ${email}.`);
} catch (error) {
  console.error("Failed:", error.message);
  process.exitCode = 1;
} finally {
  await sql.end();
}
