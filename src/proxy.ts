import { NextResponse, type NextRequest } from "next/server";
import {
  SESSION_COOKIE,
  decodeSession,
  encodeSession,
  isExpiringSoon,
  refreshSession,
  sessionCookieOptions,
} from "@/lib/admin/supabase-auth";

/**
 * Admin gate (first line only). Redirects visitors without a session to the
 * login page and refreshes expiring Supabase sessions. The authoritative admin
 * check runs again in every admin page, action and API route (lib/admin/auth).
 */
export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const isApi = pathname.startsWith("/api/admin");
  const isLoginPage = pathname === "/admin/login";
  const isLoginApi = pathname === "/api/admin/login";

  const finish = (res: NextResponse) => {
    res.headers.set("X-Robots-Tag", "noindex, nofollow");
    res.headers.set("Cache-Control", "no-store");
    return res;
  };
  const deny = () => {
    if (isApi) return finish(NextResponse.json({ error: "unauthorized" }, { status: 401 }));
    const res = NextResponse.redirect(new URL("/admin/login", request.url));
    res.cookies.delete(SESSION_COOKIE);
    return finish(res);
  };

  if (isLoginPage || isLoginApi) return finish(NextResponse.next());

  const session = decodeSession(request.cookies.get(SESSION_COOKIE)?.value);
  if (!session) return deny();

  if (isExpiringSoon(session)) {
    const fresh = await refreshSession(session.refreshToken).catch(() => null);
    if (!fresh) return deny();
    const value = encodeSession(fresh);
    // Make the new token visible to this request's server code and the browser.
    request.cookies.set(SESSION_COOKIE, value);
    const res = NextResponse.next({ request: { headers: request.headers } });
    res.cookies.set(SESSION_COOKIE, value, sessionCookieOptions(request.nextUrl.protocol === "https:"));
    return finish(res);
  }

  return finish(NextResponse.next());
}

export const config = {
  matcher: ["/admin/:path*", "/api/admin/:path*"],
};
