import { readFileSync, readdirSync } from 'node:fs';
import type { D1PreparedStatement, D1Result } from '@cloudflare/workers-types';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { handleApi } from '@/lib/cloudflare/api';
import { createD1Booking } from '@/lib/cloudflare/booking';
import { createAvailabilityBlock, createBookingGroup } from '@/lib/cloudflare/recurrence';
import { deliverOutbox } from '@/lib/cloudflare/outbox';
import { resendApiUrl } from '@/lib/cloudflare/security';
import { addLocalDays, localParts } from '@/lib/cloudflare/time';
import { first, query, type CloudflareEnv } from '@/lib/cloudflare/types';

// Public multi-appointment booking (several explicit times, one service, one
// booking group). The HTTP routes use the real clock, so dates are relative.
const customer = { name: 'Ryhmä Asiakas', email: 'ryhma@example.com', phone: '040 123 4567' };
const day = (offset: number) => addLocalDays(localParts(Date.now()).date, offset);
let mf: Miniflare, env: CloudflareEnv;
let turnstileCalls = 0;

beforeAll(async () => {
  mf = new Miniflare(convertV4MiniflareOptions({
    modules: true, script: 'export default { fetch() { return new Response("ok") } }',
    compatibilityDate: '2026-10-06', d1Databases: ['DB'], r2Buckets: ['MEDIA'],
  }));
  env = {
    DB: await mf.getD1Database('DB') as unknown as D1Database,
    MEDIA: await mf.getR2Bucket('MEDIA') as unknown as R2Bucket,
    EMAIL_QUEUE: { send: vi.fn(async () => {}) } as unknown as CloudflareEnv['EMAIL_QUEUE'],
    RESEND_API_KEY: 'test-secret', ADMIN_EMAIL: 'owner@example.com',
    EMAIL_FROM: 'UraDynamo <sender@example.com>', APP_BASE_URL: 'https://example.com',
    TURNSTILE_SECRET_KEY: 'turnstile-test-secret', RATE_LIMIT_SECRET: 'test-rate-secret',
  };
  const migrationDir = new URL('../../migrations/', import.meta.url);
  for (const file of readdirSync(migrationDir).filter(name => name.endsWith('.sql')).sort()) {
    const sql = readFileSync(new URL(file, migrationDir), 'utf8').replace(/^--.*$/gm, '');
    const statements = sql.split(/;\s*(?=(?:CREATE|INSERT|PRAGMA|DROP|ALTER)\b|$)/).filter(s => s.trim());
    for (const statement of statements) await env.DB.prepare(statement.trim() + ';').run();
  }
}, 60_000);
afterAll(async () => { await mf?.dispose(); });
beforeEach(async () => {
  env.EMAIL_QUEUE.send = vi.fn(async () => {});
  env.RESEND_API_KEY = 'test-secret';
  turnstileCalls = 0;
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input instanceof Request ? input.url : input));
    if (url.hostname === 'challenges.cloudflare.com') {
      turnstileCalls++;
      const { response } = JSON.parse(String(init?.body)) as { response: string };
      return Response.json({ success: response === 'ok-token', hostname: 'example.com', action: 'booking' });
    }
    throw new Error(`unexpected fetch ${url}`);
  }));
  await env.DB.batch(['booking_slot_locks', 'bookings', 'booking_groups', 'availability_blocks',
    'email_outbox', 'availability_exceptions', 'audit_log', 'rate_limits', 'availability_rules']
    .map(t => env.DB.prepare(`DELETE FROM ${t}`)));
  await env.DB.prepare('UPDATE booking_settings SET min_notice_minutes = 0,max_days_ahead = 120,slot_step_minutes = 30 WHERE id = 1').run();
  for (let weekday = 1; weekday <= 7; weekday++) {
    await env.DB.prepare('INSERT INTO availability_rules(id,weekday,start_time,end_time) VALUES(?,?,?,?)')
      .bind(crypto.randomUUID(), weekday, '09:00', '17:00').run();
  }
});
afterEach(() => { vi.unstubAllGlobals(); });

