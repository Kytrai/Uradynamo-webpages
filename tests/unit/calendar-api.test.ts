import { readFileSync, readdirSync } from 'node:fs';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createD1Booking } from '@/lib/cloudflare/booking';
import {
  blockSeriesDetail, calendarRange, cancelRecurringBlock, createBookingSeries, previewBlockSeries,
  previewBookingGroup, previewBookingSeries,
} from '@/lib/cloudflare/recurrence';
import { listContacts } from '@/lib/cloudflare/contact';
import { handleApi } from '@/lib/cloudflare/api';
import { redeemMagicLink, requestMagicLink, sessionCookie } from '@/lib/cloudflare/auth';
import { first, type CloudflareEnv } from '@/lib/cloudflare/types';

const now = Date.parse('2026-10-06T06:00:00Z');

// Fixtures are fixed dates around `now`, but sessions and the cancel/delete
// cut-offs read the real clock (Date.now()). Pin Date to `now` (still ticking)
// so the suite does not start failing as the calendar passes the fixture dates.
beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'], shouldAdvanceTime: true }); vi.setSystemTime(now); });
afterEach(() => { vi.useRealTimers(); });
const serviceId = '10000000-0000-4000-8000-000000000001';
const customer = { name: 'Test Person', email: 'customer@example.com' };
let mf: Miniflare, env: CloudflareEnv;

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
  await env.DB.batch(['booking_series_exceptions', 'availability_block_exceptions', 'booking_slot_locks', 'bookings',
    'booking_series', 'booking_groups', 'availability_blocks', 'availability_block_series',
    'email_outbox', 'contact_requests', 'availability_rules', 'availability_exceptions',
    'admin_sessions', 'admin_magic_links', 'content_entries', 'content_revisions', 'media', 'audit_log', 'rate_limits', 'services']
    .map(t => env.DB.prepare(`DELETE FROM ${t}`)));
  await env.DB.prepare('UPDATE booking_settings SET min_notice_minutes = 0,max_days_ahead = 120,slot_step_minutes = 30 WHERE id = 1').run();
  await env.DB.prepare('INSERT INTO services(id,slug,name,duration_minutes,created_at,updated_at) VALUES(?,?,?,?,?,?)')
    .bind(serviceId, 'fysioterapia', 'Fysioterapia', 60, now, now).run();
  for (let day = 1; day <= 7; day++) {
    await env.DB.prepare('INSERT INTO availability_rules(id,weekday,start_time,end_time) VALUES(?,?,?,?)')
      .bind(crypto.randomUUID(), day, '09:00', '17:00').run();
  }
});

const seriesBody = (overrides = {}) => ({
  service: 'fysioterapia', ...customer,
  startDate: '2026-10-15', time: '12:00', intervalWeeks: 1, weekdays: [4], endDate: '2026-12-17', ...overrides,
});

