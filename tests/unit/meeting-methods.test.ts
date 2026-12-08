import { readFileSync, readdirSync } from 'node:fs';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { bookableServiceOptions, createD1Booking } from '@/lib/cloudflare/booking';
import { cancelSeries, createBookingSeries } from '@/lib/cloudflare/recurrence';
import { meetingInstructions } from '@/lib/booking/meeting';
import {
  adminMeetingMethods, assignServiceMeetingMethods, methodsForService, saveMeetingMethod,
} from '@/lib/cloudflare/meeting-methods';
import { scheduleReminders } from '@/lib/cloudflare/outbox';
import { first, query, type CloudflareEnv } from '@/lib/cloudflare/types';

// The migration is the only source of the default methods and service links.
const now = Date.parse('2026-10-06T06:00:00Z');
const customer = { name: 'Testi Asiakas', email: 'testi@example.com' };
let mf: Miniflare, env: CloudflareEnv;

beforeAll(async () => {
  mf = new Miniflare(convertV4MiniflareOptions({ modules: true, script: 'export default { fetch() { return new Response("ok") } }',
    compatibilityDate: '2026-10-06', d1Databases: ['DB'], r2Buckets: ['MEDIA'] }));
  env = { DB: await mf.getD1Database('DB') as unknown as D1Database, MEDIA: await mf.getR2Bucket('MEDIA') as unknown as R2Bucket,
    EMAIL_QUEUE: { send: vi.fn(async () => {}) } as unknown as CloudflareEnv['EMAIL_QUEUE'], RESEND_API_KEY: 'test-secret',
    ADMIN_EMAIL: 'owner@example.com', EMAIL_FROM: 'UraDynamo <sender@example.com>', APP_BASE_URL: 'https://example.com',
    TURNSTILE_SECRET_KEY: 'turnstile-test-secret', RATE_LIMIT_SECRET: 'test-rate-secret' };
  const migrationDir = new URL('../../migrations/', import.meta.url);
  for (const file of readdirSync(migrationDir).filter(name => name.endsWith('.sql')).sort()) {
    const sql = readFileSync(new URL(file, migrationDir), 'utf8').replace(/^--.*$/gm, '');
    const statements = sql.split(/;\s*(?=(?:CREATE|INSERT|PRAGMA|DROP)\b|$)/).filter(s => s.trim());
    for (const statement of statements) await env.DB.prepare(statement.trim() + ';').run();
  }
}, 60_000);
afterAll(async () => { await mf?.dispose(); });

beforeEach(async () => {
  await env.DB.batch(['email_outbox', 'booking_slot_locks', 'booking_series_exceptions', 'bookings', 'booking_series',
    'availability_rules', 'availability_exceptions']
    .map(t => env.DB.prepare(`DELETE FROM ${t}`)));
  await env.DB.prepare('UPDATE booking_settings SET min_notice_minutes = 0, max_days_ahead = 60 WHERE id = 1').run();
  for (let day = 1; day <= 7; day++) {
    await env.DB.prepare('INSERT INTO availability_rules(id,weekday,start_time,end_time) VALUES(?,?,?,?)')
      .bind(crypto.randomUUID(), day, '09:00', '17:00').run();
  }
});

const service = (slug: string) => first<{ id: string; name: string }>(env.DB, 'SELECT id,name FROM services WHERE slug = ?', slug);
const method = (name: string) => first<{ id: string }>(env.DB, 'SELECT id FROM meeting_methods WHERE name = ?', name);