const call = (path: string, method = 'GET', body?: unknown) => handleApi(new Request(`https://example.com${path}`, {
  method, headers: { origin: 'https://example.com', 'Content-Type': 'application/json' },
  body: body ? JSON.stringify(body) : undefined,
}), env);
const slotsOf = (...pairs: [number, string][]) => pairs.map(([offset, time]) => ({ date: day(offset), time }));
const groupBody = (slots: { date: string; time: string }[], key = crypto.randomUUID()) => ({
  idempotencyKey: key, turnstileToken: 'ok-token', service: 'fysioterapia', ...customer, slots,
});
const count = async (sql: string, ...values: unknown[]) => (await first<{ n: number }>(env.DB, sql, ...values))!.n;
const withBatch = (batch: (statements: D1PreparedStatement[]) => Promise<D1Result[]>): CloudflareEnv => {
  // Availability also batches SELECTs. Inject the race only into the write
  // transaction, retaining real D1 reads and overlap enforcement.
  const writes = new WeakSet<D1PreparedStatement>();
  return { ...env, DB: {
    prepare(sql: string) {
      if (!/^INSERT INTO booking_groups\b/.test(sql)) return env.DB.prepare(sql);
      return { bind(...values: unknown[]) {
        const statement = env.DB.prepare(sql).bind(...values);
        writes.add(statement);
        return statement;
      } } as D1PreparedStatement;
    },
    batch(statements: D1PreparedStatement[]) {
      return statements.some(statement => writes.has(statement)) ? batch(statements) : env.DB.batch(statements);
    },
  } as D1Database };
};

describe('public pre-submit group check', () => {
  it('re-checks every selected slot without customer details and writes nothing', async () => {
    const slots = slotsOf([7, '12:00'], [14, '12:00'], [19, '15:00']);
    const res = await call('/api/booking/group/preview', 'POST', { service: 'fysioterapia', slots });
    expect(res.status).toBe(200);
    const preview = await res.json() as { occurrenceCount: number; conflicts: unknown[]; occurrences: { endTime: string }[] };
    expect(preview.occurrenceCount).toBe(3);
    expect(preview.conflicts).toEqual([]);
    expect(preview.occurrences.map(o => o.endTime)).toEqual(['13:00', '13:00', '16:00']);
    expect(await count('SELECT count(*) AS n FROM bookings')).toBe(0);
    expect(await count('SELECT count(*) AS n FROM booking_groups')).toBe(0);
  });
  it('identifies the exact slot that became unavailable', async () => {
    const slots = slotsOf([7, '12:00'], [14, '12:00']);
    await createD1Booking(env, { service: 'fysioterapia', date: slots[1].date, time: '12:00', name: 'Toinen', email: 't@example.com' }, crypto.randomUUID());
    const preview = await (await call('/api/booking/group/preview', 'POST', { service: 'fysioterapia', slots })).json() as { conflicts: unknown[] };
    expect(preview.conflicts).toEqual([{ date: slots[1].date, time: '12:00', reason: 'slot_taken' }]);
  });
  it('enforces the 20-slot cap and requires the browser origin', async () => {
    const tooMany = Array.from({ length: 21 }, (_, i) => ({ date: day(7 + i), time: '12:00' }));
    expect((await call('/api/booking/group/preview', 'POST', { service: 'fysioterapia', slots: tooMany })).status).toBe(422);
    const noOrigin = await handleApi(new Request('https://example.com/api/booking/group/preview', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ service: 'fysioterapia', slots: tooMany.slice(0, 2) }),
    }), env);
    expect(noOrigin.status).toBe(403);
  });
});

