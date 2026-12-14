import { readFileSync,readdirSync } from 'node:fs';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createD1Booking, availableTimes, availabilityRange } from '@/lib/cloudflare/booking';
import { createContact } from '@/lib/cloudflare/contact';
import { deliverOutbox, recoverOutbox } from '@/lib/cloudflare/outbox';
import { redeemMagicLink, requestMagicLink, requireSession, logout, sessionCookie } from '@/lib/cloudflare/auth';
import { handleApi } from '@/lib/cloudflare/api';
import { saveContent, loadContent } from '@/lib/cloudflare/content';
import { uploadImage } from '@/lib/cloudflare/media';
import { localInstant, localParts } from '@/lib/cloudflare/time';
import { getPageDefinition } from '@/lib/cms/pages';
import type { Field } from '@/lib/cms/fields';
import { startVideo,putVideo,completeVideo,deleteVideo } from '@/lib/cloudflare/videos';
import { serveMedia } from '@/lib/cloudflare/media-route';
import { ApiError, first, query, type CloudflareEnv } from '@/lib/cloudflare/types';

const now = Date.parse('2026-10-06T06:00:00Z');

// Fixtures are fixed dates around `now`, but sessions and the cancel/delete
// cut-offs read the real clock (Date.now()). Pin Date to `now` (still ticking)
// so the suite does not start failing as the calendar passes the fixture dates.
beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'], shouldAdvanceTime: true }); vi.setSystemTime(now); });
afterEach(() => { vi.useRealTimers(); });
const serviceId = '10000000-0000-4000-8000-000000000001';
const input = {service:'fysioterapia',date:'2026-10-07',time:'09:00',name:'Test Person',email:'customer@example.com'};
let mf: Miniflare, env: CloudflareEnv;
const request = (path: string, method = 'GET', body?: unknown, headers = {}) => new Request(`https://example.com${path}`,
  {method,headers:{origin:'https://example.com','Content-Type':'application/json',...headers},body:body ? JSON.stringify(body) : undefined});
const count = async (table: string) => (await first<{n:number}>(env.DB,`SELECT count(*) AS n FROM ${table}`))!.n;

beforeAll(async () => {
  mf = new Miniflare(convertV4MiniflareOptions({modules:true,script:'export default { fetch() { return new Response("ok") } }',
    compatibilityDate:'2026-10-06',d1Databases:['DB'],r2Buckets:['MEDIA']}));
  env = {DB:await mf.getD1Database('DB') as unknown as D1Database,MEDIA:await mf.getR2Bucket('MEDIA') as unknown as R2Bucket,
    EMAIL_QUEUE:{send:vi.fn(async () => {})} as unknown as CloudflareEnv['EMAIL_QUEUE'],RESEND_API_KEY:'test-secret',
    ADMIN_EMAIL:'owner@example.com',EMAIL_FROM:'UraDynamo <sender@example.com>',APP_BASE_URL:'https://example.com',
    TURNSTILE_SECRET_KEY:'turnstile-test-secret',RATE_LIMIT_SECRET:'test-rate-secret'};
  const migrationDir = new URL('../../migrations/',import.meta.url);
  for (const file of readdirSync(migrationDir).filter(name => name.endsWith('.sql')).sort()) {
    const sql = readFileSync(new URL(file,migrationDir),'utf8').replace(/^--.*$/gm,'');
    const statements = sql.split(/;\s*(?=(?:CREATE|INSERT|PRAGMA|DROP)\b|$)/).filter(s => s.trim());
    for (const statement of statements) await env.DB.prepare(statement.trim() + ';').run();
  }
},60_000);
afterAll(async () => { await mf?.dispose(); });
beforeEach(async () => {
  vi.restoreAllMocks();
  env.EMAIL_QUEUE.send = vi.fn(async () => {});
  await env.DB.batch(['email_outbox','contact_requests','booking_slot_locks','bookings','availability_rules','availability_exceptions',
    'admin_sessions','admin_magic_links','content_entries','content_revisions','media','videos','audit_log','rate_limits','services'].map(t => env.DB.prepare(`DELETE FROM ${t}`)));
  await env.DB.batch([
    env.DB.prepare('DELETE FROM holiday_exclusions WHERE builtin = 0'),
    env.DB.prepare('UPDATE holiday_exclusions SET enabled = 1'),
  ]);
  await env.DB.prepare('UPDATE booking_settings SET min_notice_minutes = 0,max_days_ahead = 60,slot_step_minutes = 30 WHERE id = 1').run();
  await env.DB.prepare('INSERT INTO services(id,slug,name,duration_minutes,created_at,updated_at) VALUES(?,?,?,?,?,?)').bind(serviceId,'fysioterapia','Fysioterapia',60,now,now).run();
  for (let day = 1; day <= 7; day++) await env.DB.prepare('INSERT INTO availability_rules(id,weekday,start_time,end_time) VALUES(?,?,?,?)').bind(crypto.randomUUID(),day,'09:00','17:00').run();
});

