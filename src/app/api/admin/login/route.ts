import { NextResponse } from "next/server";
import { z } from "zod";
import { isAdminUser } from "@/lib/admin/auth";
import { SESSION_COOKIE, encodeSession, sessionCookieOptions, signInWithPassword, signOut } from "@/lib/admin/supabase-auth";
import { isSameOrigin } from "@/lib/http";
import { errorInfo, logEvent } from "@/lib/log";
import { clientIp, rateLimit } from "@/lib/security/rate-limit";

export const dynamic = "force-dynamic";

const credentials = z.object({
  email: z.string().trim().toLowerCase().max(254).pipe(z.email()),
  password: z.string().min(1).max(200),
});

const back = (request: Request, error: string) =>
  NextResponse.redirect(new URL(`/admin/login?virhe=${error}`, request.url), 303);

/** POST /api/admin/login (form post) → session cookie for admins only. */
export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin || !isSameOrigin(request)) return NextResponse.json({ error: "forbidden" }, { status: 403 });

  if (!(await rateLimit("adminLogin", clientIp(request.headers)))) {
    logEvent("warn", "admin.login_rate_limited");
    return back(request, "liikaa");
  }

  const form = await request.formData().catch(() => null);
  const parsed = credentials.safeParse({ email: form?.get("email"), password: form?.get("password") });
  if (!parsed.success) return back(request, "tunnus");

  try {
    const result = await signInWithPassword(parsed.data.email, parsed.data.password);
    if (!result) {
      logEvent("warn", "admin.login_failed");
      return back(request, "tunnus");
    }
    const admin = await isAdminUser(result.user.id);
    if (!admin) {
      // Valid account without admin rights: end the session immediately.
      await signOut(result.session.accessToken);
      logEvent("warn", "admin.login_not_admin", { userId: result.user.id });
      return back(request, "tunnus");
    }
    logEvent("info", "admin.login", { userId: admin.userId });
    const res = NextResponse.redirect(new URL("/admin", request.url), 303);
    res.cookies.set(SESSION_COOKIE, encodeSession(result.session), sessionCookieOptions(new URL(request.url).protocol === "https:"));
    return res;
  } catch (error) {
    logEvent("error", "admin.login_error", errorInfo(error));
    return back(request, "palvelu");
  }
}