describe('public group creation', () => {
  it('allows simultaneous groups on different free times without a false conflict', async () => {
    const results = await Promise.all([
      call('/api/booking/group', 'POST', groupBody(slotsOf([7, '12:00'], [14, '12:00']))),
      call('/api/booking/group', 'POST', groupBody(slotsOf([8, '12:00'], [15, '12:00']))),
    ]);
    expect(results.map(result => result.status)).toEqual([201, 201]);
    expect(await count('SELECT count(*) AS n FROM booking_groups')).toBe(2);
    expect(await count('SELECT count(*) AS n FROM bookings')).toBe(4);
    expect(await count('SELECT count(*) AS n FROM email_outbox')).toBe(4);
  });

  it('revalidates once after a calendar revision race without duplicating rows or emails', async () => {
    const batch = vi.fn(env.DB.batch.bind(env.DB)).mockRejectedValueOnce(new Error('CALENDAR_CHANGED'));
    try {
      const input = { service: 'fysioterapia', ...customer, slots: slotsOf([7, '12:00'], [14, '12:00']) };
      const key = crypto.randomUUID();
      const result = await createBookingGroup(withBatch(batch), input, key);
      expect(result.replayed).toBe(false);
      expect(batch).toHaveBeenCalledTimes(2);
      expect(await count('SELECT count(*) AS n FROM bookings')).toBe(2);
      expect(await count('SELECT count(*) AS n FROM email_outbox')).toBe(2);
      expect((await createBookingGroup(env, input, key)).groupId).toBe(result.groupId);
      expect(await count('SELECT count(*) AS n FROM bookings')).toBe(2);
    } finally { batch.mockReset(); }
  });

  it('bounds calendar revision retries and leaves no partial booking', async () => {
    const batch = vi.fn(env.DB.batch.bind(env.DB)).mockRejectedValue(new Error('CALENDAR_CHANGED'));
    try {
      await expect(createBookingGroup(withBatch(batch), {
        service: 'fysioterapia', ...customer, slots: slotsOf([7, '12:00'], [14, '12:00']),
      }, crypto.randomUUID())).rejects.toMatchObject({ status: 409 });
      expect(batch).toHaveBeenCalledTimes(2);
      expect(await count('SELECT count(*) AS n FROM bookings')).toBe(0);
      expect(await count('SELECT count(*) AS n FROM email_outbox')).toBe(0);
    } finally { batch.mockReset(); }
  });

  it('rejects a slot closed by the administrator before the revision retry', async () => {
    const batch = vi.fn(env.DB.batch.bind(env.DB)).mockImplementationOnce(async () => {
      await env.DB.prepare("UPDATE availability_rules SET end_time = '10:00'").run();
      throw new Error('CALENDAR_CHANGED');
    });
    try {
      await expect(createBookingGroup(withBatch(batch), {
        service: 'fysioterapia', ...customer, slots: slotsOf([7, '12:00'], [14, '12:00']),
      }, crypto.randomUUID())).rejects.toMatchObject({ status: 409 });
      expect(batch).toHaveBeenCalledTimes(1);
      expect(await count('SELECT count(*) AS n FROM bookings')).toBe(0);
      expect(await count('SELECT count(*) AS n FROM email_outbox')).toBe(0);
    } finally { batch.mockReset(); }
  });

  it('books several dates as one group with one set of customer details', async () => {
    const slots = slotsOf([14, '12:00'], [7, '12:00'], [19, '15:00']);
    const res = await call('/api/booking/group', 'POST', groupBody(slots));
    expect(res.status).toBe(201);
    const result = await res.json() as { groupId: string; occurrences: { id: string; date: string; startTime: string; endTime: string }[] };
    expect(result.occurrences.map(o => o.date)).toEqual([day(7), day(14), day(19)]); // sorted
    const rows = await query<{ group_id: string; source: string; customer_email: string; status: string }>(env.DB,
      'SELECT group_id,source,customer_email,status FROM bookings');
    expect(rows).toHaveLength(3);
    expect(rows.every(r => r.group_id === result.groupId && r.source === 'web' && r.status === 'confirmed' && r.customer_email === customer.email)).toBe(true);
    const group = await first<{ occurrence_count: number; customer_name: string }>(env.DB, 'SELECT * FROM booking_groups WHERE id = ?', result.groupId);
    expect(group).toMatchObject({ occurrence_count: 3, customer_name: customer.name });
  });

  it('queues exactly one customer confirmation listing every appointment', async () => {
    const slots = slotsOf([7, '12:00'], [14, '12:00']);
    const { groupId } = await (await call('/api/booking/group', 'POST', groupBody(slots))).json() as { groupId: string };
    const jobs = await query<{ event_type: string; recipient: string; payload: string }>(env.DB,
      'SELECT event_type,recipient,payload FROM email_outbox WHERE entity_id = ? ORDER BY event_type', groupId);
    expect(jobs.map(j => [j.event_type, j.recipient])).toEqual([
      ['booking-group-admin', 'owner'], ['booking-group-confirmation', customer.email],
    ]);
    const mail = JSON.parse(jobs[1].payload) as { subject: string; text: string; html: string };
    expect(mail.subject).toBe('Varausvahvistus: Fysioterapia (2 aikaa)');
    for (const s of slots) {
      const [y, m, d] = s.date.split('-').map(Number);
      expect(mail.text).toContain(`${d}.${m}.${y} klo 12.00–13.00`);
      expect(mail.html).toContain(`${d}.${m}.${y} klo 12.00–13.00`);
    }
    expect(mail.text).toContain('Ajat (2)');
    expect(mail.text).toContain('Fysioterapia');
    expect(mail.text).toContain('24 tuntia'); // existing cancellation policy
    expect(mail.text).toContain('https://example.com/yhteystiedot');
    expect(env.EMAIL_QUEUE.send).toHaveBeenCalledTimes(2);
  });

  it('replays a retried request: same group, no second booking, email or challenge', async () => {
    const body = groupBody(slotsOf([7, '12:00'], [14, '12:00']));
    const first_ = await call('/api/booking/group', 'POST', body);
    const again = await call('/api/booking/group', 'POST', { ...body, turnstileToken: 'already-spent' });
    expect(first_.status).toBe(201);
    expect(again.status).toBe(200);
    const [a, b] = [await first_.json(), await again.json()] as { groupId: string; replayed: boolean }[];
    expect(b.groupId).toBe(a.groupId);
    expect(b.replayed).toBe(true);
    expect(turnstileCalls).toBe(1);
    expect(await count('SELECT count(*) AS n FROM bookings')).toBe(2);
    expect(await count('SELECT count(*) AS n FROM email_outbox')).toBe(2);
    // A different request under the same key is refused, never merged.
    const mismatch = await call('/api/booking/group', 'POST', { ...body, slots: slotsOf([8, '12:00'], [15, '12:00']) });
    expect(mismatch.status).toBe(409);
    expect(await count('SELECT count(*) AS n FROM bookings')).toBe(2);
  });

  it('creates nothing when one slot was taken after selection (all or nothing)', async () => {
    const slots = slotsOf([7, '12:00'], [14, '12:00'], [19, '15:00']);
    const preview = await (await call('/api/booking/group/preview', 'POST', { service: 'fysioterapia', slots })).json() as { conflicts: unknown[] };
    expect(preview.conflicts).toEqual([]);
    await createD1Booking(env, { service: 'fysioterapia', date: slots[1].date, time: '12:00', name: 'Nopeampi', email: 'n@example.com' }, crypto.randomUUID());
    const res = await call('/api/booking/group', 'POST', groupBody(slots));
    expect(res.status).toBe(409);
    const body = await res.json() as { error: string; details: { conflicts: { date: string; time: string }[] } };
    expect(body.error).toBe('group_conflict');
    expect(body.details.conflicts).toEqual([{ date: slots[1].date, time: '12:00', reason: 'slot_taken' }]);
    expect(await count('SELECT count(*) AS n FROM booking_groups')).toBe(0);
    expect(await count("SELECT count(*) AS n FROM bookings WHERE customer_email = ?", customer.email)).toBe(0);
    expect(await count("SELECT count(*) AS n FROM email_outbox WHERE event_type LIKE 'booking-group%'")).toBe(0);
  });

  it('refuses a blocked slot atomically', async () => {
    const slots = slotsOf([7, '12:00'], [14, '10:00']);
    await createAvailabilityBlock(env, { date: slots[1].date, start: '10:00', end: '10:30', reason: 'Koulutus' });
    const res = await call('/api/booking/group', 'POST', groupBody(slots));
    expect(res.status).toBe(409);
    const body = await res.json() as { details: { conflicts: { reason: string }[] } };
    expect(body.details.conflicts.map(c => c.reason)).toEqual(['blocked']);
    expect(await count('SELECT count(*) AS n FROM bookings')).toBe(0);
  });

  it('two customers racing for the same slot: exactly one wins, the loser books nothing', async () => {
    const shared = { date: day(9), time: '12:00' };
    const [a, b] = await Promise.all([
      call('/api/booking/group', 'POST', groupBody([shared, { date: day(10), time: '12:00' }])),
      call('/api/booking/group', 'POST', { ...groupBody([shared, { date: day(11), time: '12:00' }]), email: 'toinen@example.com' }),
    ]);
    expect([a.status, b.status].sort()).toEqual([201, 409]);
    expect(await count('SELECT count(*) AS n FROM bookings WHERE booking_date = ?', shared.date)).toBe(1);
    expect(await count('SELECT count(*) AS n FROM booking_groups')).toBe(1);
    expect(await count('SELECT count(*) AS n FROM bookings')).toBe(2); // only the winner's two
  });

  it('a group cannot double-book one of its own times or overlap itself', async () => {
    const dup = await call('/api/booking/group', 'POST', groupBody(slotsOf([7, '12:00'], [7, '12:00'])));
    expect(dup.status).toBe(409);
    const overlap = await call('/api/booking/group', 'POST', groupBody(slotsOf([7, '12:00'], [7, '12:30'])));
    expect(overlap.status).toBe(409);
    expect(await count('SELECT count(*) AS n FROM bookings')).toBe(0);
  });

  it('keeps the public gates: Turnstile, email configuration and the 20-slot cap', async () => {
    const slots = slotsOf([7, '12:00'], [14, '12:00']);
    expect((await call('/api/booking/group', 'POST', { ...groupBody(slots), turnstileToken: 'bad' })).status).toBe(403);
    const tooMany = Array.from({ length: 21 }, (_, i) => ({ date: day(7 + i), time: '12:00' }));
    expect((await call('/api/booking/group', 'POST', groupBody(tooMany))).status).toBe(422);
    env.RESEND_API_KEY = '';
    expect((await call('/api/booking/group', 'POST', groupBody(slots))).status).toBe(503);
    expect(await count('SELECT count(*) AS n FROM bookings')).toBe(0);
  });

  it('Turnstile is required for single and group bookings: missing or invalid tokens create nothing', async () => {
    const single = (turnstileToken?: string) => call('/api/booking', 'POST', {
      idempotencyKey: crypto.randomUUID(), service: 'fysioterapia', date: day(7), time: '12:00', ...customer,
      ...(turnstileToken === undefined ? {} : { turnstileToken }),
    });
    for (const token of [undefined, '', 'bad']) {
      expect((await single(token)).status, `single booking, token ${JSON.stringify(token)}`).toBe(403);
      const { turnstileToken: _omit, ...withoutToken } = groupBody(slotsOf([7, '12:00'], [14, '12:00']));
      void _omit;
      const group = await call('/api/booking/group', 'POST', token === undefined ? withoutToken : { ...withoutToken, turnstileToken: token });
      expect(group.status, `group booking, token ${JSON.stringify(token)}`).toBe(403);
    }
    expect(await count('SELECT count(*) AS n FROM bookings')).toBe(0);
    expect(await count('SELECT count(*) AS n FROM email_outbox')).toBe(0);
    expect((await single('ok-token')).status).toBe(201);
    expect(await count('SELECT count(*) AS n FROM bookings')).toBe(1);
  });

  it('status lookup resolves a group after a reload, not_found before', async () => {
    const key = crypto.randomUUID();
    expect(await (await call(`/api/booking/group/status?key=${key}`)).json()).toEqual({ status: 'not_found' });
    const created = await (await call('/api/booking/group', 'POST', groupBody(slotsOf([7, '12:00'], [14, '12:00']), key))).json() as { groupId: string };
    const status = await (await call(`/api/booking/group/status?key=${key}`)).json() as { status: string; group: { groupId: string; occurrences: unknown[] } };
    expect(status.status).toBe('active');
    expect(status.group.groupId).toBe(created.groupId);
    expect(status.group.occurrences).toHaveLength(2);
  });
});