describe('D1 booking integrity in workerd', () => {
  it('books an available slot with locks and both durable emails', async () => {
    const b = await createD1Booking(env,input,crypto.randomUUID(),'web',now);
    expect(b.booking.status).toBe('confirmed'); expect(await count('bookings')).toBe(1);
    expect(await count('booking_slot_locks')).toBe(60); expect(await count('email_outbox')).toBe(2);
    const confirmation = await first<{payload:string}>(env.DB,"SELECT payload FROM email_outbox WHERE event_type = 'booking-confirmation'");
    const attachment = JSON.parse(confirmation!.payload).attachments[0];
    const calendar = new TextDecoder().decode(Uint8Array.from(atob(attachment.content),(character:string) => character.charCodeAt(0)));
    expect(calendar).toContain('DTSTART:20261007T060000Z');expect(calendar).toContain('DTEND:20261007T070000Z');
  });
  it('rejects an unavailable slot', async () => {
    await createD1Booking(env,input,crypto.randomUUID(),'web',now);
    await expect(createD1Booking(env,input,crypto.randomUUID(),'web',now)).rejects.toMatchObject({status:409});
  });
  it.each([['past','2026-10-05','09:00'],['outside hours','2026-10-07','08:00'],['duration beyond hours','2026-10-07','16:30']])('rejects %s',async (_,date,time) => {
    await expect(createD1Booking(env,{...input,date,time},crypto.randomUUID(),'web',now)).rejects.toMatchObject({code:'slot_not_open'});
  });
  it('rejects a holiday',async () => {
    await env.DB.prepare("INSERT INTO availability_exceptions(id,date,kind) VALUES(?,'2026-10-07','closed')").bind(crypto.randomUUID()).run();
    await expect(createD1Booking(env,input,crypto.randomUUID(),'web',now)).rejects.toMatchObject({code:'slot_not_open'});
  });
  it('respects service duration and buffers',async () => {
    await env.DB.prepare('UPDATE services SET duration_minutes = 90,buffer_after = 15 WHERE id = ?').bind(serviceId).run();
    const b = await createD1Booking(env,input,crypto.randomUUID(),'web',now);
    expect(b.booking.endTime).toBe('10:30'); expect(await count('booking_slot_locks')).toBe(105);
  });
  it('returns the original booking on identical retry',async () => {
    const key = crypto.randomUUID();
    const a = await createD1Booking(env,input,key,'web',now), b = await createD1Booking(env,input,key,'web',now);
    expect(b.replayed).toBe(true); expect(b.booking.id).toBe(a.booking.id); expect(await count('bookings')).toBe(1);
  });
  it('rejects reused keys with changed payload',async () => {
    const key = crypto.randomUUID(); await createD1Booking(env,input,key,'web',now);
    await expect(createD1Booking(env,{...input,name:'Someone Else'},key,'web',now)).rejects.toMatchObject({code:'idempotency_mismatch'});
  });
  it('creates exactly one booking under simultaneous requests',async () => {
    const outcomes = await Promise.allSettled(Array.from({length:8},() => createD1Booking(env,input,crypto.randomUUID(),'web',now)));
    expect(outcomes.filter(r => r.status === 'fulfilled')).toHaveLength(1);
    expect(await count('bookings')).toBe(1); expect(await count('email_outbox')).toBe(2);
  });
  it('prevents overlapping appointments with different start times',async () => {
    const outcomes = await Promise.allSettled(['09:00','09:30'].map(time => createD1Booking(env,{...input,time},crypto.randomUUID(),'web',now)));
    expect(outcomes.filter(r => r.status === 'fulfilled')).toHaveLength(1);
  });
  it('rolls back booking and locks if outbox insertion fails',async () => {
    await env.DB.prepare("CREATE TRIGGER test_outbox_failure BEFORE INSERT ON email_outbox BEGIN SELECT RAISE(ABORT,'TEST_FAILURE'); END").run();
    try { await expect(createD1Booking(env,input,crypto.randomUUID(),'web',now)).rejects.toBeInstanceOf(ApiError);
      expect(await count('bookings')).toBe(0); expect(await count('booking_slot_locks')).toBe(0);
    } finally { await env.DB.prepare('DROP TRIGGER test_outbox_failure').run(); }
  });
  it('preserves booking when queue enqueue fails, then recovers pending jobs',async () => {
    env.EMAIL_QUEUE.send = vi.fn(async () => {throw new Error('queue outage');});
    await createD1Booking(env,input,crypto.randomUUID(),'web',now);
    expect(await count('bookings')).toBe(1); expect(await count('email_outbox')).toBe(2);
    env.EMAIL_QUEUE.send = vi.fn(async () => {}); await recoverOutbox(env,now);
    expect(env.EMAIL_QUEUE.send).toHaveBeenCalledTimes(2);
  });
  it('database constraints reject raw overlapping inserts too',async () => {
    const key = crypto.randomUUID(); await createD1Booking(env,input,key,'web',now);
    // Explicit columns: stays correct when nullable series/group columns are added.
    await expect(env.DB.prepare(`INSERT INTO bookings(id,public_reference,service_id,customer_name,customer_email,customer_phone,
      starts_at,ends_at,occupied_start,occupied_end,timezone,booking_date,start_time,end_time,status,source,notes,idempotency_key,request_hash,
      calendar_revision,created_at,updated_at,cancelled_at) SELECT ?,?,service_id,customer_name,customer_email,customer_phone,
      starts_at,ends_at,occupied_start,occupied_end,timezone,booking_date,start_time,end_time,status,source,notes,?,request_hash,
      calendar_revision,created_at,updated_at,cancelled_at FROM bookings LIMIT 1`).bind(crypto.randomUUID(),crypto.randomUUID(),crypto.randomUUID()).run()).rejects.toThrow('SLOT_UNAVAILABLE');
  });
  it('invalidates validation on calendar change',async () => {
    const b = await createD1Booking(env,input,crypto.randomUUID(),'web',now);
    await env.DB.prepare("INSERT INTO availability_exceptions(id,date,kind) VALUES(?,'2026-10-08','closed')").bind(crypto.randomUUID()).run();
    await expect(env.DB.prepare(`INSERT INTO bookings(id,public_reference,service_id,customer_name,customer_email,customer_phone,
      starts_at,ends_at,occupied_start,occupied_end,timezone,booking_date,start_time,end_time,status,source,notes,idempotency_key,request_hash,
      calendar_revision,created_at,updated_at,cancelled_at) SELECT ?,?,service_id,customer_name,customer_email,customer_phone,
      starts_at + 86400000,ends_at + 86400000,occupied_start + 86400000,occupied_end + 86400000,timezone,'2026-10-08',start_time,end_time,status,source,notes,?,request_hash,
      calendar_revision,created_at,updated_at,cancelled_at FROM bookings WHERE id = ?`).bind(crypto.randomUUID(),crypto.randomUUID(),crypto.randomUUID(),b.booking.id).run()).rejects.toThrow('CALENDAR_CHANGED');
  });
});