describe('preview endpoints (authoritative, write nothing)', () => {
  it('previews the physio series with exact dates and no conflicts', async () => {
    const preview = await previewBookingSeries(env, seriesBody(), now);
    expect(preview.occurrenceCount).toBe(10);
    expect(preview.tooMany).toBe(false);
    expect(preview.conflicts).toEqual([]);
    expect(preview.occurrences[0]).toEqual({ date: '2026-10-15', startTime: '12:00', endTime: '13:00' });
    expect(preview.occurrences[9].date).toBe('2026-12-17');
    expect(await first<{ n: number }>(env.DB, 'SELECT count(*) AS n FROM bookings')).toMatchObject({ n: 0 });
    expect(await first<{ n: number }>(env.DB, 'SELECT count(*) AS n FROM booking_series')).toMatchObject({ n: 0 });
  });
  it('preview matches creation occurrence-for-occurrence', async () => {
    const preview = await previewBookingSeries(env, seriesBody(), now);
    const created = await createBookingSeries(env, seriesBody(), crypto.randomUUID(), 'admin', now);
    expect(created.occurrences.map(o => `${o.date} ${o.startTime}–${o.endTime}`))
      .toEqual(preview.occurrences.map(o => `${o.date} ${o.startTime}–${o.endTime}`));
  });
  it('previews conflicts with backend reasons and writes nothing', async () => {
    await createD1Booking(env, { service: 'fysioterapia', date: '2026-10-22', time: '12:00', ...customer }, crypto.randomUUID(), 'admin', now);
    const preview = await previewBookingSeries(env, seriesBody(), now);
    expect(preview.conflicts).toEqual([{ date: '2026-10-22', time: '12:00', reason: 'slot_taken' }]);
    expect(await first<{ n: number }>(env.DB, 'SELECT count(*) AS n FROM booking_series')).toMatchObject({ n: 0 });
  });
  it('flags horizon conflicts instead of hiding them', async () => {
    await env.DB.prepare('UPDATE booking_settings SET max_days_ahead = 10 WHERE id = 1').run();
    const preview = await previewBookingSeries(env, seriesBody(), now);
    expect(preview.conflicts.length).toBeGreaterThan(0);
    expect(preview.conflicts.every(c => c.reason === 'beyond_horizon')).toBe(true);
  });
  it('flags over-long series without checking each slot', async () => {
    const preview = await previewBookingSeries(env, seriesBody({ endDate: '2028-12-31' }), now);
    expect(preview.tooMany).toBe(true);
    expect(preview.occurrenceCount).toBeGreaterThan(40);
  });
  it('previews a multi-slot group identically to creation', async () => {
    const body = {
      service: 'fysioterapia', ...customer,
      slots: [{ date: '2026-10-13', time: '09:00' }, { date: '2026-10-14', time: '10:00' }],
    };
    const preview = await previewBookingGroup(env, body, now);
    expect(preview.occurrenceCount).toBe(2);
    expect(preview.conflicts).toEqual([]);
    expect(preview.occurrences[0]).toEqual({ date: '2026-10-13', startTime: '09:00', endTime: '10:00' });
  });
  it('previews a recurring block with dates and booking conflicts', async () => {
    await createD1Booking(env, { service: 'fysioterapia', date: '2026-10-14', time: '12:00', ...customer }, crypto.randomUUID(), 'admin', now);
    const preview = await previewBlockSeries(env, {
      weekdays: [3], start: '12:00', end: '12:30', validFrom: '2026-10-12', validUntil: '2026-10-30', reason: 'Lounas',
    });
    expect(preview.totalCount).toBe(3);
    expect(preview.dates).toEqual(['2026-10-14', '2026-10-21', '2026-10-28']);
    expect(preview.conflictTotal).toBe(1);
    expect(preview.conflicts[0]).toMatchObject({ date: '2026-10-14', time: '12:00' });
  });
  it('marks open-ended block previews across DST without inventing a total', async () => {
    // Window crosses the 25 Oct 2026 autumn fallback.
    const preview = await previewBlockSeries(env, {
      weekdays: [7], start: '12:00', end: '12:30', validFrom: '2026-10-18', reason: 'Lounas',
    });
    expect(preview.openEnded).toBe(true);
    expect(preview.totalCount).toBeGreaterThan(50);
    expect(preview.dates).toContain('2026-10-25');
    expect(preview.capped).toBe(false); // 53 Sundays fit under the display cap
  });
});

describe('calendar range data', () => {
  it('returns bookings, blocks, expanded instances and closed days', async () => {
    await createD1Booking(env, { service: 'fysioterapia', date: '2026-10-13', time: '09:00', ...customer }, crypto.randomUUID(), 'admin', now);
    const cancelled = await createD1Booking(env, { service: 'fysioterapia', date: '2026-10-13', time: '11:00', ...customer }, crypto.randomUUID(), 'admin', now);
    await env.DB.prepare("UPDATE bookings SET status = 'cancelled',cancelled_at = ? WHERE id = ?").bind(now, cancelled.booking.id).run();
    const { createRecurringBlock, createAvailabilityBlock } = await import('@/lib/cloudflare/recurrence');
    await createAvailabilityBlock(env, { date: '2026-10-13', start: '12:00', end: '12:30', reason: 'Lounas' }, now);
    await createRecurringBlock(env, { weekdays: [2], start: '15:00', end: '15:30', validFrom: '2026-10-01', validUntil: '2026-10-31', reason: 'Opetus' }, now);
    await env.DB.prepare("INSERT INTO availability_exceptions(id,date,kind,reason) VALUES(?,'2026-10-14','closed','Loma')").bind(crypto.randomUUID()).run();
    const range = await calendarRange(env.DB, '2026-10-12', '2026-10-15');
    expect(range.bookings).toHaveLength(2); // cancelled included, visibly marked
    expect(range.bookings.find(b => b.id === cancelled.booking.id)?.status).toBe('cancelled');
    expect(range.oneOffBlocks).toHaveLength(1);
    // Recurring instance expanded server-side for each matching date in range.
    expect(range.blockInstances.map(i => i.date)).toEqual(['2026-10-13']);
    expect(range.availabilityExceptions.map(e => e.date)).toContain('2026-10-14');
  });
  it('rejects invalid or unbounded ranges', async () => {
    await expect(calendarRange(env.DB, '2026-10-15', '2026-10-12')).rejects.toMatchObject({ code: 'validation' });
    await expect(calendarRange(env.DB, '2026-01-01', '2027-12-31')).rejects.toMatchObject({ code: 'validation' });
  });
  it('exposes block series detail for exact cancel scope', async () => {
    const { createRecurringBlock } = await import('@/lib/cloudflare/recurrence');
    const { id } = await createRecurringBlock(env, { weekdays: [2], start: '15:00', end: '15:30', validFrom: '2026-10-01', validUntil: '2026-12-31', reason: 'Opetus' }, now);
    const detail = await blockSeriesDetail(env.DB, id, '2026-10-06');
    expect((detail.series as { reason: string }).reason).toBe('Opetus');
    await cancelRecurringBlock(env, id, now);
    await expect(blockSeriesDetail(env.DB, id, '2026-10-06')).resolves.toBeTruthy(); // row kept as history
  });
});

