import { readFileSync, readdirSync } from 'node:fs';
import type { D1PreparedStatement, D1Result } from '@cloudflare/workers-types';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createD1Booking, availableTimes, availabilityRange } from '@/lib/cloudflare/booking';
import {
  cancelSeries, createAvailabilityBlock, createBookingGroup, createBookingSeries, createRecurringBlock,
  expandRecurrence, skipRecurringBlockDate, cancelRecurringBlock, seriesDetail,
} from '@/lib/cloudflare/recurrence';
import { redeemMagicLink, requestMagicLink, sessionCookie } from '@/lib/cloudflare/auth';
import { handleApi } from '@/lib/cloudflare/api';
import { first, query, type CloudflareEnv } from '@/lib/cloudflare/types';

const now = Date.parse('2026-10-06T06:00:00Z');

// Fixtures are fixed dates around `now`, but sessions and the cancel/delete
// cut-offs read the real clock (Date.now()). Pin Date to `now` (still ticking)
// so the suite does not start failing as the calendar passes the fixture dates.
beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'], shouldAdvanceTime: true }); vi.setSystemTime(now); });
afterEach(() => { vi.useRealTimers(); });
const serviceId = '10000000-0000-4000-8000-000000000001';
const customer = { name: 'Test Person', email: 'customer@example.com' };
let mf: Miniflare, env: CloudflareEnv;

const count = async (table: string, where = '') =>
  (await first<{ n: number }>(env.DB, `SELECT count(*) AS n FROM ${table} ${where}`))!.n;
const bookingsForSeries = (id: string) =>
  query<{ booking_date: string; status: string }>(env.DB,
    'SELECT booking_date,status FROM bookings WHERE series_id = ? ORDER BY booking_date', id);
