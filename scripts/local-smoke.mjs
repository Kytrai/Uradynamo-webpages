// Local Cloudflare runtime smoke test for the built Worker (run `npm run
// build:cloudflare` first). Uses a fresh, isolated local D1/R2 state, applies
// the versioned migrations, and runs with RESEND_API_KEY unset, exactly like
// production before email is configured. Never touches remote resources.
//
//   SMOKE_PORT=8799 node scripts/local-smoke.mjs
import { spawn, spawnSync } from 'node:child_process';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { rm } from 'node:fs/promises';
import { deflateSync } from 'node:zlib';

const port = process.env.SMOKE_PORT ?? '8787';
const base = `http://localhost:${port}`;
const state = '.wrangler/smoke-state';
const owner = 'smoke-owner@example.invalid';
const wrangler = (...args) => spawnSync(process.execPath,['node_modules/wrangler/bin/wrangler.js',...args],{encoding:'utf8'});
const sql = (command) => {
  const result = wrangler('d1','execute','DB','--local','--persist-to',state,'--json','--command',command);
  if (result.status !== 0) throw new Error(`local D1 command failed: ${result.stderr.slice(-400)}`);
  return JSON.parse(result.stdout)[0].results;
};
const check = (condition,label) => { if (!condition) throw new Error(`FAIL ${label}`); console.log(`PASS ${label}`); };

// Fresh local database from the versioned migrations only.
await rm(state,{recursive:true,force:true});
const migrate = wrangler('d1','migrations','apply','DB','--local','--persist-to',state);
check(migrate.status === 0,'fresh local D1 migrations apply');

// Local-only admin session fixture (a used magic link plus its session), so the
// smoke can drive the authenticated HTTP API without email.
const token = randomBytes(32).toString('hex'), csrf = randomBytes(32).toString('hex'), linkId = randomUUID(), now = Date.now();
sql(`INSERT INTO admin_magic_links(id,token_hash,email,expires_at,used_at,created_at) VALUES('${linkId}','${randomBytes(32).toString('hex')}','${owner}',${now},${now},${now});
  INSERT INTO admin_sessions(token_hash,email,csrf_token,expires_at,created_at,magic_link_id)
  VALUES('${createHash('sha256').update(token).digest('hex')}','${owner}','${csrf}',${now + 3_600_000},${now},'${linkId}')`);

const child = spawn(process.execPath,['node_modules/wrangler/bin/wrangler.js','dev','--local','--port',port,'--persist-to',state,
  '--var',`APP_BASE_URL:${base}`,'--var',`ADMIN_EMAIL:${owner}`,'--var','RESEND_API_KEY:','--var','EMAIL_FROM:',
  '--var','RATE_LIMIT_SECRET:local-smoke','--var','TURNSTILE_SECRET_KEY:local-smoke'],{stdio:['ignore','pipe','pipe']});
let output = '';
child.stdout.on('data',data => { output += data.toString(); });
child.stderr.on('data',data => { output += data.toString(); });

const admin = (path,method = 'GET',body,headers = {}) => fetch(`${base}${path}`,{method,headers:{origin:base,
  cookie:`__Host-uradynamo_session=${token}`,'x-csrf-token':csrf,...(body && !(body instanceof FormData) ? {'Content-Type':'application/json'} : {}),...headers},
  body:body instanceof FormData ? body : body ? JSON.stringify(body) : undefined});
let remaining;