describe('Helsinki timezone',() => {
  it('uses IANA daylight saving changes',() => {
    expect(localInstant('2026-03-28','09:00')).toBe(Date.parse('2026-03-28T07:00:00Z'));
    expect(localInstant('2026-03-29','09:00')).toBe(Date.parse('2026-03-29T06:00:00Z'));
    expect(localInstant('2026-10-25','09:00')).toBe(Date.parse('2026-10-25T07:00:00Z'));
    expect(localParts(Date.parse('2026-03-29T06:00:00Z')).time).toBe('09:00');
  });
  it('rejects nonexistent and ambiguous local times',() => {
    expect(() => localInstant('2026-03-29','03:30')).toThrow();
    expect(() => localInstant('2026-10-25','03:30')).toThrow();
  });
  it('availability rejects DST-ambiguous slots and invalid window boundaries',async () => {
    await env.DB.prepare("UPDATE availability_rules SET start_time = '02:00',end_time = '05:00'").run();
    const autumn = await availableTimes(env.DB,serviceId,'2026-10-25',Date.parse('2026-10-01T00:00:00Z'));
    expect(autumn.times).toEqual(['02:00','02:30','04:00']);
    await env.DB.prepare("UPDATE availability_rules SET start_time = '03:30'").run();
    expect((await availableTimes(env.DB,serviceId,'2026-10-25',Date.parse('2026-10-01T00:00:00Z'))).times).toEqual([]);
    expect((await availableTimes(env.DB,serviceId,'2026-03-29',Date.parse('2026-03-01T00:00:00Z'))).times).toEqual([]);
  });
  it('availability observes advance notice and horizon',async () => {
    await env.DB.prepare('UPDATE booking_settings SET min_notice_minutes = 720,max_days_ahead = 1').run();
    expect((await availableTimes(env.DB,serviceId,'2026-10-06',now)).times).toEqual([]);
    expect((await availableTimes(env.DB,serviceId,'2026-10-08',now)).times).toEqual([]);
  });
});