const withBatch = (batch: (statements: D1PreparedStatement[]) => Promise<D1Result[]>): CloudflareEnv => {
  const writes = new WeakSet<D1PreparedStatement>();
  return { ...env, DB: {
    prepare(sql: string) {
      if (!/^INSERT INTO booking_series\b/.test(sql)) return env.DB.prepare(sql);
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

const seriesInput = (overrides = {}) => ({
  service: 'fysioterapia', ...customer,
  startDate: '2026-10-15', time: '12:00', intervalWeeks: 1, weekdays: [4], endDate: '2026-12-17',
  ...overrides,
});

describe('recurrence expansion', () => {
  it('expands weekly Thursdays 15 Oct – 17 Dec into 10 Thursdays', () => {
    const dates = expandRecurrence('2026-10-15', [4], 1, '2026-12-17');
    expect(dates).toHaveLength(10);
    expect(dates[0]).toBe('2026-10-15');
    expect(dates[9]).toBe('2026-12-17');
    expect(new Set(dates).size).toBe(10);
  });
  it('supports every N weeks', () => {
    expect(expandRecurrence('2026-10-15', [4], 2, '2026-12-17'))
      .toEqual(['2026-10-15', '2026-10-29', '2026-11-12', '2026-11-26', '2026-12-10']);
  });
  it('supports selected weekdays', () => {
    expect(expandRecurrence('2026-10-12', [1, 3], 1, '2026-10-21'))
      .toEqual(['2026-10-12', '2026-10-14', '2026-10-19', '2026-10-21']);
  });
  it('supports a fixed occurrence count', () => {
    expect(expandRecurrence('2026-10-15', [4], 1, undefined, 3))
      .toEqual(['2026-10-15', '2026-10-22', '2026-10-29']);
  });
  it('starts late when startDate itself is not a selected weekday', () => {
    expect(expandRecurrence('2026-10-13', [4], 1, '2026-10-29'))
      .toEqual(['2026-10-15', '2026-10-22', '2026-10-29']);
  });
});

describe('recurring series creation', () => {
  it('allows simultaneous non-overlapping series through real D1 revision guards', async () => {
    const results = await Promise.all([
      createBookingSeries(env, seriesInput({ endDate: '2026-10-22', time: '12:00' }), crypto.randomUUID(), 'admin', now),
      createBookingSeries(env, seriesInput({ endDate: '2026-10-22', time: '14:00' }), crypto.randomUUID(), 'admin', now),
    ]);
    expect(results).toHaveLength(2);
    expect(await count('booking_series')).toBe(2);
    expect(await count('bookings')).toBe(4);
    expect(await count('email_outbox')).toBe(4);
  });

  it('revalidates after a revision race and commits only one series and email pair', async () => {
    const batch = vi.fn(env.DB.batch.bind(env.DB)).mockRejectedValueOnce(new Error('CALENDAR_CHANGED'));
    try {
      const input = seriesInput({ endDate: '2026-10-22' });
      const key = crypto.randomUUID();
      const result = await createBookingSeries(withBatch(batch), input, key, 'admin', now);
      expect(batch).toHaveBeenCalledTimes(2);
      expect(await count('booking_series')).toBe(1);
      expect(await count('bookings')).toBe(2);
      expect(await count('email_outbox')).toBe(2);
      expect((await createBookingSeries(env, input, key, 'admin', now)).seriesId).toBe(result.seriesId);
      expect(await count('bookings')).toBe(2);
    } finally { batch.mockReset(); }
  });

  it('stops after a second revision race without committing a partial series', async () => {
    const batch = vi.fn(env.DB.batch.bind(env.DB)).mockRejectedValue(new Error('CALENDAR_CHANGED'));
    try {
      await expect(createBookingSeries(withBatch(batch), seriesInput({ endDate: '2026-10-22' }), crypto.randomUUID(), 'admin', now))
        .rejects.toMatchObject({ status: 409 });
      expect(batch).toHaveBeenCalledTimes(2);
      expect(await count('booking_series')).toBe(0);
      expect(await count('bookings')).toBe(0);
      expect(await count('email_outbox')).toBe(0);
    } finally { batch.mockReset(); }
  });

  it('creates the physio series with one row per occurrence, locks and two emails', async () => {
    const result = await createBookingSeries(env, seriesInput(), crypto.randomUUID(), 'admin', now);
    expect(result.replayed).toBe(false);
    expect(result.occurrences).toHaveLength(10);
    expect(await count('booking_series')).toBe(1);
    expect(await count('bookings')).toBe(10);
    expect(await count('booking_slot_locks')).toBe(10 * 60);
    expect(await count('email_outbox')).toBe(2);
    const rows = await bookingsForSeries(result.seriesId);
    expect(rows.every(r => r.status === 'confirmed')).toBe(true);
    expect(rows.map(r => r.booking_date)).toEqual(result.occurrences.map(o => o.date));
  });
  it('replays the same key and rejects changed content', async () => {
    const key = crypto.randomUUID();
    const a = await createBookingSeries(env, seriesInput(), key, 'admin', now);
    const b = await createBookingSeries(env, seriesInput(), key, 'admin', now);
    expect(b.replayed).toBe(true);
    expect(b.seriesId).toBe(a.seriesId);
    expect(await count('bookings')).toBe(10);
    await expect(createBookingSeries(env, seriesInput({ time: '13:00' }), key, 'admin', now))
      .rejects.toMatchObject({ code: 'idempotency_mismatch' });
  });
  it('detects conflicts up front, reports them structurally and creates nothing', async () => {
    await createD1Booking(env, { service: 'fysioterapia', date: '2026-10-22', time: '12:00', ...customer }, crypto.randomUUID(), 'admin', now);
    const before = await count('bookings');
    const error = await createBookingSeries(env, seriesInput(), crypto.randomUUID(), 'admin', now).catch(e => e);
    expect(error.code).toBe('series_conflict');
    expect(error.details.conflicts).toEqual([{ date: '2026-10-22', time: '12:00', reason: 'slot_taken' }]);
    expect(error.details.occurrenceCount).toBe(10);
    expect(await count('bookings')).toBe(before);
    expect(await count('booking_series')).toBe(0);
    expect(await count('email_outbox')).toBe(2); // only the single booking's emails
  });
  it('creates exactly one series under concurrent attempts', async () => {
    const outcomes = await Promise.allSettled(
      Array.from({ length: 5 }, () => createBookingSeries(env, seriesInput(), crypto.randomUUID(), 'admin', now)));
    expect(outcomes.filter(r => r.status === 'fulfilled')).toHaveLength(1);
    expect(await count('booking_series')).toBe(1);
    expect(await count('bookings')).toBe(10);
  }, 30_000);
  it('rejects a series that needs more occurrences than one transaction allows', async () => {
    await expect(createBookingSeries(env, seriesInput({ endDate: '2028-12-31' }), crypto.randomUUID(), 'admin', now))
      .rejects.toMatchObject({ code: 'too_many_occurrences' });
    expect(await count('bookings')).toBe(0);
  });
  it('reports DST-ambiguous times as conflicts instead of skipping silently', async () => {
    // 03:30 on the autumn fallback Sunday occurs twice and is rejected.
    const error = await createBookingSeries(env,
      seriesInput({ startDate: '2026-10-25', time: '03:30', weekdays: [7], occurrences: 2 }), crypto.randomUUID(), 'admin', now).catch(e => e);
    expect(error.code).toBe('series_conflict');
    expect(error.details.conflicts[0].reason).toBe('invalid_time');
    expect(await count('bookings')).toBe(0);
  });
});

describe('multi-appointment groups', () => {
  const groupInput = (slots: { date: string; time: string }[]) => ({ service: 'fysioterapia', ...customer, slots });
  it('books several explicit times atomically as one request', async () => {
    const result = await createBookingGroup(env, groupInput([
      { date: '2026-10-13', time: '09:00' }, { date: '2026-10-14', time: '10:00' }, { date: '2026-10-15', time: '11:00' },
    ]), crypto.randomUUID(), 'admin', now);
    expect(result.occurrences).toHaveLength(3);
    expect(await count('booking_groups')).toBe(1);
    expect(await count('bookings')).toBe(3);
    expect(await count('booking_slot_locks')).toBe(3 * 60);
  });
  it('fails atomically when any slot conflicts, with structured details', async () => {
    await createD1Booking(env, { service: 'fysioterapia', date: '2026-10-14', time: '10:00', ...customer }, crypto.randomUUID(), 'admin', now);
    const error = await createBookingGroup(env, groupInput([
      { date: '2026-10-13', time: '09:00' }, { date: '2026-10-14', time: '10:00' },
    ]), crypto.randomUUID(), 'admin', now).catch(e => e);
    expect(error.code).toBe('group_conflict');
    expect(error.details.conflicts).toEqual([{ date: '2026-10-14', time: '10:00', reason: 'slot_taken' }]);
    expect(await count('booking_groups')).toBe(0);
    expect(await count('bookings')).toBe(1);
  });
  it('rejects slots within one request that overlap each other', async () => {
    const error = await createBookingGroup(env, groupInput([
      { date: '2026-10-13', time: '09:00' }, { date: '2026-10-13', time: '09:30' },
    ]), crypto.randomUUID(), 'admin', now).catch(e => e);
    expect(error.code).toBe('group_conflict');
    expect(error.details.conflicts[0].reason).toBe('overlap_in_request');
    expect(await count('bookings')).toBe(0);
  });
});

describe('safe series cancellation', () => {
  it('cancels a single occurrence and keeps history', async () => {
    const { seriesId } = await createBookingSeries(env, seriesInput(), crypto.randomUUID(), 'admin', now);
    const result = await cancelSeries(env, seriesId, { mode: 'single', date: '2026-10-22' }, 'owner', now);
    expect(result.cancelled).toHaveLength(1);
    const rows = await bookingsForSeries(seriesId);
    expect(rows).toHaveLength(10); // history preserved, nothing deleted
    expect(rows.find(r => r.booking_date === '2026-10-22')?.status).toBe('cancelled');
    expect(await count('booking_slot_locks')).toBe(9 * 60); // locks released, rows kept
    expect(await count('booking_series_exceptions')).toBe(1);
    // The freed slot is bookable again.
    await createD1Booking(env, { service: 'fysioterapia', date: '2026-10-22', time: '12:00', ...customer }, crypto.randomUUID(), 'admin', now);
  });
  it('cancels this and future occurrences and truncates the series', async () => {
    const { seriesId } = await createBookingSeries(env, seriesInput(), crypto.randomUUID(), 'admin', now);
    const result = await cancelSeries(env, seriesId, { mode: 'future', date: '2026-11-12' }, 'owner', now);
    expect(result.cancelled.map(c => c.date)).toEqual(['2026-11-12', '2026-11-19', '2026-11-26', '2026-12-03', '2026-12-10', '2026-12-17']);
    expect(await count('bookings', `WHERE series_id = '${seriesId}' AND status = 'confirmed'`)).toBe(4);
    expect(await first<{ recurrence_end_date: string }>(env.DB, 'SELECT recurrence_end_date FROM booking_series WHERE id = ?', seriesId))
      .toMatchObject({ recurrence_end_date: '2026-11-11' });
    expect((await availableTimes(env.DB, serviceId, '2026-11-12', now)).times).toContain('12:00');
  });
  it('cancels the entire series but preserves past occurrences as history', async () => {
    const { seriesId } = await createBookingSeries(env, seriesInput({ startDate: '2026-10-07', weekdays: [3, 4], endDate: '2026-10-22' }), crypto.randomUUID(), 'admin', now);
    // Occurrences: 2026-10-07/08/14/15/21/22. Let the first two pass.
    const later = Date.parse('2026-10-09T06:00:00Z');
    const result = await cancelSeries(env, seriesId, { mode: 'all', date: '2026-10-07' }, 'owner', later);
    expect(result.cancelled.map(c => c.date)).toEqual(['2026-10-14', '2026-10-15', '2026-10-21', '2026-10-22']);
    const rows = await bookingsForSeries(seriesId);
    expect(rows).toHaveLength(6);
    expect(rows.filter(r => r.status === 'confirmed').map(r => r.booking_date)).toEqual(['2026-10-07', '2026-10-08']);
    expect(await first<{ status: string }>(env.DB, 'SELECT status FROM booking_series WHERE id = ?', seriesId))
      .toMatchObject({ status: 'cancelled' });
  });
  it('cancels the same series in several steps, with customer and owner email for each cancellation', async () => {
    const { seriesId } = await createBookingSeries(env, seriesInput(), crypto.randomUUID(), 'admin', now);
    await cancelSeries(env, seriesId, { mode: 'single', date: '2026-10-22' }, 'owner', now);
    await cancelSeries(env, seriesId, { mode: 'single', date: '2026-10-29' }, 'owner', now);
    await cancelSeries(env, seriesId, { mode: 'future', date: '2026-11-26' }, 'owner', now);
    const last = await cancelSeries(env, seriesId, { mode: 'all', date: '2026-10-15' }, 'owner', now);
    expect(last.cancelled.map(c => c.date)).toEqual(['2026-10-15', '2026-11-05', '2026-11-12', '2026-11-19']);
    expect(await count('bookings', `WHERE series_id = '${seriesId}' AND status = 'cancelled'`)).toBe(10);
    expect(await count('bookings', `WHERE series_id = '${seriesId}'`)).toBe(10); // history kept
    const mails = await env.DB.prepare(`SELECT entity_id,recipient FROM email_outbox WHERE event_type = 'booking-series-cancellation' ORDER BY created_at`).all<{ entity_id: string; recipient: string }>();
    expect(mails.results).toHaveLength(4);
    expect(new Set(mails.results.map(m => m.entity_id)).size).toBe(4); // distinct provider idempotency keys
    expect(mails.results.every(m => m.entity_id.startsWith(`${seriesId}:`) && m.recipient === customer.email)).toBe(true);
    const ownerMails = await env.DB.prepare(`SELECT entity_id,recipient,payload FROM email_outbox WHERE event_type = 'booking-series-cancellation-admin' ORDER BY created_at`).all<{ entity_id: string; recipient: string; payload: string }>();
    expect(ownerMails.results).toHaveLength(4);
    expect(ownerMails.results.map(m => m.entity_id).sort()).toEqual(mails.results.map(m => m.entity_id).sort());
    expect(ownerMails.results.every(m => m.recipient === 'owner' && JSON.parse(m.payload).replyTo === customer.email)).toBe(true);
    expect(await first<{ status: string }>(env.DB, 'SELECT status FROM booking_series WHERE id = ?', seriesId)).toMatchObject({ status: 'cancelled' });
  });
  it('refuses to cancel twice and refuses unknown dates', async () => {
    const { seriesId } = await createBookingSeries(env, seriesInput(), crypto.randomUUID(), 'admin', now);
    await cancelSeries(env, seriesId, { mode: 'single', date: '2026-10-22' }, 'owner', now);
    await expect(cancelSeries(env, seriesId, { mode: 'single', date: '2026-10-22' }, 'owner', now))
      .rejects.toMatchObject({ code: 'cannot_cancel' });
    await expect(cancelSeries(env, seriesId, { mode: 'single', date: '2026-09-01' }, 'owner', now))
      .rejects.toMatchObject({ code: 'not_found' });
  });
});

describe('availability blocks', () => {
  it('a one-off block hides the slot without deleting anything', async () => {
    expect((await availableTimes(env.DB, serviceId, '2026-10-13', now)).times).toContain('12:00');
    await createAvailabilityBlock(env, { date: '2026-10-13', start: '12:00', end: '12:30', reason: 'Lounas' }, now);
    const after = await availableTimes(env.DB, serviceId, '2026-10-13', now);
    expect(after.times).not.toContain('12:00');
    expect(after.times).toContain('13:00'); // only the blocked window is gone
    expect(await count('bookings')).toBe(0);
    const error = await createD1Booking(env, { service: 'fysioterapia', date: '2026-10-13', time: '12:00', ...customer }, crypto.randomUUID(), 'admin', now).catch(e => e);
    // Pre-booking validation sees the block first; a race would surface as slot_taken from the trigger instead.
    expect(error.code).toBe('slot_not_open');
  });
  it('a block overlapping an existing booking is rejected, never overwriting it', async () => {
    await createD1Booking(env, { service: 'fysioterapia', date: '2026-10-13', time: '12:00', ...customer }, crypto.randomUUID(), 'admin', now);
    const error = await createAvailabilityBlock(env, { date: '2026-10-13', start: '12:00', end: '12:30', reason: 'Lounas' }, now).catch(e => e);
    expect(error.code).toBe('block_conflict');
    expect(await count('availability_blocks')).toBe(0);
    expect(await count('bookings')).toBe(1);
  });
  it('raw overlapping bookings cannot bypass a block at the database level', async () => {
    const block = await createAvailabilityBlock(env, { date: '2026-10-13', start: '12:00', end: '12:30', reason: 'Lounas' }, now);
    expect(block.date).toBe('2026-10-13');
    const revision = (await first<{ revision: number }>(env.DB, 'SELECT revision FROM booking_settings WHERE id = 1'))!.revision;
    await expect(env.DB.prepare(`INSERT INTO bookings(id,public_reference,service_id,customer_name,customer_email,
      starts_at,ends_at,occupied_start,occupied_end,timezone,booking_date,start_time,end_time,status,source,
      idempotency_key,request_hash,calendar_revision,created_at,updated_at)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
      .bind(crypto.randomUUID(), crypto.randomUUID(), serviceId, 'N', 'n@example.com',
        Date.parse('2026-10-13T09:00:00Z'), Date.parse('2026-10-13T10:00:00Z'),
        Date.parse('2026-10-13T09:00:00Z'), Date.parse('2026-10-13T10:00:00Z'),
        'Europe/Helsinki', '2026-10-13', '12:00', '13:00', 'confirmed', 'admin',
        crypto.randomUUID(), 'h', revision, now, now).run()).rejects.toThrow('BLOCKED');
  });
  it('a recurring block applies weekly and its explicit exception frees the day', async () => {
    await createRecurringBlock(env, { weekdays: [1, 2, 3, 4, 5], start: '12:00', end: '12:30', validFrom: '2026-10-12', validUntil: '2026-10-30', reason: 'Lounas' }, now);
    // Tuesday 13 Oct: 12:00 gone, 13:00 open. Weekend: unaffected.
    expect((await availableTimes(env.DB, serviceId, '2026-10-13', now)).times).not.toContain('12:00');
    expect((await availableTimes(env.DB, serviceId, '2026-10-13', now)).times).toContain('13:00');
    expect((await availableTimes(env.DB, serviceId, '2026-10-17', now)).times).toContain('12:00');
    const series = (await first<{ id: string }>(env.DB, 'SELECT id FROM availability_block_series'))!;
    await skipRecurringBlockDate(env, series.id, '2026-10-13', 'Poikkeus');
    expect((await availableTimes(env.DB, serviceId, '2026-10-13', now)).times).toContain('12:00');
    // Other days still blocked, and cancelling the series reopens everything.
    expect((await availableTimes(env.DB, serviceId, '2026-10-14', now)).times).not.toContain('12:00');
    await cancelRecurringBlock(env, series.id, now);
    expect((await availableTimes(env.DB, serviceId, '2026-10-14', now)).times).toContain('12:00');
  });
  it('a recurring block overlapping a booking is rejected with details', async () => {
    await createD1Booking(env, { service: 'fysioterapia', date: '2026-10-14', time: '12:00', ...customer }, crypto.randomUUID(), 'admin', now);
    const error = await createRecurringBlock(env, { weekdays: [3], start: '12:00', end: '12:30', validFrom: '2026-10-12', validUntil: '2026-10-30', reason: 'Lounas' }, now).catch(e => e);
    expect(error.code).toBe('block_series_conflict');
    expect(error.details.total).toBe(1);
    expect(await count('availability_block_series')).toBe(0);
  });
  it('a series conflicting with a recurring block reports blocked and creates nothing', async () => {
    await createRecurringBlock(env, { weekdays: [4], start: '12:00', end: '13:00', validFrom: '2026-10-01', validUntil: '2026-12-31', reason: 'Vakio' }, now);
    const error = await createBookingSeries(env, seriesInput(), crypto.randomUUID(), 'admin', now).catch(e => e);
    expect(error.code).toBe('series_conflict');
    expect(error.details.conflicts.length).toBeGreaterThan(0);
    expect(error.details.conflicts.every((c: { reason: string }) => c.reason === 'blocked')).toBe(true);
    expect(await count('bookings')).toBe(0);
  });
  it('availabilityRange reflects blocks day by day', async () => {
    await createAvailabilityBlock(env, { date: '2026-10-13', start: '09:00', end: '17:00', reason: 'Koulutus' }, now);
    const days = await availabilityRange(env.DB, serviceId, '2026-10-13', '2026-10-14', now);
    expect(days.find(d => d.date === '2026-10-13')).toBeUndefined();
    expect(days.find(d => d.date === '2026-10-14')).toBeDefined();
  });
});

describe('series detail and admin API', () => {
  async function authed(method: string, path: string, body?: unknown) {
    await requestMagicLink(env, env.ADMIN_EMAIL!, now);
    const row = await first<{ payload: string }>(env.DB, "SELECT payload FROM email_outbox WHERE event_type = 'admin-login' ORDER BY rowid DESC LIMIT 1");
    const token = /token=([a-f0-9]{64})/.exec(JSON.parse(row!.payload).text)![1];
    const session = await redeemMagicLink(env, token, now);
    await env.DB.prepare('UPDATE admin_sessions SET expires_at = ?').bind(Date.now() + 3600000).run();
    return handleApi(new Request(`https://example.com${path}`, {
      method, headers: {
        origin: 'https://example.com', 'Content-Type': 'application/json',
        cookie: sessionCookie(session.token), 'x-csrf-token': session.csrf,
      }, body: body ? JSON.stringify(body) : undefined,
    }), env);
  }
  it('exposes series detail with occurrences and exceptions', async () => {
    const { seriesId } = await createBookingSeries(env, seriesInput({ occurrences: 3 }), crypto.randomUUID(), 'admin', now);
    await cancelSeries(env, seriesId, { mode: 'single', date: '2026-10-22' }, 'owner', now);
    const detail = await seriesDetail(env.DB, seriesId);
    expect((detail.occurrences as unknown[]).length).toBe(3);
    expect((detail.exceptions as unknown[]).length).toBe(1);
  });
  it('creates a series and returns structured conflicts over HTTP', async () => {
    const created = await authed('POST', '/api/admin/booking-series', { ...seriesInput({ occurrences: 2 }), idempotencyKey: crypto.randomUUID() });
    expect(created.status).toBe(201);
    const retry = await authed('POST', '/api/admin/booking-series', { ...seriesInput({ occurrences: 2 }), idempotencyKey: crypto.randomUUID() });
    expect(retry.status).toBe(409);
    const payload = await retry.json() as { error: string; details: { conflicts: { date: string; reason: string }[] } };
    expect(payload.error).toBe('series_conflict');
    expect(payload.details.conflicts[0].reason).toBe('slot_taken');
  });
  it('cancels a series occurrence over HTTP without deleting history', async () => {
    const { seriesId } = await createBookingSeries(env, seriesInput({ occurrences: 2 }), crypto.randomUUID(), 'admin', now);
    const response = await authed('POST', `/api/admin/booking-series/${seriesId}/cancel`, { mode: 'single', date: '2026-10-15' });
    expect(response.status).toBe(200);
    expect(await count('bookings', `WHERE series_id = '${seriesId}'`)).toBe(2);
  });
  it('manages blocks over HTTP', async () => {
    expect((await authed('POST', '/api/admin/availability-blocks', { date: '2026-10-13', start: '12:00', end: '12:30', reason: 'Lounas' })).status).toBe(201);
    expect((await authed('POST', '/api/admin/availability-block-series', { weekdays: [4], start: '12:00', end: '12:30', validFrom: '2026-11-01', validUntil: '2026-11-30', reason: 'Lounas' })).status).toBe(201);
    const availability = await authed('GET', '/api/admin/availability');
    const body = await availability.json() as { blocks: unknown[]; blockSeries: unknown[] };
    expect(body.blocks.length).toBe(1);
    expect(body.blockSeries.length).toBe(1);
  });
});
