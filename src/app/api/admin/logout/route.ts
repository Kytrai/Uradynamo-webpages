import { NextResponse } from "next/server";
import { SESSION_COOKIE, decodeSession, signOut } from "@/lib/admin/supabase-auth";
import { isSameOrigin } from "@/lib/http";
import { logEvent } from "@/lib/log";

export const dynamic = "force-dynamic";

/** POST /api/admin/logout → revokes the Supabase session and clears the cookie. */
export async function POST(request: Request) {
  if (!request.headers.get("origin") || !isSameOrigin(request)) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  const cookie = request.headers.get("cookie") ?? "";
  const match = cookie.match(new RegExp(`(?:^|; )${SESSION_COOKIE}=([^;]+)`));
  const session = decodeSession(match?.[1]);
  if (session) await signOut(session.accessToken);
  logEvent("info", "admin.logout");
  const res = NextResponse.redirect(new URL("/admin/login?uloskirjattu=1", request.url), 303);
  res.cookies.delete(SESSION_COOKIE);
  return res;
}