describe('Finnish holiday exclusions',() => {
  const extendHorizon = () => env.DB.prepare('UPDATE booking_settings SET max_days_ahead = 365 WHERE id = 1').run();
  const holidayPost = async (body: unknown) => {
    const session = await redeemMagicLink(env, await magicToken(), now);
    return handleApi(request('/api/admin/holidays','POST',body,
      {cookie:sessionCookie(session.token),'x-csrf-token':session.csrf}), env);
  };
  const holidayId = async (key: string) =>
    (await first<{id:string}>(env.DB,'SELECT id FROM holiday_exclusions WHERE holiday_key = ?',key))!.id;

  it('seeds every default Finnish holiday enabled',async () => {
    const rows = await query<{holiday_key:string;enabled:number;builtin:number}>(
      env.DB,'SELECT holiday_key,enabled,builtin FROM holiday_exclusions ORDER BY holiday_key');
    expect(rows.map(r => r.holiday_key).sort()).toEqual([
      'all-saints','ascension','boxing-day','christmas-day','christmas-eve','easter-monday','easter-sunday',
      'epiphany','good-friday','independence-day','may-day','midsummer-day','midsummer-eve','new-year',
    ]);
    expect(rows.every(r => r.enabled === 1 && r.builtin === 1)).toBe(true);
  });

  it('excludes fixed and movable holidays, including Europe/Helsinki year boundaries',async () => {
    await extendHorizon();
    const closed: [string,string][] = [
      ['2026-10-31','Pyhäinpäivä'],
      ['2026-12-06','Itsenäisyyspäivä'],
      ['2026-12-24','Jouluaatto'],['2026-12-25','Joulupäivä'],['2026-12-26','Tapaninpäivä'],
      ['2027-01-01','Uudenvuodenpäivä'],['2027-01-06','Loppiainen'],
      // Movable holidays calculated for 2027, not hardcoded.
      ['2027-03-26','Pitkäperjantai'],['2027-03-28','Pääsiäispäivä'],['2027-03-29','2. pääsiäispäivä'],
      ['2027-05-01','Vappu'],['2027-05-06','Helatorstai'],
      ['2027-06-25','Juhannusaatto'],['2027-06-26','Juhannuspäivä'],
    ];
    for (const [date,name] of closed) {
      const result = await availableTimes(env.DB,serviceId,date,now);
      expect(result.times,date).toEqual([]);
      expect(result.holiday,date).toBe(name);
    }
    const newYearsEve = await availableTimes(env.DB,serviceId,'2026-12-31',now);
    expect(newYearsEve.times.length).toBeGreaterThan(0);
    expect(newYearsEve.holiday).toBeNull();
    // 22:30 UTC on 24 Dec is already Christmas Day in Helsinki.
    const boundary = await availableTimes(env.DB,serviceId,localParts(Date.parse('2026-12-24T22:30:00Z')).date,
      Date.parse('2026-12-01T00:00:00Z'));
    expect(boundary.holiday).toBe('Joulupäivä');
    expect(boundary.times).toEqual([]);
  });

  it('keeps the availability range consistent with single-day availability',async () => {
    await extendHorizon();
    const days = await availabilityRange(env.DB,serviceId,'2026-12-20','2026-12-28',now);
    const dates = days.map(d => d.date);
    expect(dates).toContain('2026-12-23');
    expect(dates).not.toContain('2026-12-24');
    expect(dates).not.toContain('2026-12-25');
    expect(dates).not.toContain('2026-12-26');
  });

  it('lets the administrator enable and disable one holiday and shows name and date',async () => {
    await extendHorizon();
    const id = await holidayId('christmas-eve');
    const session = await redeemMagicLink(env,await magicToken(),now);
    const list = await handleApi(request('/api/admin/holidays','GET',undefined,
      {cookie:sessionCookie(session.token)}),env);
    expect(list.status).toBe(200);
    const {holidays} = await list.json() as {holidays:{holiday_key:string;name:string;nextDate:string}[]};
    expect(holidays.find(h => h.holiday_key === 'christmas-eve')).toMatchObject({name:'Jouluaatto',nextDate:'2026-12-24'});

    expect((await availableTimes(env.DB,serviceId,'2026-12-24',now)).times).toEqual([]);
    expect((await holidayPost({action:'toggle',id,enabled:false})).status).toBe(200);
    expect((await availableTimes(env.DB,serviceId,'2026-12-24',now)).times.length).toBeGreaterThan(0);
    expect((await holidayPost({action:'toggle',id,enabled:true})).status).toBe(200);
    expect((await availableTimes(env.DB,serviceId,'2026-12-24',now)).times).toEqual([]);
  });

  it('supports disabling and re-enabling all default exclusions',async () => {
    await extendHorizon();
    expect((await holidayPost({action:'toggle-all',enabled:false})).status).toBe(200);
    expect((await availableTimes(env.DB,serviceId,'2026-12-24',now)).times.length).toBeGreaterThan(0);
    expect((await holidayPost({action:'toggle-all',enabled:true})).status).toBe(200);
    expect((await availableTimes(env.DB,serviceId,'2026-12-24',now)).times).toEqual([]);
  });

  it('adds and removes custom dates, supports annual recurrence and rejects duplicates',async () => {
    await extendHorizon();
    expect((await holidayPost({action:'add',date:'2026-11-18',name:'Henkilökunnan koulutus'})).status).toBe(200);
    expect((await availableTimes(env.DB,serviceId,'2026-11-18',now)).times).toEqual([]);
    const custom = await first<{id:string;name:string}>(
      env.DB,"SELECT id,name FROM holiday_exclusions WHERE rule = 'custom' AND date = '2026-11-18'");
    expect(custom?.name).toBe('Henkilökunnan koulutus');

    expect((await holidayPost({action:'add',date:'2027-01-15',name:'Vuosittainen koulutus',recurring:true})).status).toBe(200);
    expect((await availableTimes(env.DB,serviceId,'2027-01-15',now)).times).toEqual([]);

    expect((await holidayPost({action:'add',date:'2026-12-24',name:'Päällekkäinen'})).status).toBe(409);
    expect((await holidayPost({action:'add',date:'2027-01-15',name:'Toinen vuosittainen',recurring:true})).status).toBe(409);
    expect(await count('holiday_exclusions')).toBe(16);

    expect((await holidayPost({action:'remove',id:custom!.id})).status).toBe(200);
    expect((await availableTimes(env.DB,serviceId,'2026-11-18',now)).times.length).toBeGreaterThan(0);
  });

  it('rejects backend bookings on excluded dates, including the admin path',async () => {
    await extendHorizon();
    await expect(createD1Booking(env,{...input,date:'2026-12-24',time:'09:00'},
      crypto.randomUUID(),'web',now)).rejects.toMatchObject({code:'slot_not_open'});
    await expect(createD1Booking(env,{...input,date:'2026-12-24',time:'09:00'},
      crypto.randomUUID(),'admin',now)).rejects.toMatchObject({code:'slot_not_open'});
    expect(await count('bookings')).toBe(0);
  });

  it('keeps an existing booking intact when its date is excluded afterwards',async () => {
    await extendHorizon();
    const id = await holidayId('christmas-eve');
    expect((await holidayPost({action:'toggle',id,enabled:false})).status).toBe(200);
    const created = await createD1Booking(env,{...input,date:'2026-12-24',time:'09:00'},
      crypto.randomUUID(),'web',now);
    expect(created.booking.status).toBe('confirmed');
    expect(await count('booking_slot_locks')).toBe(60);

    expect((await holidayPost({action:'toggle',id,enabled:true})).status).toBe(200);
    const stored = await first<{status:string}>(env.DB,'SELECT status FROM bookings WHERE id = ?',created.booking.id);
    expect(stored?.status).toBe('confirmed');
    expect(await count('booking_slot_locks')).toBe(60);
    expect((await availableTimes(env.DB,serviceId,'2026-12-24',now)).times).toEqual([]);
  });
});

