#!/usr/bin/env node
/**
 * Applies supabase/migrations/*.sql in order, once each, and optionally the
 * seed file. Alternative to `supabase db push` that needs only DATABASE_URL
 * (use the Supabase *session* pooler or direct connection, port 5432).
 *
 *   DATABASE_URL=... npm run db:migrate            # migrations only
 *   DATABASE_URL=... npm run db:migrate -- --seed  # migrations + seed.sql
 *
 * Never prints the connection string.
 */
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import postgres from "postgres";

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL is not set.");
  process.exit(1);
}

const root = path.resolve(import.meta.dirname, "..", "supabase");
const isLocal = /@(localhost|127\.0\.0\.1)[:/]/.test(url);
const sql = postgres(url, { ssl: isLocal ? false : "require", max: 1, onnotice: () => {} });

try {
  await sql`create schema if not exists app_meta`;
  await sql`create table if not exists app_meta.migrations (name text primary key, applied_at timestamptz not null default now())`;
  const applied = new Set((await sql`select name from app_meta.migrations`).map((r) => r.name));
  const files = (await readdir(path.join(root, "migrations"))).filter((f) => f.endsWith(".sql")).sort();

  for (const file of files) {
    if (applied.has(file)) {
      console.log(`✓ ${file} (already applied)`);
      continue;
    }
    const body = await readFile(path.join(root, "migrations", file), "utf8");
    await sql.begin(async (tx) => {
      await tx.unsafe(body);
      await tx`insert into app_meta.migrations (name) values (${file})`;
    });
    console.log(`→ ${file} applied`);
  }

  if (process.argv.includes("--seed")) {
    await sql.unsafe(await readFile(path.join(root, "seed.sql"), "utf8"));
    console.log("→ seed.sql applied");
  }
} catch (error) {
  console.error("Migration failed:", error.message);
  process.exitCode = 1;
} finally {
  await sql.end();
}
