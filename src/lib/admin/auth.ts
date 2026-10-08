import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { cloudflareEnv } from "@/lib/cloudflare/context";
import { SESSION_COOKIE, sessionForToken } from "@/lib/cloudflare/auth";

export type Admin = { userId: string; email: string; mustChangePassword: boolean };

/**
 * Server-side admin check for admin pages: a live, unrevoked D1 session of an
 * existing admin account (or of the configured ADMIN_EMAIL). Admin API calls are
 * authorised by the Worker (requireSession in lib/cloudflare/auth.ts), never by the page.
 */
export const getAdmin = cache(async (): Promise<Admin | null> => {
  const cf = cloudflareEnv();
  if (!cf) return null;
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token || !/^[a-f0-9]{64}$/.test(token)) return null;
  const session = await sessionForToken(cf, token);
  return session
    ? { userId: session.admin_user_id ?? "owner", email: session.email, mustChangePassword: session.must_change_password === 1 }
    : null;
});

/**
 * For admin pages: redirects to the login page unless the visitor is an admin,
 * and to the account page while a password change is required.
 */
export async function requireAdmin({ allowPasswordChange = false } = {}): Promise<Admin> {
  const admin = await getAdmin();
  if (!admin) redirect("/admin/login");
  if (admin.mustChangePassword && !allowPasswordChange) redirect("/admin/tili");
  return admin;
}