describe('durable email',() => {
  it('preserves a booking through provider outage and retries with a stable key',async () => {
    await createD1Booking(env,input,crypto.randomUUID(),'web',now);
    const job = (await query<{id:string}>(env.DB,'SELECT id FROM email_outbox LIMIT 1'))[0];
    const transport = vi.fn<typeof fetch>().mockResolvedValueOnce(new Response('',{status:503}))
      .mockResolvedValueOnce(Response.json({id:'resend-id'}));
    await deliverOutbox(env,job.id,now,transport);
    expect(await count('bookings')).toBe(1);
    expect((await first<{status:string}>(env.DB,'SELECT status FROM email_outbox WHERE id = ?',job.id))?.status).toBe('pending');
    await deliverOutbox(env,job.id,now + 60_000,transport);
    expect((transport.mock.calls[0][1]?.headers as Record<string,string>)['Idempotency-Key'])
      .toBe((transport.mock.calls[1][1]?.headers as Record<string,string>)['Idempotency-Key']);
    await deliverOutbox(env,job.id,now + 120_000,transport); expect(transport).toHaveBeenCalledTimes(2);
  });
  it('marks permanent failures visibly without storing provider secrets',async () => {
    await createD1Booking(env,input,crypto.randomUUID(),'web',now);
    const job = (await query<{id:string}>(env.DB,'SELECT id FROM email_outbox LIMIT 1'))[0];
    await deliverOutbox(env,job.id,now,vi.fn<typeof fetch>().mockResolvedValue(new Response('test-secret customer PII',{status:422})));
    const row = await first<{status:string;last_error:string}>(env.DB,'SELECT status,last_error FROM email_outbox WHERE id = ?',job.id);
    expect(row).toEqual({status:'failed',last_error:'resend_http_422'});
  });
  it('does not retry ambiguous delivery after provider idempotency retention expires',async () => {
    await createD1Booking(env,input,crypto.randomUUID(),'web',now);
    const job = (await query<{id:string}>(env.DB,'SELECT id FROM email_outbox LIMIT 1'))[0];
    const transport = vi.fn<typeof fetch>().mockRejectedValue(new Error('timeout'));
    await deliverOutbox(env,job.id,now,transport); await deliverOutbox(env,job.id,now + 24 * 3600000,transport);
    expect(transport).toHaveBeenCalledTimes(1);
    expect((await first<{status:string}>(env.DB,'SELECT status FROM email_outbox WHERE id = ?',job.id))?.status).toBe('uncertain');
  });
});

