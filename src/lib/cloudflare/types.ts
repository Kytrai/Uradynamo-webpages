export interface CloudflareEnv {
  DB: D1Database;
  MEDIA: R2Bucket;
  EMAIL_QUEUE: { send(message: { outboxId: string }): Promise<unknown> };
  RESEND_API_KEY: string;
  ADMIN_EMAIL: string;
  EMAIL_FROM: string;
  EMAIL_REPLY_TO?: string;
  APP_BASE_URL: string;
  TURNSTILE_SECRET_KEY: string;
  NEXT_PUBLIC_TURNSTILE_SITE_KEY?: string;
  RATE_LIMIT_SECRET: string;
}

export class ApiError extends Error {
  constructor(public code: string, public status = 400) { super(code); }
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
