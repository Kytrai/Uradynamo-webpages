import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { cloudflareEnv } from "@/lib/cloudflare/context";
import { first, sha256 } from "@/lib/cloudflare/types";
import { SESSION_COOKIE } from "@/lib/cloudflare/auth";

export type Admin = { userId: string; email: string };

/**
 * Server-side admin check for admin pages: a live, unrevoked D1 session whose
 * email is the configured ADMIN_EMAIL. Admin API calls are authorised by the
 * Worker (requireSession in lib/cloudflare/auth.ts), never by the page.
 */
export const getAdmin = cache(async (): Promise<Admin | null> => {
  const cf = cloudflareEnv();
  if (!cf?.ADMIN_EMAIL) return null;
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token || !/^[a-f0-9]{64}$/.test(token)) return null;
  const row = await first<{ email: string }>(cf.DB, "SELECT email FROM admin_sessions WHERE token_hash = ? AND expires_at > ? AND revoked_at IS NULL", await sha256(token), Date.now());
  return row && row.email === cf.ADMIN_EMAIL ? { userId: "owner", email: row.email } : null;
});

/** For admin pages: redirects to the login page unless the visitor is an admin. */
export async function requireAdmin(): Promise<Admin> {
  const admin = await getAdmin();
  if (!admin) redirect("/admin/login");
  return admin;
}