async function magicToken() {
  await requestMagicLink(env,env.ADMIN_EMAIL!,now);
  const row = await first<{payload:string}>(env.DB,"SELECT payload FROM email_outbox WHERE event_type = 'admin-login' ORDER BY rowid DESC LIMIT 1");
  return /token=([a-f0-9]{64})/.exec(JSON.parse(row!.payload).text)![1];
}
describe('admin auth',() => {
  it('unknown email cannot get a login link',async () => {await requestMagicLink(env,'unknown@example.com',now); expect(await count('admin_magic_links')).toBe(0);});
  it('expires magic links',async () => {const token = await magicToken(); await expect(redeemMagicLink(env,token,now + 16 * 60_000)).rejects.toMatchObject({code:'invalid_login'});});
  it('rejects invalid tokens',async () => {await expect(redeemMagicLink(env,'invalid',now)).rejects.toMatchObject({code:'invalid_login'});});
  it('redeems a magic link only once, even concurrently',async () => {
    const token = await magicToken();
    const results = await Promise.allSettled([redeemMagicLink(env,token,now),redeemMagicLink(env,token,now)]);
    expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1); expect(await count('admin_sessions')).toBe(1);
  });
  it('protects admin APIs',async () => {expect((await handleApi(request('/api/admin/bookings'),env)).status).toBe(401);});
  it('rejects missing CSRF and expires/revokes sessions',async () => {
    const session = await redeemMagicLink(env,await magicToken(),now);
    const req = request('/api/admin/logout','POST',{}, {cookie:sessionCookie(session.token),'x-csrf-token':session.csrf});
    await expect(requireSession(env,request('/api/admin/content','POST',{}, {cookie:sessionCookie(session.token)}),true,now)).rejects.toMatchObject({code:'forbidden'});
    await expect(requireSession(env,req,false,now + 9 * 3600000)).rejects.toMatchObject({code:'unauthorized'});
    await env.DB.prepare('UPDATE admin_sessions SET expires_at = ?').bind(Date.now() + 3600000).run();
    await logout(env,req); await expect(requireSession(env,req)).rejects.toMatchObject({code:'unauthorized'});
  });
});

describe('CMS and media',() => {
  it('sanitizes executable HTML before storing or publishing',async () => {
    const def = getPageDefinition('etusivu')!, {content} = await loadContent(env.DB,'etusivu');
    function poison(fields:Record<string,Field>,value:Record<string,unknown>): boolean {
      for (const [key,field] of Object.entries(fields)) {
        if (field.type === 'richtext') {value[key] = '<p onclick="alert(1)">Safe<script>alert(1)</script><a href="javascript:alert(1)">bad</a></p>';return true;}
        if (field.type === 'group' && poison(field.fields,value[key] as Record<string,unknown>)) return true;
      }
      return false;
    }
    expect(poison(def.fields,content)).toBe(true);
    await saveContent(env,'etusivu',content,0,true,now);
    const stored = JSON.stringify((await loadContent(env.DB,'etusivu')).content);
    expect(stored).not.toContain('<script');expect(stored).not.toContain('onclick');expect(stored).not.toContain('javascript:');
  });
  it('persists sanitized content and protects optimistic versions',async () => {
    const {content} = await loadContent(env.DB,'etusivu');
    await saveContent(env,'etusivu',content,0,true,now);
    expect((await loadContent(env.DB,'etusivu')).content).toEqual(content);
    await expect(saveContent(env,'etusivu',content,0)).rejects.toMatchObject({code:'content_conflict'});
  });
  it('rejects malformed content and unauthenticated edits',async () => {
    await expect(saveContent(env,'etusivu','<script>alert(1)</script>',0)).rejects.toMatchObject({code:'content_invalid'});
    expect((await handleApi(request('/api/admin/content','POST',{key:'etusivu'}),env)).status).toBe(401);
  });
  it('rejects unauthorized, invalid and oversized media',async () => {
    expect((await handleApi(request('/api/admin/media','POST',{}),env)).status).toBe(401);
    await expect(uploadImage(env,new Uint8Array([1,2,3]),'x.exe','application/octet-stream','')).rejects.toMatchObject({code:'invalid_image'});
    await expect(uploadImage(env,new Uint8Array(4 * 1024 * 1024 + 1),'x.png','image/png','')).rejects.toMatchObject({code:'too_large'});
  });
  it('stores an accepted image in R2',async () => {
    const bytes = new Uint8Array(readFileSync(new URL('../../public/images/johanna-muotokuva-640.jpg',import.meta.url)));
    const item = await uploadImage(env,bytes,'portrait.jpg','image/jpeg','Portrait');
    expect(item.width).toBeGreaterThan(199); expect(await env.MEDIA.get(item.url.slice('/media/'.length))).toBeTruthy();
  });
  it('rejects spoofed MIME and prevents referenced media deletion in D1',async () => {
    const bytes = new Uint8Array(readFileSync(new URL('../../public/images/johanna-muotokuva-640.jpg',import.meta.url)));
    await expect(uploadImage(env,bytes,'portrait.png','image/png','Portrait')).rejects.toMatchObject({code:'invalid_image'});
    const item = await uploadImage(env,bytes,'portrait.jpg','image/jpeg','Portrait');
    await env.DB.prepare('INSERT INTO content_entries(key,draft,updated_at,updated_by) VALUES(?,?,?,?)').bind('test',JSON.stringify({image:`media:${item.id}`}),now,'owner').run();
    await expect(env.DB.prepare('DELETE FROM media WHERE id = ?').bind(item.id).run()).rejects.toThrow('MEDIA_IN_USE');
  });
  it('validates and stores an existing video fixture through R2',async () => {
    const bytes = new Uint8Array(readFileSync(new URL('../fixtures/esittely.mp4',import.meta.url)));
    const start = await startVideo(env,'esittely.mp4',bytes.length,'video/mp4');
    await putVideo(env,start.id,new Request(`https://example.com${start.uploadUrl}`,{method:'PUT',headers:{'content-type':'video/mp4','content-length':String(bytes.length)},body:bytes}));
    const video = await completeVideo(env,start.id,{width:640,height:360});
    expect(video.mimeType).toBe('video/mp4');expect(await env.MEDIA.get(video.url.slice('/media/'.length))).toBeTruthy();
    const range = await serveMedia(new Request(`https://example.com${video.url}`,{headers:{Range:'bytes=0-63'}}),env);
    expect(range.status).toBe(206);expect((await range.arrayBuffer()).byteLength).toBe(64);
    expect((await serveMedia(new Request(`https://example.com${video.url}`,{headers:{Range:'bytes=999999999-'}}),env)).status).toBe(416);
    await deleteVideo(env,start.id); expect(await count('videos')).toBe(0);
  });
});

