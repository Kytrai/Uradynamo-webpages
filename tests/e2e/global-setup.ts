import postgres from "postgres";

/**
 * Local runs only: reset rate-limit counters so repeated runs from the same IP
 * are not throttled. Never touches a remote database.
 */
export default async function globalSetup() {
  const url = process.env.DATABASE_URL;
  if (process.env.E2E_BASE_URL || !url || !/@(localhost|127\.0\.0\.1)[:/]/.test(url)) return;
  const sql = postgres(url, { max: 1, onnotice: () => {} });
  try {
    await sql`delete from public.rate_limit_events`;
  } finally {
    await sql.end();
  }
}
