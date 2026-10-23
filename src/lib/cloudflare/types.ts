export interface CloudflareEnv {
  PASSWORD_CRYPTO?: { getByName(name: string): import('./password-service').PasswordCryptoRpc };
  PUBLICATION_CODE_SHA?: string;
  PUBLICATION_PROJECT?: string;
  PUBLICATION_HOOK?: string;
  PUBLICATION_BUILD_SECRET?: string;
  PUBLICATION_ENABLED?: string;
  PUBLICATION_MONTHLY_BUDGET?: string;
  ASSETS?: { fetch(request: Request): Promise<Response> };
  DB: D1Database;
  MEDIA: R2Bucket;
  EMAIL_QUEUE: { send(message: { outboxId: string }): Promise<unknown> };
  // Email configuration is optional: the Worker, D1, R2 and admin APIs run
  // without it, and email-dependent features report email_not_configured.
  RESEND_API_KEY?: string;
  ADMIN_EMAIL?: string;
  EMAIL_FROM?: string;
  EMAIL_REPLY_TO?: string;
  APP_BASE_URL: string;
  TURNSTILE_SECRET_KEY: string;
  NEXT_PUBLIC_TURNSTILE_SITE_KEY?: string;
  RATE_LIMIT_SECRET: string;
  /** Local browser tests only (ignored unless APP_BASE_URL is a local address). */
  TURNSTILE_VERIFY_URL?: string;
  /** Local browser tests only: email API mock (ignored unless APP_BASE_URL is a local address). */
  RESEND_API_URL?: string;
}

/** True only when Resend can actually deliver to customers and to the owner. */
export const emailConfigured = (env: CloudflareEnv) => Boolean(env.RESEND_API_KEY && env.EMAIL_FROM && env.ADMIN_EMAIL);

/**
 * Outbox recipient for owner notifications. Resolved to ADMIN_EMAIL at delivery
 * time, so trusted server config (never the client) decides where they go and
 * messages stored before email is configured are still delivered later.
 */
export const OWNER_RECIPIENT = 'owner';

export class ApiError extends Error {
  constructor(public code: string, public status = 400, public details?: unknown) { super(code); }
}

export const query = <T>(db: D1Database, sql: string, ...values: unknown[]) =>
  db.prepare(sql).bind(...values).all<T>().then(result => result.results);
export const first = <T>(db: D1Database, sql: string, ...values: unknown[]) =>
  db.prepare(sql).bind(...values).first<T>();

export async function sha256(value: string): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return [...new Uint8Array(hash)].map(n => n.toString(16).padStart(2, '0')).join('');
}
export function randomToken(): string {
  return [...crypto.getRandomValues(new Uint8Array(32))].map(n => n.toString(16).padStart(2, '0')).join('');
}