describe('contact and Turnstile',() => {
  it('accepts a verified public contact and persists it before email delivery',async () => {
    vi.spyOn(globalThis,'fetch').mockResolvedValue(Response.json({success:true,hostname:'example.com',action:'contact'}));
    const response = await handleApi(request('/api/contact','POST',{name:'Test Person',email:'customer@example.com',message:'A valid public contact request.',idempotencyKey:crypto.randomUUID(),turnstileToken:'verified-test-token'}),env);
    expect(response.status).toBe(200);expect(await count('contact_requests')).toBe(1);expect(await count('email_outbox')).toBe(1);
  });
  it('rejects challenges for the wrong hostname/action',async () => {
    vi.spyOn(globalThis,'fetch').mockResolvedValue(Response.json({success:true,hostname:'evil.example',action:'booking'}));
    const response = await handleApi(request('/api/contact','POST',{name:'Test Person',email:'customer@example.com',message:'A valid contact request.',idempotencyKey:crypto.randomUUID(),turnstileToken:'wrong-token'}),env);
    expect(response.status).toBe(403);expect(await count('contact_requests')).toBe(0);
  });
  it('validates required fields',async () => {await expect(createContact(env,{},crypto.randomUUID(),now)).rejects.toMatchObject({code:'validation'});});
  it('rejects missing/invalid Turnstile',async () => {
    expect((await handleApi(request('/api/contact','POST',{...input,message:'Test contact message',idempotencyKey:crypto.randomUUID()}),env)).status).toBe(403);
  });
  it('durably accepts contact during queue and email outages',async () => {
    env.EMAIL_QUEUE.send = vi.fn(async () => {throw new Error();});
    const key = crypto.randomUUID(), payload = {name:'Test Person',email:'customer@example.com',message:'Please contact me about a service.'};
    await createContact(env,payload,key,now); await createContact(env,payload,key,now);
    expect(await count('contact_requests')).toBe(1); expect(await count('email_outbox')).toBe(1);
    const row = await first<{id:string}>(env.DB,'SELECT id FROM email_outbox');
    await deliverOutbox(env,row!.id,now,vi.fn<typeof fetch>().mockResolvedValue(new Response('',{status:503})));
    expect(await count('contact_requests')).toBe(1);
  });
  it('rejects cross-origin authenticated mutations',async () => {
    expect((await handleApi(new Request('https://example.com/api/admin/content',{method:'POST',headers:{origin:'https://evil.example'}}),env)).status).toBe(403);
  });
});

describe('booking administration',() => {
  it('admin bookings use the same integrity path and cancellation releases locks atomically',async () => {
    // Runs on the file-level pinned clock (see top): the 2026-10-08 booking is in
    // the future relative to Date.now(), which the cancel endpoint compares with.
    const b = await createD1Booking(env, { ...input, date: '2026-10-08' }, crypto.randomUUID(),'admin',now);
    const auth = await redeemMagicLink(env,await magicToken(),now);
    await env.DB.prepare('UPDATE admin_sessions SET expires_at = ?').bind(Date.now() + 3600000).run();
    const req = () => request(`/api/admin/bookings/${b.booking.id}/cancel`,'POST',{}, {cookie:sessionCookie(auth.token),'x-csrf-token':auth.csrf});
    expect((await handleApi(req(),env)).status).toBe(200);
    expect(await count('booking_slot_locks')).toBe(0);expect(await count('email_outbox')).toBe(5);
    const notices = await query<{event_type:string;recipient:string;payload:string}>(env.DB,
      "SELECT event_type,recipient,payload FROM email_outbox WHERE entity_id = ? AND event_type LIKE 'booking-cancellation%' ORDER BY event_type",b.booking.id);
    expect(notices.map(({event_type,recipient}) => ({event_type,recipient}))).toEqual([
      {event_type:'booking-cancellation',recipient:input.email},
      {event_type:'booking-cancellation-admin',recipient:'owner'},
    ]);
    expect(JSON.parse(notices[1].payload).replyTo).toBe(input.email);
    expect((await handleApi(req(),env)).status).toBe(409);expect(await count('email_outbox')).toBe(5);
  });
  it('keeps the booking and both notifications unchanged if the owner cancellation email cannot be queued',async () => {
    const b = await createD1Booking(env,{...input,date:'2026-10-08'},crypto.randomUUID(),'admin',now);
    const auth = await redeemMagicLink(env,await magicToken(),now);
    await env.DB.prepare('UPDATE admin_sessions SET expires_at = ?').bind(Date.now() + 3600000).run();
    await env.DB.prepare(`CREATE TRIGGER test_cancel_notification_failure BEFORE INSERT ON email_outbox
      WHEN NEW.event_type = 'booking-cancellation-admin' BEGIN SELECT RAISE(ABORT,'TEST_FAILURE'); END`).run();
    try {
      const response = await handleApi(request(`/api/admin/bookings/${b.booking.id}/cancel`,'POST',{},
        {cookie:sessionCookie(auth.token),'x-csrf-token':auth.csrf}),env);
      expect(response.status).toBe(503);
      expect((await first<{status:string}>(env.DB,'SELECT status FROM bookings WHERE id = ?',b.booking.id))?.status).toBe('confirmed');
      expect(await count('booking_slot_locks')).toBe(60);
      expect(await count('email_outbox')).toBe(3);
    } finally {
      await env.DB.prepare('DROP TRIGGER test_cancel_notification_failure').run();
    }
  });
});

