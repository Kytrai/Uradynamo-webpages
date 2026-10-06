import "server-only";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { cloudflareEnv } from "@/lib/cloudflare/context";
import { first, sha256 } from "@/lib/cloudflare/types";
import { SESSION_COOKIE as CF_COOKIE } from "@/lib/cloudflare/auth";
import { getDb } from "@/lib/db";
import { logEvent } from "@/lib/log";
import { SESSION_COOKIE, decodeSession, getUser } from "./supabase-auth";

export type Admin = { userId: string; email: string };

/**
 * Server-side admin check, run on every admin page, action and API call:
 *   1. a session cookie exists,
 *   2. Supabase Auth confirms the access token belongs to a live session,
 *   3. that user is listed in public.admin_users.
 * Being signed in is not enough; the admin role is checked explicitly.
 */
export const getAdmin = cache(async (): Promise<Admin | null> => {
  const cf = cloudflareEnv();
  if (cf) {
    const token = (await cookies()).get(CF_COOKIE)?.value;
    if (!token || !/^[a-f0-9]{64}$/.test(token)) return null;
    const row = await first<{email:string}>(cf.DB,"SELECT email FROM admin_sessions WHERE token_hash = ? AND expires_at > ? AND revoked_at IS NULL",await sha256(token),Date.now());
    return row && row.email === cf.ADMIN_EMAIL ? {userId:"owner",email:row.email} : null;
  }
  const session = decodeSession((await cookies()).get(SESSION_COOKIE)?.value);
  if (!session) return null;
  const user = await getUser(session.accessToken).catch(() => null);
  if (!user) return null;
  return isAdminUser(user.id);
});

export async function isAdminUser(userId: string): Promise<Admin | null> {
  const sql = getDb();
  if (!sql) return null;
  const rows = await sql<Admin[]>`
    select user_id::text as "userId", email from public.admin_users where user_id = ${userId}::uuid
  `;
  return rows[0] ?? null;
}

/** For admin pages: redirects to the login page unless the visitor is an admin. */
export async function requireAdmin(): Promise<Admin> {
  const admin = await getAdmin();
  if (!admin) redirect("/admin/login");
  return admin;
}

/**
 * For server actions: requires an admin and a same-origin request (CSRF
 * defence in depth on top of SameSite cookies and Next's action checks).
 */
export async function requireAdminAction(): Promise<Admin> {
  const h = await headers();
  const origin = h.get("origin");
  const host = h.get("x-forwarded-host") ?? h.get("host");
  if (!origin || new URL(origin).host !== host) {
    logEvent("warn", "admin.csrf_rejected");
    throw new Error("Forbidden");
  }
  const admin = await getAdmin();
  if (!admin) throw new Error("Unauthorized");
  return admin;
}

/** For admin route handlers: returns the admin or an error response. */
export async function requireAdminRequest(request: Request): Promise<Admin | Response> {
  if (request.method !== "GET" && request.method !== "HEAD") {
    const origin = request.headers.get("origin");
    const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
    if (!origin || new URL(origin).host !== host) {
      return Response.json({ error: "forbidden" }, { status: 403 });
    }
  }
  const admin = await getAdmin();
  if (!admin) return Response.json({ error: "unauthorized" }, { status: 401 });
  return admin;
}
