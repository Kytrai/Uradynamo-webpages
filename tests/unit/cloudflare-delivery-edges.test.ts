import { readFileSync, readdirSync } from 'node:fs';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { requestMagicLink, redeemMagicLink, requireSession, sessionCookie } from '@/lib/cloudflare/auth';
import { deliverOutbox } from '@/lib/cloudflare/outbox';
import { first, type CloudflareEnv } from '@/lib/cloudflare/types';

const now = Date.parse('2026-10-06T06:00:00Z');
let runtime: Miniflare, env: CloudflareEnv;
beforeAll(async () => {
  runtime = new Miniflare(convertV4MiniflareOptions({ modules: true,
    script: 'export default { fetch() { return new Response("ok") } }',
    compatibilityDate: '2026-10-06', d1Databases: ['DB'] }));
  env = { DB: await runtime.getD1Database('DB'), EMAIL_QUEUE: { send: async () => {} },
    ADMIN_EMAIL: 'owner@example.com', EMAIL_FROM: 'sender@example.com',
    APP_BASE_URL: 'https://example.com', RESEND_API_KEY: 'test-only-key' } as unknown as CloudflareEnv;
  const dir = new URL('../../migrations/', import.meta.url);
  for (const file of readdirSync(dir).filter(f => f.endsWith('.sql')).sort()) {
    const sql = readFileSync(new URL(file, dir), 'utf8').replace(/^--.*$/gm, '');
    for (const statement of sql.split(/;\s*(?=(?:CREATE|INSERT|PRAGMA|DROP)\b|$)/).filter(s => s.trim()))
      await env.DB.prepare(statement.trim() + ';').run();
  }
}, 60_000);
afterAll(async () => { await runtime?.dispose(); });
beforeEach(async () => {
  await env.DB.batch(['email_outbox', 'admin_sessions', 'admin_magic_links', 'audit_log']
    .map(table => env.DB.prepare(`DELETE FROM ${table}`)));
});
async function loginJob() {
  await requestMagicLink(env, env.ADMIN_EMAIL!, now);
  const job = await first<{ id: string; payload: string }>(env.DB, "SELECT id,payload FROM email_outbox WHERE event_type = 'admin-login'");
  return { ...job!, token: /token=([a-f0-9]{64})/.exec(JSON.parse(job!.payload).text)![1] };
}
const row = (id: string) => first<{ status: string; attempts: number; payload: string; next_attempt_at: number; lease_token: string | null }>(
  env.DB, 'SELECT status,attempts,payload,next_attempt_at,lease_token FROM email_outbox WHERE id = ?', id);

it('claims one delivery lease when duplicate queue messages arrive concurrently', async () => {
  const job = await loginJob();
  let release!: (response: Response) => void;
  const pending = new Promise<Response>(resolve => { release = resolve; });
  const transport = vi.fn<typeof fetch>(() => pending);
  const firstDelivery = deliverOutbox(env, job.id, now, transport);
  await vi.waitFor(() => expect(transport).toHaveBeenCalledTimes(1));
  try {
    await deliverOutbox(env, job.id, now, transport);
    expect(transport).toHaveBeenCalledTimes(1);
    expect(await row(job.id)).toMatchObject({ status: 'sending', attempts: 1 });
  } finally { release(Response.json({ id: 'accepted' })); await firstDelivery; }
  expect(await row(job.id)).toMatchObject({ status: 'sent', attempts: 1, payload: '{}', lease_token: null });
});

it('recovers an expired lease without allowing the stale sender to overwrite the result', async () => {
  const job = await loginJob();
  let release!: (response: Response) => void;
  const transport = vi.fn<typeof fetch>(() => new Promise(resolve => { release = resolve; }));
  const stale = deliverOutbox(env, job.id, now, transport);
  await vi.waitFor(() => expect(transport).toHaveBeenCalledTimes(1));
  try {
    await deliverOutbox(env, job.id, now + 120_000, vi.fn<typeof fetch>().mockResolvedValue(Response.json({ id: 'recovered' })));
  } finally { release(new Response('', { status: 503 })); await stale; }
  expect(await first(env.DB, 'SELECT status,provider_message_id,attempts FROM email_outbox WHERE id = ?', job.id))
    .toEqual({ status: 'sent', provider_message_id: 'recovered', attempts: 2 });
});

it.each([408, 425, 429, 503])('retries provider HTTP %s only when the backoff becomes due', async status => {
  const job = await loginJob();
  const transport = vi.fn<typeof fetch>().mockResolvedValueOnce(new Response('', { status }))
    .mockResolvedValueOnce(Response.json({ id: 'accepted' }));
  await deliverOutbox(env, job.id, now, transport);
  expect(await row(job.id)).toMatchObject({ status: 'pending', attempts: 1, next_attempt_at: now + 60_000 });
  await deliverOutbox(env, job.id, now + 59_999, transport);
  expect(transport).toHaveBeenCalledTimes(1);
  await deliverOutbox(env, job.id, now + 60_000, transport);
  expect(await row(job.id)).toMatchObject({ status: 'sent', attempts: 2 });
});

it.each(['expired', 'used'])('redacts a %s login link without contacting the email provider', async state => {
  const job = await loginJob();
  if (state === 'used') await redeemMagicLink(env, job.token, now);
  const transport = vi.fn<typeof fetch>();
  await deliverOutbox(env, job.id, state === 'expired' ? now + 15 * 60_000 : now, transport);
  expect(transport).not.toHaveBeenCalled();
  expect(await row(job.id)).toMatchObject({ status: 'failed', payload: '{}', lease_token: null });
});

it('rejects a session exactly at expiry and after the configured owner changes', async () => {
  const job = await loginJob(), session = await redeemMagicLink(env, job.token, now);
  const request = new Request('https://example.com/api/admin/bookings', { headers: { cookie: sessionCookie(session.token) } });
  await expect(requireSession(env, request, false, session.expires - 1)).resolves.toMatchObject({ email: env.ADMIN_EMAIL });
  await expect(requireSession(env, request, false, session.expires)).rejects.toMatchObject({ code: 'unauthorized' });
  await expect(requireSession({ ...env, ADMIN_EMAIL: 'replacement@example.com' }, request, false, now))
    .rejects.toMatchObject({ code: 'unauthorized' });
});
