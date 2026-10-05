import "server-only";
import { createHash } from "node:crypto";
import { getDb } from "@/lib/db";
import { env } from "@/lib/env";
import { errorInfo, logEvent } from "@/lib/log";

type Limit = { windowSeconds: number; max: number };

export const limits = {
  contact: { windowSeconds: 600, max: 5 },
  booking: { windowSeconds: 3600, max: env.bookingRateLimitPerHour },
  availability: { windowSeconds: 60, max: 120 },
  bookingStatus: { windowSeconds: 60, max: 30 },
  adminLogin: { windowSeconds: 900, max: env.adminLoginRateLimit },
} satisfies Record<string, Limit>;

// Per-instance fallback (and first line of defence for cheap read endpoints).
const memory = new Map<string, number[]>();

function memoryHit(key: string, { windowSeconds, max }: Limit): boolean {
  const now = Date.now();
  const recent = (memory.get(key) ?? []).filter((t) => now - t < windowSeconds * 1000);
  if (recent.length >= max) {
    memory.set(key, recent);
    return false;
  }
  recent.push(now);
  memory.set(key, recent);
  if (memory.size > 5000) memory.clear();
  return true;
}

/** Client IP as reported by the hosting platform (Vercel sets x-forwarded-for). */
export function clientIp(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || headers.get("x-real-ip") || "unknown";
}

/**
 * Returns true if the request is allowed. Uses the database (shared across
 * serverless instances) when available, otherwise in-memory counters.
 * IPs are hashed with a secret salt; raw IPs are never stored.
 */
export async function rateLimit(
  action: keyof typeof limits,
  ip: string,
  options: { persistent?: boolean } = {},
): Promise<boolean> {
  const limit = limits[action];
  const key = `${action}:${createHash("sha256").update(`${env.rateLimitSecret}:${ip}`).digest("hex").slice(0, 32)}`;

  if (!memoryHit(key, limit)) return false;

  const sql = options.persistent === false ? null : getDb();
  if (!sql) return true;
  try {
    const [row] = await sql<{ allowed: boolean }[]>`
      select public.rate_limit_hit(${key}, ${limit.windowSeconds}, ${limit.max}) as allowed
    `;
    return row.allowed;
  } catch (error) {
    // Fail open on limiter errors; the form-level checks still apply.
    logEvent("warn", "rate_limit.db_error", errorInfo(error));
    return true;
  }
}
