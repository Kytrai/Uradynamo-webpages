import "server-only";
import postgres from "postgres";
import { env } from "./env";

type Sql = postgres.Sql;

const globalForDb = globalThis as unknown as { __uradynamoSql?: Sql };

/**
 * Shared Postgres client, or null when DATABASE_URL is not configured.
 *
 * Production uses the Supabase connection pooler (transaction mode, port
 * 6543), which does not support prepared statements — hence `prepare: false`.
 */
export function getDb(): Sql | null {
  if (!env.databaseUrl) return null;
  if (!globalForDb.__uradynamoSql) {
    const isLocal = /@(localhost|127\.0\.0\.1)[:/]/.test(env.databaseUrl);
    globalForDb.__uradynamoSql = postgres(env.databaseUrl, {
      prepare: false,
      max: 3,
      idle_timeout: 20,
      connect_timeout: 10,
      ssl: isLocal ? false : "require",
    });
  }
  return globalForDb.__uradynamoSql;
}
