import { readFileSync,readdirSync } from 'node:fs';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createD1Booking, availableTimes, unreleasedServices } from '@/lib/cloudflare/booking';
import { createContact } from '@/lib/cloudflare/contact';
import { deliverOutbox, recoverOutbox } from '@/lib/cloudflare/outbox';
import { redeemMagicLink, requestMagicLink, requireSession, logout, sessionCookie } from '@/lib/cloudflare/auth';
import { handleApi } from '@/lib/cloudflare/api';
import { saveContent, loadContent } from '@/lib/cloudflare/content';
import { uploadImage } from '@/lib/cloudflare/media';
import { localInstant, localParts } from '@/lib/cloudflare/time';
import { getPageDefinition } from '@/lib/cms/pages';
import {bookingStatesOf} from '@/lib/services/status';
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
  const row = await first<{payload:string}>(env.DB,"SELECT payload FROM email_outbox WHERE event_type = 'admin-login'");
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
  it('cached public validation sees publication immediately and cannot leak drafts or caller mutations',async () => {
    const original = (await loadContent(env.DB,'etusivu')).content;
    await saveContent(env,'etusivu',original,0,true,now);
    const changed = structuredClone(original);
    (changed.hero as {title:string}).title = 'Only a draft';
    await saveContent(env,'etusivu',changed,1,false,now);
    expect((await loadContent(env.DB,'etusivu')).content).toEqual(original);
    expect((await loadContent(env.DB,'etusivu',true)).content).toEqual(changed);
    const draftReturned=(await loadContent(env.DB,'etusivu',true)).content;
    (draftReturned.hero as {title:string}).title='Draft caller mutation';
    expect((await loadContent(env.DB,'etusivu',true)).content).toEqual(changed);
    const returned = (await loadContent(env.DB,'etusivu')).content;
    (returned.hero as {title:string}).title = 'Caller mutation';
    expect((await loadContent(env.DB,'etusivu')).content).toEqual(original);
    await saveContent(env,'etusivu',changed,2,true,now);
    expect((await loadContent(env.DB,'etusivu')).content).toEqual(changed);
    // Even a direct database corruption invalidates the cache and fails closed.
    await env.DB.prepare("UPDATE content_entries SET published_value = ? WHERE key = 'etusivu'").bind(JSON.stringify({hero:{title:'invalid\nmultiline'}})).run();
    await expect(loadContent(env.DB,'etusivu')).rejects.toMatchObject({code:'content_invalid'});
    await env.DB.prepare("UPDATE content_entries SET draft = ? WHERE key = 'etusivu'").bind(JSON.stringify({hero:{title:'invalid\nmultiline'}})).run();
    await expect(loadContent(env.DB,'etusivu',true)).rejects.toMatchObject({code:'content_invalid'});
  });
  it('projects only live booking states while preserving legacy item semantics',async()=>{
    const baseline=await unreleasedServices(env.DB);
    const cases=[null,{items:null},{items:{status:'coming',booking:'fysioterapia'}},{items:[null,3,'text',{status:'',booking:'fysioterapia'}]},
      {items:[{status:'coming',booking:'fysioterapia',description:'large rich text '.repeat(1000)}]},
      {items:[{status:'hidden',booking:'fysioterapia'}]},{items:[{status:'available',booking:'fysioterapia'}]},
      {items:[{status:['hidden'],booking:'fysioterapia'},{status:'hidden',booking:['fysioterapia']}]},
      {items:[{status:12,booking:'fysioterapia'},{status:'unknown',booking:'fysioterapia'}]}];
    for(const content of cases){
      await env.DB.prepare("INSERT INTO content_entries(key,draft,published_value,version,updated_at,updated_by) VALUES('ura-ja-osaaminen','{}',?,1,?,'test') ON CONFLICT(key) DO UPDATE SET published_value=excluded.published_value").bind(JSON.stringify(content),now).run();
      const blocked=await unreleasedServices(env.DB);
      const expected=bookingStatesOf(content).some(item=>item.booking==='fysioterapia'&&item.status!=='available');
      expect(blocked.has('fysioterapia')).toBe(Boolean(expected)||baseline.has('fysioterapia'));
    }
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
    const bytes = new Uint8Array(readFileSync(new URL('../../public/images/johanna-muotokuva.jpg',import.meta.url)));
    const item = await uploadImage(env,bytes,'portrait.jpg','image/jpeg','Portrait');
    expect(item.width).toBeGreaterThan(199); expect(await env.MEDIA.get(item.url.slice('/media/'.length))).toBeTruthy();
  });
  it('rejects spoofed MIME and prevents referenced media deletion in D1',async () => {
    const bytes = new Uint8Array(readFileSync(new URL('../../public/images/johanna-muotokuva.jpg',import.meta.url)));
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
    expect(await count('booking_slot_locks')).toBe(0);expect(await count('email_outbox')).toBe(4);
    expect((await handleApi(req(),env)).status).toBe(409);expect(await count('email_outbox')).toBe(4);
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