describe('without Resend configuration',() => {
  const noEmail = () => ({...env,RESEND_API_KEY:undefined,EMAIL_FROM:undefined,EMAIL_REPLY_TO:undefined,ADMIN_EMAIL:undefined});
  it('stays healthy and reports email as not configured',async () => {
    const e = noEmail();
    expect((await handleApi(request('/api/health'),e)).status).toBe(200);
    expect(await (await handleApi(request('/api/config'),e)).json()).toMatchObject({emailConfigured:false,bookingEnabled:false});
  });
  it('keeps public booking closed with a controlled error and stores nothing',async () => {
    const response = await handleApi(request('/api/booking','POST',{...input,idempotencyKey:crypto.randomUUID(),turnstileToken:'t'}),noEmail());
    expect(response.status).toBe(503); expect(await response.json()).toEqual({error:'email_not_configured'});
    expect(await count('bookings')).toBe(0);
  });
  it('booking integrity core still persists bookings and locks; owner email waits untouched',async () => {
    const e = noEmail(), transport = vi.fn<typeof fetch>();
    const [a,b] = await Promise.allSettled([createD1Booking(e,input,crypto.randomUUID(),'admin',now),createD1Booking(e,input,crypto.randomUUID(),'admin',now)]);
    expect([a.status,b.status].sort()).toEqual(['fulfilled','rejected']);
    expect(await count('bookings')).toBe(1); expect(await count('booking_slot_locks')).toBe(60);
    const jobs = await query<{id:string;recipient:string}>(env.DB,'SELECT id,recipient FROM email_outbox ORDER BY event_type');
    expect(jobs.map(j => j.recipient)).toEqual(['owner','customer@example.com']);
    for (const job of jobs) await deliverOutbox(e,job.id,now,transport);
    vi.mocked(e.EMAIL_QUEUE.send).mockClear(); await recoverOutbox(e,now);
    expect(transport).not.toHaveBeenCalled(); expect(e.EMAIL_QUEUE.send).not.toHaveBeenCalled();
    const rows = await query<{status:string;attempts:number;first_attempt_at:number|null}>(env.DB,'SELECT status,attempts,first_attempt_at FROM email_outbox');
    expect(rows.every(r => r.status === 'pending' && r.attempts === 0 && r.first_attempt_at === null)).toBe(true);
  });
  it('stores contact messages durably and delivers them to ADMIN_EMAIL once configured',async () => {
    const key = crypto.randomUUID();
    expect(await createContact(noEmail(),{name:'Test Person',email:'customer@example.com',message:'Stored while email is off.'},key,now)).toEqual({ok:true});
    expect(await count('contact_requests')).toBe(1);
    const job = (await first<{id:string}>(env.DB,'SELECT id FROM email_outbox'))!;
    const transport = vi.fn<typeof fetch>().mockResolvedValue(Response.json({id:'resend-id'}));
    await deliverOutbox(env,job.id,now + 86_400_000 * 3,transport);
    expect(JSON.parse(String(transport.mock.calls[0][1]?.body)).to).toEqual(['owner@example.com']);
    expect((await first<{status:string}>(env.DB,'SELECT status FROM email_outbox'))?.status).toBe('sent');
  });
  it('admin login returns email_not_configured without creating links or sessions',async () => {
    vi.spyOn(globalThis,'fetch').mockResolvedValue(Response.json({success:true,hostname:'example.com',action:'admin-login'}));
    const response = await handleApi(request('/api/admin/login','POST',{email:'owner@example.com',turnstileToken:'t'}),noEmail());
    expect(response.status).toBe(503); expect(await response.json()).toEqual({error:'email_not_configured'});
    expect(await count('admin_magic_links')).toBe(0); expect(await count('admin_sessions')).toBe(0);
    expect((await handleApi(request('/api/admin/bookings'),noEmail())).status).toBe(401);
  });
});