describe('contacts and one-off block deletion', () => {
  it('lists recent contact requests for the admin handoff', async () => {
    const { createContact } = await import('@/lib/cloudflare/contact');
    await createContact(env, { name: 'A Asiakas', email: 'a@example.com', message: 'Haluaisin torstaisin klo 12' }, crypto.randomUUID(), now);
    const contacts = await listContacts(env.DB, 50);
    expect(contacts).toHaveLength(1);
    expect(contacts[0]).toMatchObject({ name: 'A Asiakas', email: 'a@example.com' });
  });
  it('serves one contact only behind a valid admin session (handoff without PII in the URL)', async () => {
    const { createContact } = await import('@/lib/cloudflare/contact');
    await createContact(env, { name: 'Maija Meikäläinen', email: 'maija@example.com', phone: '040 1234567', message: 'Torstaisin klo 12' }, crypto.randomUUID(), now);
    const { id } = (await listContacts(env.DB, 1))[0];
    const anon = (headers: Record<string, string> = {}) => handleApi(new Request(`https://example.com/api/admin/contacts/${id}`, { headers }), env);
    // No session, forged session, and a cross-site request without a session: refused, no PII in the body.
    for (const res of [await anon(), await anon({ cookie: sessionCookie('a'.repeat(64)) }), await anon({ origin: 'https://evil.example' })]) {
      expect(res.status).toBe(401);
      expect(await res.text()).not.toContain('maija');
    }
    await requestMagicLink(env, env.ADMIN_EMAIL!, now);
    const row = await first<{ payload: string }>(env.DB, "SELECT payload FROM email_outbox WHERE event_type = 'admin-login' ORDER BY rowid DESC LIMIT 1");
    const session = await redeemMagicLink(env, /token=([a-f0-9]{64})/.exec(JSON.parse(row!.payload).text)![1], now);
    await env.DB.prepare('UPDATE admin_sessions SET expires_at = ?').bind(Date.now() + 3600000).run();
    const authed = (path: string) => handleApi(new Request(`https://example.com${path}`, { headers: { cookie: sessionCookie(session.token) } }), env);
    const ok = await authed(`/api/admin/contacts/${id}`);
    expect(ok.status).toBe(200);
    expect(ok.headers.get('cache-control')).toBe('no-store');
    expect(await ok.json()).toMatchObject({ contact: { id, name: 'Maija Meikäläinen', email: 'maija@example.com', phone: '040 1234567' } });
    expect((await authed(`/api/admin/contacts/${crypto.randomUUID()}`)).status).toBe(404);
    expect((await authed('/api/admin/contacts/not-a-uuid')).status).toBe(422);
    // Expired session is refused again.
    await env.DB.prepare('UPDATE admin_sessions SET expires_at = ?').bind(Date.now() - 1000).run();
    expect((await authed(`/api/admin/contacts/${id}`)).status).toBe(401);
  });
  it('deletes a one-off block over HTTP and frees the slot', async () => {
    await requestMagicLink(env, env.ADMIN_EMAIL!, now);
    const row = await first<{ payload: string }>(env.DB, "SELECT payload FROM email_outbox WHERE event_type = 'admin-login' ORDER BY rowid DESC LIMIT 1");
    const token = /token=([a-f0-9]{64})/.exec(JSON.parse(row!.payload).text)![1];
    const session = await redeemMagicLink(env, token, now);
    await env.DB.prepare('UPDATE admin_sessions SET expires_at = ?').bind(Date.now() + 3600000).run();
    const call = (path: string, method = 'GET', body?: unknown) => handleApi(new Request(`https://example.com${path}`, {
      method, headers: {
        origin: 'https://example.com', 'Content-Type': 'application/json',
        cookie: sessionCookie(session.token), 'x-csrf-token': session.csrf,
      }, body: body ? JSON.stringify(body) : undefined,
    }), env);
    const created = await (await call('/api/admin/availability-blocks', 'POST', { date: '2026-10-13', start: '12:00', end: '12:30', reason: 'Lounas' })).json() as { id: string };
    // Tuesday 13 Oct 12:00 is blocked; the Thursday series never touches it.
    const tuesdays = { startDate: '2026-10-13', weekdays: [2], occurrences: 2 };
    const preview = await (await call('/api/admin/booking-series/preview', 'POST', seriesBody(tuesdays))).json() as {
      conflicts: { reason: string }[];
    };
    expect(preview.conflicts.map(c => c.reason)).toContain('blocked');
    expect((await call(`/api/admin/availability-blocks/${created.id}`, 'DELETE')).status).toBe(200);
    const after = await (await call('/api/admin/booking-series/preview', 'POST', seriesBody(tuesdays))).json() as {
      conflicts: unknown[];
    };
    expect(after.conflicts).toEqual([]);
    expect((await call('/api/admin/calendar?from=2026-10-13&to=2026-10-13')).status).toBe(200);
    expect((await call('/api/admin/contacts?limit=10')).status).toBe(200);
  });
});