describe('email delivery never affects the booking', () => {
  it('queue failure after commit keeps the booking; delivery retry sends once, never rebooks', async () => {
    env.EMAIL_QUEUE.send = vi.fn(async () => { throw new Error('queue down'); });
    const body = groupBody(slotsOf([7, '12:00'], [14, '12:00']));
    const res = await call('/api/booking/group', 'POST', body);
    expect(res.status).toBe(201);
    const { groupId } = await res.json() as { groupId: string };
    expect(await count('SELECT count(*) AS n FROM bookings WHERE group_id = ?', groupId)).toBe(2);
    const job = (await first<{ id: string }>(env.DB, "SELECT id FROM email_outbox WHERE event_type = 'booking-group-confirmation'"))!;

    // Provider outage: the job stays retryable, the booking is untouched.
    const t0 = Date.now();
    await deliverOutbox(env, job.id, t0, vi.fn(async () => new Response('down', { status: 503 })) as unknown as typeof fetch);
    expect(await first(env.DB, 'SELECT status,last_error FROM email_outbox WHERE id = ?', job.id))
      .toMatchObject({ status: 'pending', last_error: 'resend_http_503' });
    expect(await count("SELECT count(*) AS n FROM bookings WHERE group_id = ? AND status = 'confirmed'", groupId)).toBe(2);

    // Retry: one provider call with a stable idempotency key, then sent.
    const sent: Request[] = [];
    const ok = vi.fn(async (url: string, init: RequestInit) => { sent.push(new Request(url, init)); return Response.json({ id: 'msg-1' }); });
    await deliverOutbox(env, job.id, t0 + 61 * 60_000, ok as unknown as typeof fetch);
    await deliverOutbox(env, job.id, t0 + 62 * 60_000, ok as unknown as typeof fetch); // duplicate queue message
    expect(sent).toHaveLength(1);
    expect(sent[0].headers.get('Idempotency-Key')).toBe(`booking-group-confirmation/${groupId}`);
    expect(await first(env.DB, 'SELECT status FROM email_outbox WHERE id = ?', job.id)).toMatchObject({ status: 'sent' });

    // The customer's retried POST still returns the same group, no new rows.
    expect((await call('/api/booking/group', 'POST', body)).status).toBe(200);
    expect(await count('SELECT count(*) AS n FROM bookings')).toBe(2);
    expect(await count('SELECT count(*) AS n FROM email_outbox')).toBe(2);
  });

  it('the email API mock override only applies to a local site', () => {
    const base = { ...env, RESEND_API_URL: 'http://127.0.0.1:9999/emails' };
    expect(resendApiUrl({ ...base, APP_BASE_URL: 'https://uradynamo.fi' })).toBe('https://api.resend.com/emails');
    expect(resendApiUrl({ ...base, APP_BASE_URL: 'http://127.0.0.1:8799' })).toBe('http://127.0.0.1:9999/emails');
    expect(resendApiUrl({ ...base, APP_BASE_URL: 'http://127.0.0.1:8799', RESEND_API_URL: 'https://evil.example/x' })).toBe('https://api.resend.com/emails');
  });
});