describe('meeting methods', () => {
  it('seeds the default methods and gives the introductory discussion every method', async () => {
    const names = (await query<{ name: string }>(env.DB, 'SELECT name FROM meeting_methods ORDER BY sort_order')).map(m => m.name);
    expect(names).toEqual(['Puhelu', 'Teams', 'Zoom', 'WhatsApp-videopuhelu', 'Paikan päällä']);
    const intro = await service('tutustumiskeskustelu');
    expect((await methodsForService(env.DB, intro!.id)).map(m => m.name)).toHaveLength(5);
    const physio = await service('fysioterapia');
    expect((await methodsForService(env.DB, physio!.id)).map(m => m.name)).toEqual(['Paikan päällä']);
    const options = await bookableServiceOptions(env.DB);
    expect(options.find(s => s.slug === 'tutustumiskeskustelu')?.methods).toHaveLength(5);
  });

  it('requires a choice when several methods are allowed', async () => {
    await expect(createD1Booking(env, { service: 'tutustumiskeskustelu', date: '2026-10-07', time: '10:00', ...customer },
      crypto.randomUUID(), 'web', now)).rejects.toMatchObject({ status: 422, details: { fields: { meetingMethodId: 'Valitse tapaamistapa.' } } });
  });

  it('requires a phone number for a phone method and stores the chosen method', async () => {
    const phone = await method('Puhelu');
    const payload = { service: 'tutustumiskeskustelu', date: '2026-10-07', time: '10:00', ...customer, meetingMethodId: phone!.id };
    await expect(createD1Booking(env, payload, crypto.randomUUID(), 'web', now))
      .rejects.toMatchObject({ details: { fields: { phone: expect.stringContaining('puhelinnumero') } } });
    const result = await createD1Booking(env, { ...payload, phone: '040 123 4567' }, crypto.randomUUID(), 'web', now);
    expect(result.booking.meetingMethod).toBe('Puhelu');
    const row = await first<{ meeting_method_id: string; payload: string }>(env.DB,
      `SELECT b.meeting_method_id, e.payload FROM bookings b JOIN email_outbox e ON e.entity_id = b.id
       WHERE b.id = ? AND e.event_type = 'booking-confirmation'`, result.booking.id);
    expect(row?.meeting_method_id).toBe(phone!.id);
    expect(row?.payload).toContain('Tapaamistapa');
    expect(row?.payload).toContain('Soitan sinulle puhelimitse numeroon 040 123 4567');
  });

  it('picks the only method automatically for an in-person service', async () => {
    const result = await createD1Booking(env, { service: 'fysioterapia', date: '2026-10-07', time: '09:00', ...customer },
      crypto.randomUUID(), 'web', now);
    expect(result.booking.meetingMethod).toBe('Paikan päällä');
  });

  it('lets the owner add a method and choose the services it is offered for', async () => {
    const created = await saveMeetingMethod(env, {
      name: 'Google Meet', kind: 'video', active: true, sortOrder: 15,
      details: 'Linkki lähetetään erikseen.', location: '', link: 'https://meet.google.com/abc-defg-hij', caller: 'us',
    }, now);
    const physio = await service('fysioterapia');
    await assignServiceMeetingMethods(env, physio!.id, [(await method('Paikan päällä'))!.id, created.id], now);
    expect((await methodsForService(env.DB, physio!.id)).map(m => m.name)).toEqual(['Google Meet', 'Paikan päällä']);
    const admin = await adminMeetingMethods(env.DB);
    expect(admin.methods.find(m => m.id === created.id)?.serviceIds).toEqual([physio!.id]);
  });

  it('includes the method instructions in the reminder and sends it only once', async () => {
    const phone = await method('Puhelu');
    const booking = await createD1Booking(env,
      { service: 'tutustumiskeskustelu', date: '2026-10-07', time: '09:00', ...customer, phone: '040 123 4567', meetingMethodId: phone!.id },
      crypto.randomUUID(), 'web', now);
    expect(await scheduleReminders(env, now)).toBe(1);
    expect(await scheduleReminders(env, now)).toBe(0);
    const reminder = await first<{ payload: string }>(env.DB,
      "SELECT payload FROM email_outbox WHERE event_type = 'booking-reminder' AND entity_id = ?", booking.booking.id);
    expect(reminder?.payload).toContain('Tapaamisesi on tulossa');
    expect(reminder?.payload).toContain('Soitan sinulle puhelimitse numeroon 040 123 4567');
  });

  it('drops a queued reminder when the appointment is cancelled', async () => {
    const inPerson = await method('Paikan päällä');
    const series = await createBookingSeries(env, {
      service: 'fysioterapia', ...customer, startDate: '2026-10-07', time: '09:00',
      intervalWeeks: 1, weekdays: [3], occurrences: 2, meetingMethodId: inPerson!.id,
    }, crypto.randomUUID(), 'admin', now);
    expect(await scheduleReminders(env, now)).toBe(1);
    await cancelSeries(env, series.seriesId, { mode: 'all', date: '2026-10-07' }, 'owner', now);
    const left = await first<{ n: number }>(env.DB,
      "SELECT count(*) AS n FROM email_outbox WHERE event_type = 'booking-reminder'");
    expect(left?.n).toBe(0);
  });
});

describe('meeting instructions', () => {
  it('describes video, in-person and caller directions', () => {
    const base = { id: 'x', name: 'Teams', details: '', location: '', link: '', caller: 'us' as const };
    expect(meetingInstructions({ ...base, kind: 'video' })).toBe('Kokouslinkki lähetetään erikseen.');
    expect(meetingInstructions({ ...base, kind: 'video', link: 'https://teams.example/x' })).toBe('https://teams.example/x');
    expect(meetingInstructions({ ...base, kind: 'in_person', location: 'Katu 1', details: 'Parkki takana.' })).toBe('Katu 1\nParkki takana.');
    expect(meetingInstructions({ ...base, kind: 'whatsapp', caller: 'customer' })).toBe('Soita meille WhatsAppilla.');
  });
});
