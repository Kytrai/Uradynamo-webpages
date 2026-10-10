// Controlled production verification against the REAL production bindings
// (D1 uradynamo-prod, R2 uradynamo-media-prod, Queue uradynamo-email-prod)
// through Wrangler remote bindings. It runs the same application functions the
// Worker runs (createD1Booking, createContact, uploadImage, deleteImage,
// handleApi), so integrity is proven on production data structures without any
// test bypass in the deployed Worker. Public booking and admin login are closed
// until email is configured, so this is the controlled test path.
//
// Every row it creates is marked (TEST_EMAIL) and removed in `finally` by exact
// id AND marker. Nothing else is modified. Requires an explicit flag:
//
//   npx esbuild scripts/production-verify.ts --bundle --platform=node --format=esm \
//     --packages=external --outfile=.wrangler/production-verify.mjs
//   node .wrangler/production-verify.mjs --confirm-production
import { writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { getPlatformProxy } from 'wrangler';
import { availabilityRange, createD1Booking } from '@/lib/cloudflare/booking';
import { createContact } from '@/lib/cloudflare/contact';
import { deleteImage, uploadImage } from '@/lib/cloudflare/media';
import { serveMedia } from '@/lib/cloudflare/media-route';
import { handleApi } from '@/lib/cloudflare/api';
import { first, query, type CloudflareEnv } from '@/lib/cloudflare/types';

if (!process.argv.includes('--confirm-production')) {
  console.error('Refusing to run: this writes marked test rows to PRODUCTION. Pass --confirm-production.');
  process.exit(1);
}
const TEST_EMAIL = 'tuotantotesti@example.invalid';
const TEST_NAME = 'TUOTANTOTESTI poistetaan';
const SERVICE = 'fysioterapia';
// Optional public origin of the deployed Worker (e.g. the temporary workers.dev
// URL or https://uradynamo.fi): adds checks through the real HTTPS routes.
const BASE_URL = process.env.BASE_URL?.replace(/\/+$/,'');
const config = '.wrangler/production-verify.jsonc';
writeFileSync(config,JSON.stringify({
  name:'uradynamo-production-verify',compatibility_date:'2026-10-01',compatibility_flags:['nodejs_compat'],
  d1_databases:[{binding:'DB',database_name:'uradynamo-prod',database_id:'00ef88e3-ae18-4769-9624-896b0d754316',remote:true}],
  r2_buckets:[{binding:'MEDIA',bucket_name:'uradynamo-media-prod',jurisdiction:'eu',remote:true}],
  queues:{producers:[{binding:'EMAIL_QUEUE',queue:'uradynamo-email-prod',remote:true}]},
}));

const proxy = await getPlatformProxy<CloudflareEnv>({configPath:config});
// Mirrors production configuration: no email settings.
const env = {...proxy.env,APP_BASE_URL:'https://uradynamo.fi',RATE_LIMIT_SECRET:'production-verify'} as CloudflareEnv;
const check = (condition: unknown,label: string) => { if (!condition) throw new Error(`FAIL ${label}`); console.log(`PASS ${label}`); };
const bookings: string[] = [], contacts: string[] = [], objects: string[] = [];
let mediaId: string | undefined;

function png(width: number,height: number,shade: number) {
  const table = Array.from({length:256},(_,n) => { let c = n; for (let k = 0;k < 8;k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (buf: Buffer) => { let c = 0xffffffff; for (const b of buf) c = table[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type: string,data: Buffer) => { const out = Buffer.alloc(12 + data.length); out.writeUInt32BE(data.length,0); out.write(type,4,'ascii');
    data.copy(out,8); out.writeUInt32BE(crc(Buffer.concat([Buffer.from(type,'ascii'),data])),8 + data.length); return out; };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(width,0); ihdr.writeUInt32BE(height,4); ihdr[8] = 8; ihdr[9] = 2;
  const raw = Buffer.alloc((width * 3 + 1) * height); for (let y = 0;y < height;y++) raw.fill(shade,y * (width * 3 + 1) + 1,(y + 1) * (width * 3 + 1));
  return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',ihdr),chunk('IDAT',deflateSync(raw)),chunk('IEND',Buffer.alloc(0))]);
}

try {
  // Health, configuration and admin lockout (no email configured).
  check((await handleApi(new Request('https://uradynamo.fi/api/health'),env)).status === 200,'D1 production schema reachable (/api/health)');
  const cfg = await (await handleApi(new Request('https://uradynamo.fi/api/config'),env)).json() as {emailConfigured:boolean;bookingEnabled:boolean};
  check(!cfg.emailConfigured && !cfg.bookingEnabled,'email not configured: booking and login disabled');
  check((await handleApi(new Request('https://uradynamo.fi/api/admin/bookings'),env)).status === 401,'unauthenticated admin API is 401');
  const login = await handleApi(new Request('https://uradynamo.fi/api/admin/login',{method:'POST',headers:{origin:'https://uradynamo.fi','content-type':'application/json'},body:JSON.stringify({email:'owner@uradynamo.fi'})}),env);
  check(login.status === 503 && (await login.json() as {error:string}).error === 'email_not_configured','admin login reports email_not_configured, no bypass');
  const publicBooking = await handleApi(new Request('https://uradynamo.fi/api/booking',{method:'POST',headers:{origin:'https://uradynamo.fi','content-type':'application/json'},body:'{}'}),env);
  check(publicBooking.status === 503,'public booking API closed until email is configured');

  // Booking integrity on production D1.
  const service = (await first<{id:string;duration_minutes:number;buffer_before:number;buffer_after:number}>(env.DB,'SELECT * FROM services WHERE slug = ?',SERVICE))!;
  const settings = (await first<{max_days_ahead:number}>(env.DB,'SELECT max_days_ahead FROM booking_settings WHERE id = 1'))!;
  const today = new Date().toISOString().slice(0,10), last = new Date(Date.now() + settings.max_days_ahead * 86_400_000).toISOString().slice(0,10);
  // Furthest-out open day: the least likely to matter if anything were visible.
  const day = (await availabilityRange(env.DB,service.id,today,last)).filter(d => d.slots.length >= 2).at(-1);
  check(day,`availability computed (${day?.date})`);
  const slot = {service:SERVICE,date:day!.date,time:day!.slots[0],name:TEST_NAME,email:TEST_EMAIL,notes:'automated production verification'};
  const keys = [crypto.randomUUID(),crypto.randomUUID()];
  const results = await Promise.allSettled(keys.map(key => createD1Booking(env,slot,key,'admin')));
  for (const r of results) if (r.status === 'fulfilled') bookings.push(r.value.booking.id);
  const rejected = results.find(r => r.status === 'rejected') as PromiseRejectedResult | undefined;
  check(bookings.length === 1 && rejected && [409].includes(rejected.reason.status),'two simultaneous same-slot bookings: exactly one succeeds, the other a clean 409');
  const winner = bookings[0], winnerKey = keys[results.findIndex(r => r.status === 'fulfilled')];
  const expectedLocks = service.duration_minutes + service.buffer_before + service.buffer_after;
  const row = await first<{status:string;starts_at:number;ends_at:number;timezone:string}>(env.DB,'SELECT status,starts_at,ends_at,timezone FROM bookings WHERE id = ?',winner);
  check(row?.status === 'confirmed' && row.timezone === 'Europe/Helsinki' && row.ends_at - row.starts_at === service.duration_minutes * 60_000,'booking row stored with UTC instants and Europe/Helsinki');
  check((await first<{n:number}>(env.DB,'SELECT count(*) AS n FROM booking_slot_locks WHERE booking_id = ?',winner))!.n === expectedLocks,`exactly ${expectedLocks} slot lock rows`);
  if (BASE_URL) {
    // The deployed Worker sees the same booking over real HTTPS.
    const status = await (await fetch(`${BASE_URL}/api/booking/status?key=${winnerKey}`)).json() as {status:string;booking?:{id:string}};
    check(status.status === 'confirmed' && status.booking?.id === winner,'HTTPS /api/booking/status returns the confirmed booking');
    const avail = await (await fetch(`${BASE_URL}/api/booking/availability?service=${SERVICE}&from=${day!.date}&to=${day!.date}`)).json() as {days:{slots:string[]}[]};
    check(!(avail.days[0]?.slots ?? []).includes(day!.slots[0]),'HTTPS availability no longer offers the booked slot');
  }
  const replay = await createD1Booking(env,slot,winnerKey,'admin');
  check(replay.replayed && replay.booking.id === winner,'idempotent retry returns the original booking');
  await createD1Booking(env,{...slot,time:day!.slots[1]},crypto.randomUUID(),'admin').then(
    b => { bookings.push(b.booking.id); check(false,'overlapping booking rejected'); },
    e => check(e.status === 409,'overlapping booking rejected (409)'));

  // Contact persistence.
  const contactKey = crypto.randomUUID();
  check((await createContact(env,{name:TEST_NAME,email:TEST_EMAIL,message:'Automaattinen tuotantotarkistus, poistetaan.'},contactKey)).ok,'contact accepted');
  const contact = await first<{id:string}>(env.DB,'SELECT id FROM contact_requests WHERE idempotency_key = ?',contactKey);
  if (contact) contacts.push(contact.id);
  check(contact,'contact message stored durably in D1');

  // Outbox and real Queue consumer without Resend: jobs were enqueued; the
  // deployed consumer must leave them pending without spending attempts.
  await new Promise(resolve => setTimeout(resolve,45_000));
  const jobs = await query<{status:string;attempts:number;first_attempt_at:number|null;recipient:string}>(env.DB,
    `SELECT status,attempts,first_attempt_at,recipient FROM email_outbox WHERE entity_id IN (${[...bookings,...contacts].map(() => '?').join(',')})`,...bookings,...contacts);
  check(jobs.length === 3 && jobs.every(j => j.status === 'pending' && j.attempts === 0 && j.first_attempt_at === null),
    '3 outbox jobs (2 booking + 1 contact) stay pending and untouched after the deployed Queue consumer ran');
  check(jobs.filter(j => j.recipient === 'owner').length === 2,'owner notifications resolve ADMIN_EMAIL only at delivery time');

  // R2 round trip: upload, metadata, delivery, replacement, delete.
  const image = png(240,240,0x3c);
  const item = await uploadImage(env,new Uint8Array(image),'tuotantotesti.png','image/png','Tuotantotesti');
  mediaId = item.id; objects.push(item.url.slice('/media/'.length));
  const stored = await env.MEDIA.head(objects[0]);
  check(stored?.size === image.length && stored?.httpMetadata?.contentType === 'image/png' && /immutable/.test(stored?.httpMetadata?.cacheControl ?? ''),'R2 object stored with type and immutable cache metadata');
  const meta = await first<{alt_text:string;width:number;height:number}>(env.DB,'SELECT alt_text,width,height FROM media WHERE id = ?',item.id);
  check(meta?.alt_text === 'Tuotantotesti' && meta.width === 240 && meta.height === 240,'media metadata row in D1');
  const served = await serveMedia(new Request(`https://uradynamo.fi${item.url}`),env);
  check(served.status === 200 && Buffer.from(await served.arrayBuffer()).equals(image),'media delivery returns the exact bytes');
  if (BASE_URL) {
    const http = await fetch(`${BASE_URL}${item.url}`);
    check(http.status === 200 && http.headers.get('content-type') === 'image/png' && /immutable/.test(http.headers.get('cache-control') ?? '')
      && Buffer.from(await http.arrayBuffer()).equals(image),'HTTPS /media delivery: exact bytes, image/png, immutable caching');
  }
  const replacement = await uploadImage(env,new Uint8Array(png(260,260,0x7a)),'tuotantotesti.png','image/png','Tuotantotesti',item.id);
  objects.push(replacement.url.slice('/media/'.length));
  check(replacement.id === item.id && replacement.url !== item.url && replacement.width === 260,'replacement uses a new immutable key for the same media id');
  await deleteImage(env,item.id); mediaId = undefined;
  check(!(await env.MEDIA.head(objects[1])) && !(await first(env.DB,'SELECT id FROM media WHERE id = ?',item.id)),'delete removes the current R2 object and its D1 row');
  if (BASE_URL) check((await fetch(`${BASE_URL}${replacement.url}`)).status === 404,'HTTPS /media returns 404 after delete');
} finally {
  // Remove only marked test data, by exact id AND marker.
  if (mediaId) await deleteImage(env,mediaId).catch(() => undefined);
  for (const key of objects) await env.MEDIA.delete(key).catch(() => undefined);
  const ids = [...bookings,...contacts];
  if (ids.length) {
    const marks = ids.map(() => '?').join(',');
    await env.DB.batch([
      env.DB.prepare(`DELETE FROM email_outbox WHERE entity_id IN (${marks}) AND (recipient = ? OR recipient = 'owner')`).bind(...ids,TEST_EMAIL),
      env.DB.prepare(`DELETE FROM bookings WHERE id IN (${bookings.map(() => '?').join(',') || 'NULL'}) AND customer_email = ?`).bind(...bookings,TEST_EMAIL),
      env.DB.prepare(`DELETE FROM contact_requests WHERE id IN (${contacts.map(() => '?').join(',') || 'NULL'}) AND email = ?`).bind(...contacts,TEST_EMAIL),
    ]);
  }
  const left = await first<{b:number;c:number;o:number;l:number}>(env.DB,`SELECT
    (SELECT count(*) FROM bookings WHERE customer_email = ?) AS b,(SELECT count(*) FROM contact_requests WHERE email = ?) AS c,
    (SELECT count(*) FROM email_outbox WHERE recipient = ?) AS o,
    (SELECT count(*) FROM booking_slot_locks WHERE booking_id NOT IN (SELECT id FROM bookings)) AS l`,TEST_EMAIL,TEST_EMAIL,TEST_EMAIL);
  const leftObjects = (await Promise.all(objects.map(key => env.MEDIA.head(key)))).filter(Boolean).length;
  console.log(`CLEANUP bookings=${left?.b} contacts=${left?.c} outbox=${left?.o} orphanLocks=${left?.l} r2Objects=${leftObjects}`);
  await proxy.dispose();
}
console.log('PRODUCTION VERIFY PASS');
