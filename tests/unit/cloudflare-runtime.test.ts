import { readFileSync,readdirSync } from 'node:fs';
import { build } from 'esbuild';
import { Miniflare,convertV4MiniflareOptions } from 'miniflare';
import { afterAll,beforeAll,expect,it } from 'vitest';
import { localParts,addLocalDays } from '@/lib/cloudflare/time';
let runtime:Miniflare;
const providerKeys:string[] = [];
beforeAll(async () => {
  const bundle = await build({stdin:{contents:`import {handleApi} from './src/lib/cloudflare/api'; import {deliverOutbox} from './src/lib/cloudflare/outbox';
    export default {fetch:handleApi,async queue(batch,env) {for (const message of batch.messages) {await deliverOutbox(env,message.body.outboxId);message.ack();}}};`,resolveDir:process.cwd(),loader:'ts'},
    bundle:true,write:false,format:'esm',platform:'browser',target:'es2022',external:['node:*'],tsconfig:'tsconfig.json'});
  runtime = new Miniflare(convertV4MiniflareOptions({modules:true,script:bundle.outputFiles[0].text,
    compatibilityDate:'2026-10-06',compatibilityFlags:['nodejs_compat'],d1Databases:['DB'],r2Buckets:['MEDIA'],
    bindings:{ADMIN_EMAIL:'owner@example.com',EMAIL_FROM:'sender@example.com',APP_BASE_URL:'https://example.com',
      TURNSTILE_SECRET_KEY:'test-only-secret',RATE_LIMIT_SECRET:'test-only-rate',RESEND_API_KEY:'test-only-resend'},
    queueProducers:{EMAIL_QUEUE:'runtime-test-email'},
    queueConsumers:{'runtime-test-email':{maxBatchSize:1,maxBatchTimeout:0}},
    outboundService:async request => {
      if (new URL(request.url).hostname === 'api.resend.com') {
        providerKeys.push(request.headers.get('Idempotency-Key') ?? '');
        return new Response(JSON.stringify({id:'runtime-provider-id'}),{headers:{'Content-Type':'application/json'}});
      }
      const value = await request.json() as {response:string};
      return new Response(JSON.stringify({success:true,hostname:'example.com',action:value.response.split(':')[0]}),{headers:{'Content-Type':'application/json'}});
    },
  }));
  const db = await runtime.getD1Database('DB'), dir = new URL('../../migrations/',import.meta.url);
  for (const file of readdirSync(dir).filter(f => f.endsWith('.sql')).sort()) {
    const sql = readFileSync(new URL(file,dir),'utf8').replace(/^--.*$/gm,'');
    for (const statement of sql.split(/;\s*(?=(?:CREATE|INSERT|PRAGMA|DROP)\b|$)/).filter(s => s.trim())) await db.prepare(statement.trim() + ';').run();
  }
},60_000);
afterAll(async () => {await runtime?.dispose();});
it('runs real bundled public APIs and concurrent bookings inside workerd',async () => {
  const db = await runtime.getD1Database('DB');
  const from = addLocalDays(localParts(Date.now()).date,2), to = addLocalDays(from,10);
  const availability = await runtime.dispatchFetch(`https://example.com/api/booking/availability?service=fysioterapia&from=${from}&to=${to}`);
  expect(availability.status).toBe(200);
  const {days} = await availability.json() as {days:{date:string;slots:string[]}[]};
  expect(days.length).toBeGreaterThan(0);
  // Migration 0006 + default content: services that are coming are refused by the real API.
  for (const slug of ['uraohjaus','erityinen-tuki','hieronta','urheiluhieronta'])
    expect((await runtime.dispatchFetch(`https://example.com/api/booking/availability?service=${slug}&from=${from}&to=${to}`)).status).toBe(404);
  const submit = () => runtime.dispatchFetch('https://example.com/api/booking',{method:'POST',headers:{origin:'https://example.com','Content-Type':'application/json'},
    body:JSON.stringify({service:'fysioterapia',date:days[0].date,time:days[0].slots[0],name:'Runtime Test',email:'test@example.com',
      idempotencyKey:crypto.randomUUID(),turnstileToken:'booking:test'})});
  const result = await Promise.all([submit(),submit()]);
  expect(result.map(r => r.status).sort()).toEqual([201,409]);
  expect(await db.prepare('SELECT count(*) AS n FROM bookings').first('n')).toBe(1);
  expect(await db.prepare('SELECT count(*) AS n FROM booking_slot_locks').first('n')).toBe(60);
  expect(await db.prepare('SELECT count(*) AS n FROM email_outbox').first('n')).toBe(2);
  for (let attempt = 0;attempt < 30;attempt++) {
    if (await db.prepare("SELECT count(*) AS n FROM email_outbox WHERE status = 'sent'").first('n') === 2) break;
    await new Promise(resolve => setTimeout(resolve,100));
  }
  expect(await db.prepare("SELECT count(*) AS n FROM email_outbox WHERE status = 'sent'").first('n')).toBe(2);
  expect(providerKeys).toHaveLength(2);expect(providerKeys.some(key => key.startsWith('booking-confirmation/'))).toBe(true);
  expect((await runtime.dispatchFetch('https://example.com/api/admin/bookings')).status).toBe(401);
  const unknown = await runtime.dispatchFetch('https://example.com/api/unknown');
  expect(unknown.status).toBe(404);expect(unknown.headers.get('Content-Type')).toContain('application/json');
},60_000);
