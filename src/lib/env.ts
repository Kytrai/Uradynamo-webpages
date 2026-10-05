import "server-only";

/**
 * Server-side configuration. Importing this module from a client component
 * fails the build ("server-only"), so secrets cannot reach the browser bundle.
 */
function optional(name: string): string | undefined {
  const value = process.env[name]?.trim();
  return value ? value : undefined;
}

export const env = {
  /** Postgres connection string (Supabase → Project Settings → Database → Connection pooling). */
  databaseUrl: optional("DATABASE_URL"),
  resendApiKey: optional("RESEND_API_KEY"),
  /** Sender, e.g. "UraDynamo <ajanvaraus@uradynamo.fi>". Must be a Resend-verified domain. */
  emailFrom: optional("EMAIL_FROM") ?? "UraDynamo <onboarding@resend.dev>",
  /** Internal recipient(s) for contact messages and booking notifications, comma-separated. */
  emailNotifyTo: (optional("EMAIL_NOTIFY_TO") ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean),
  /** Optional Reply-To for customer emails (where customer replies should go). */
  emailReplyTo: optional("EMAIL_REPLY_TO"),
  /** "resend" sends real email; "log" prints a summary to the server log (development/tests). */
  emailTransport: (optional("EMAIL_TRANSPORT") ??
    (optional("RESEND_API_KEY") ? "resend" : "log")) as "resend" | "log",
  /** Supabase project URL, e.g. https://<ref>.supabase.co (Auth + Storage). */
  supabaseUrl: optional("SUPABASE_URL")?.replace(/\/+$/, ""),
  /** Publishable (anon) key: used for Supabase Auth password sign-in. */
  supabaseAnonKey: optional("SUPABASE_ANON_KEY"),
  /** Service role key: server-only, used for Storage uploads. Never expose. */
  supabaseServiceRoleKey: optional("SUPABASE_SERVICE_ROLE_KEY"),
  /** Shared secret for scheduled jobs (Vercel Cron sends it as a Bearer token). */
  cronSecret: optional("CRON_SECRET"),
  /** Resend API base URL (overridable for tests). */
  resendApiUrl: (optional("RESEND_API_URL") ?? "https://api.resend.com").replace(/\/+$/, ""),
  /** Booking requests allowed per IP per hour. */
  bookingRateLimitPerHour: Number(optional("RATE_LIMIT_BOOKINGS_PER_HOUR") ?? 10),
  /** Admin sign-in attempts allowed per IP per 15 minutes. */
  adminLoginRateLimit: Number(optional("RATE_LIMIT_ADMIN_LOGINS") ?? 10),
  /** Salt for hashing IP addresses in rate limiting. */
  rateLimitSecret: optional("RATE_LIMIT_SECRET") ?? "uradynamo-dev-only-salt",
  isProduction: process.env.NODE_ENV === "production",
};
