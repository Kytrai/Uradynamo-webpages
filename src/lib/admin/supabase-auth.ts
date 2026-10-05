/**
 * Minimal Supabase Auth (GoTrue) client over HTTP, used for admin sign-in.
 * Only the publishable anon key is used here. Importable from proxy.ts, so it
 * avoids "server-only" and reads its configuration directly.
 */

export type AuthSession = {
  accessToken: string;
  refreshToken: string;
  /** Access token expiry, epoch seconds. */
  expiresAt: number;
};

export type AuthUser = { id: string; email: string };

export const SESSION_COOKIE = "ud_admin_session";
/** Admin sessions end after 12 hours regardless of activity. */
export const SESSION_MAX_AGE_SECONDS = 12 * 60 * 60;

function config() {
  const url = process.env.SUPABASE_URL?.trim().replace(/\/+$/, "");
  const anonKey = process.env.SUPABASE_ANON_KEY?.trim();
  if (!url || !anonKey) return null;
  return { url, anonKey };
}

export function isAuthConfigured(): boolean {
  return config() !== null;
}

type TokenResponse = {
  access_token?: string;
  refresh_token?: string;
  expires_at?: number;
  expires_in?: number;
  user?: { id: string; email?: string };
};

function toSession(data: TokenResponse): AuthSession | null {
  if (!data.access_token || !data.refresh_token) return null;
  const expiresAt = data.expires_at ?? Math.floor(Date.now() / 1000) + (data.expires_in ?? 3600);
  return { accessToken: data.access_token, refreshToken: data.refresh_token, expiresAt };
}

async function tokenRequest(grant: "password" | "refresh_token", body: Record<string, string>) {
  const c = config();
  if (!c) return null;
  const res = await fetch(`${c.url}/auth/v1/token?grant_type=${grant}`, {
    method: "POST",
    headers: { apikey: c.anonKey, "Content-Type": "application/json" },
    body: JSON.stringify(body),
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) return null;
  return (await res.json()) as TokenResponse;
}

export async function signInWithPassword(
  email: string,
  password: string,
): Promise<{ session: AuthSession; user: AuthUser } | null> {
  const data = await tokenRequest("password", { email, password });
  const session = data && toSession(data);
  if (!session || !data?.user?.id) return null;
  return { session, user: { id: data.user.id, email: (data.user.email ?? email).toLowerCase() } };
}

export async function refreshSession(refreshToken: string): Promise<AuthSession | null> {
  const data = await tokenRequest("refresh_token", { refresh_token: refreshToken });
  return data ? toSession(data) : null;
}

/** Validates an access token with Supabase Auth (authoritative; detects sign-out). */
export async function getUser(accessToken: string): Promise<AuthUser | null> {
  const c = config();
  if (!c) return null;
  const res = await fetch(`${c.url}/auth/v1/user`, {
    headers: { apikey: c.anonKey, Authorization: `Bearer ${accessToken}` },
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) return null;
  const user = (await res.json()) as { id?: string; email?: string };
  return user.id ? { id: user.id, email: (user.email ?? "").toLowerCase() } : null;
}

/** Revokes the session (all refresh tokens of this session) in Supabase Auth. */
export async function signOut(accessToken: string): Promise<void> {
  const c = config();
  if (!c) return;
  await fetch(`${c.url}/auth/v1/logout?scope=local`, {
    method: "POST",
    headers: { apikey: c.anonKey, Authorization: `Bearer ${accessToken}` },
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
  }).catch(() => undefined);
}

export function encodeSession(s: AuthSession): string {
  return Buffer.from(JSON.stringify([s.accessToken, s.refreshToken, s.expiresAt])).toString("base64url");
}

export function decodeSession(value: string | undefined): AuthSession | null {
  if (!value) return null;
  try {
    const [accessToken, refreshToken, expiresAt] = JSON.parse(Buffer.from(value, "base64url").toString("utf8"));
    if (typeof accessToken !== "string" || typeof refreshToken !== "string" || typeof expiresAt !== "number") return null;
    return { accessToken, refreshToken, expiresAt };
  } catch {
    return null;
  }
}

export function sessionCookieOptions(secure: boolean) {
  return {
    httpOnly: true,
    secure,
    sameSite: "lax" as const,
    path: "/",
    maxAge: SESSION_MAX_AGE_SECONDS,
  };
}

export function isExpiringSoon(s: AuthSession, now = Date.now()): boolean {
  return s.expiresAt * 1000 - now < 60_000;
}