function png(width,height) {
  const crcTable = Array.from({length:256},(_,n) => { let c = n; for (let k = 0;k < 8;k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (buf) => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type,data) => { const out = Buffer.alloc(12 + data.length); out.writeUInt32BE(data.length,0); out.write(type,4,'ascii');
    data.copy(out,8); out.writeUInt32BE(crc(Buffer.concat([Buffer.from(type,'ascii'),data])),8 + data.length); return out; };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(width,0); ihdr.writeUInt32BE(height,4); ihdr[8] = 8; ihdr[9] = 2;
  const raw = Buffer.alloc((width * 3 + 1) * height); for (let y = 0;y < height;y++) raw.fill(0x5a,y * (width * 3 + 1) + 1,(y + 1) * (width * 3 + 1));
  return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',ihdr),chunk('IDAT',deflateSync(raw)),chunk('IEND',Buffer.alloc(0))]);
}

try {
  let ready = false;
  for (let n = 0;n < 90 && !ready;n++) {
    try { ready = (await fetch(`${base}/api/health`,{signal:AbortSignal.timeout(2000)})).ok; } catch { /* starting */ }
    if (child.exitCode !== null) break;
    if (!ready) await new Promise(resolve => setTimeout(resolve,1000));
  }
  if (!ready) { console.error(output.replace(/(SECRET|KEY)[^\n]*/g,'$1=[redacted]').slice(-3000)); throw new Error('Local Worker did not become healthy'); }

  // Frontend, direct route refresh, static assets and public API.
  for (const path of ['/','/ura-ja-osaaminen','/opetus-ja-koulutus','/fysioterapia-ja-toimintakyky','/liike-ja-hyvinvointi','/uradynamo',
    '/yhteystiedot','/tietosuoja','/ajanvaraus','/admin/login','/robots.txt','/sitemap.xml','/brand/uradynamo-mark.svg','/api/health','/api/booking/services']) {
    check((await fetch(`${base}${path}`)).status === 200,`GET ${path}`);
  }
  const unknown = await fetch(`${base}/api/unknown`);
  check(unknown.status === 404 && unknown.headers.get('content-type')?.includes('application/json'),'unknown /api/* is JSON 404, never the frontend');
  check([302,303,307,308].includes((await fetch(`${base}/admin/varaukset`,{redirect:'manual'})).status),'admin page refresh without session redirects to login');
  check((await fetch(`${base}/no-such-page`)).status === 404,'unknown page is 404');

  // Missing Resend: healthy, honest, no bypass.
  check((await (await fetch(`${base}/api/config`)).json()).emailConfigured === false,'config reports email not configured');
  const booking = await fetch(`${base}/api/booking`,{method:'POST',headers:{origin:base,'Content-Type':'application/json'},body:'{}'});
  check(booking.status === 503 && (await booking.json()).error === 'email_not_configured','public booking closed: email_not_configured');
  const login = await fetch(`${base}/api/admin/login`,{method:'POST',headers:{origin:base,'Content-Type':'application/json'},body:JSON.stringify({email:owner})});
  check(login.status === 503 && (await login.json()).error === 'email_not_configured','admin login: email_not_configured');
  const bookingPage = await (await fetch(`${base}/ajanvaraus`)).text();
  check(bookingPage.includes('Ajanvaraus ei ole juuri nyt käytettävissä') && !/sähköpostiisi|Vahvistus lähetetään/.test(bookingPage),'booking page shows unavailable state, no email promise');

  // Admin authorization.
  for (const path of ['/api/admin/bookings','/api/admin/media','/api/admin/content?key=etusivu','/api/admin/availability','/api/admin/outbox']) {
    check((await fetch(`${base}${path}`)).status === 401,`unauthenticated ${path} is 401`);
  }
  check((await admin('/api/admin/session')).status === 200,'valid session accepted');
  check((await admin('/api/admin/availability','POST',{weekday:1,start:'08:00',end:'09:00'},{'x-csrf-token':'wrong'})).status === 403,'mutation without CSRF token rejected');
  check((await admin('/api/admin/availability','POST',{weekday:1,start:'08:00',end:'09:00'},{origin:'https://evil.example'})).status === 403,'cross-origin mutation rejected');

  // Availability and booking integrity over HTTP (shared createD1Booking path).
  const avail = await (await fetch(`${base}/api/booking/availability?service=fysioterapia`)).json();
  const day = avail.days.find(d => d.slots.length >= 2);
  check(Boolean(day),'availability computed server-side');
  const slot = {service:'fysioterapia',date:day.date,time:day.slots[0],name:'Smoke Test',email:'smoke@example.invalid'};
  const [a,b] = await Promise.all([admin('/api/admin/bookings','POST',{...slot,idempotencyKey:randomUUID()}),admin('/api/admin/bookings','POST',{...slot,idempotencyKey:randomUUID()})]);
  check([a.status,b.status].sort().join() === '201,409','two simultaneous same-slot bookings: exactly one succeeds, other 409');
  const created = (await (a.status === 201 ? a : b).json()).booking;
  const confirmed = async () => (await (await admin('/api/admin/bookings?filter=all')).json()).bookings.filter(row => row.status === 'confirmed');
  check((await confirmed()).length === 1,'exactly 1 booking stored');
  const key = randomUUID();
  const first = await admin('/api/admin/bookings','POST',{...slot,time:day.slots.at(-1),idempotencyKey:key});
  const replay = await admin('/api/admin/bookings','POST',{...slot,time:day.slots.at(-1),idempotencyKey:key});
  remaining = (await first.json()).booking.id;
  check(first.status === 201 && replay.status === 201 && (await replay.json()).booking.id === remaining,'idempotent retry returns the original booking');
  const overlap = await admin('/api/admin/bookings','POST',{...slot,time:day.slots[1],idempotencyKey:randomUUID()});
  check(overlap.status === 409,'overlapping booking rejected');
  check((await admin(`/api/admin/bookings/${created.id}/cancel`,'POST',{})).status === 200,'admin cancellation succeeds');
  const remainingRows = await confirmed();
  check(remainingRows.length === 1 && remainingRows[0].id === remaining,'only the other booking remains confirmed');
  check((await (await fetch(`${base}/api/booking/availability?service=fysioterapia&from=${day.date}&to=${day.date}`)).json()).days[0]?.slots.includes(day.slots[0]),'cancelled slot is available again');

  // Availability administration.
  check((await admin('/api/admin/availability','POST',{date:day.date,kind:'closed',wholeDay:true,reason:'smoke'})).status === 200,'closed day exception saved');
  check((await (await fetch(`${base}/api/booking/availability?service=fysioterapia&from=${day.date}&to=${day.date}`)).json()).days.length === 0,'closed day has no slots');

  // CMS publish appears on the public page.
  const content = await (await admin('/api/admin/content?key=etusivu')).json();
  const title = `Smoke ${randomUUID().slice(0,8)}`;
  const saved = await admin('/api/admin/content','POST',{key:'etusivu',version:content.version,publish:true,content:{...content.content,hero:{...content.content.hero,title}}});
  check(saved.status === 200 && (await (await fetch(`${base}/`)).text()).includes(title),'CMS publish is served on the public page');
  const stale = await admin('/api/admin/content','POST',{key:'etusivu',version:content.version,content:content.content});
  check(stale.status === 409,'stale CMS version rejected');

  // R2 media round trip through the Worker.
  const image = png(240,240), form = new FormData();
  form.append('file',new File([image],'smoke.png',{type:'image/png'})); form.append('alt','Smoke test');
  const upload = await admin('/api/admin/media','POST',form);
  const item = (await upload.json()).item;
  check(upload.status === 201 && /^\/media\/media\/[0-9a-f-]{36}\.png$/.test(item.url),'image upload stored under a server-generated key');
  const served = await fetch(`${base}${item.url}`);
  check(served.status === 200 && served.headers.get('content-type') === 'image/png' && /immutable/.test(served.headers.get('cache-control') ?? '')
    && Buffer.from(await served.arrayBuffer()).equals(image),'R2 object served byte-identical with immutable caching');
  check((await admin(`/api/admin/media/${item.id}`,'PATCH',{alt:'Muutettu'})).status === 200,'media metadata updated');
  const bad = new FormData(); bad.append('file',new File([Buffer.from('MZ not an image')],'evil.png',{type:'image/png'}));
  check((await admin('/api/admin/media','POST',bad)).status === 422,'non-image upload rejected');
  check((await admin(`/api/admin/media/${item.id}`,'DELETE')).status === 200 && (await fetch(`${base}${item.url}`)).status === 404,'media delete removes the R2 object');
} finally {
  // Stop wrangler and its workerd children (only the processes this script started).
  if (process.platform === 'win32') spawnSync('taskkill',['/PID',String(child.pid),'/T','/F']);
  else child.kill('SIGTERM');
}

// Direct D1 assertions only after the Worker has stopped: a second process must
// not open the local state while workerd is using it.
await new Promise(resolve => setTimeout(resolve,2000));
const lockOwners = sql('SELECT booking_id, count(*) AS n FROM booking_slot_locks GROUP BY booking_id');
check(lockOwners.length === 1 && lockOwners[0].booking_id === remaining && lockOwners[0].n === 60,
  'exactly 60 lock rows, all owned by the one confirmed 60-minute booking (cancelled booking released its 60)');
check(sql("SELECT count(*) AS n FROM email_outbox WHERE status = 'pending' AND attempts = 0 AND first_attempt_at IS NULL")[0].n === 5
  && sql('SELECT count(*) AS n FROM email_outbox')[0].n === 5,'all 5 email jobs (2+2 confirmations, 1 cancellation) wait untouched without Resend');
check(sql('SELECT count(*) AS n FROM admin_magic_links')[0].n === 1,'admin login attempt created no magic link');
console.log('LOCAL SMOKE PASS');
