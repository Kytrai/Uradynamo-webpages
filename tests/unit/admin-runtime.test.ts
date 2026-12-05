// Comprehensive admin tests: the real bundled Worker API in workerd (Miniflare)
// with D1 + R2 from the versioned migrations. Covers sign-in (password and
// email link), lockout, sessions, CSRF/origin, the forced password change of
// the default account, account changes, authorization of every admin endpoint,
// and each admin feature (content, media, videos, availability, services,
// settings, bookings, outbox).
import { readFileSync, readdirSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { build } from 'esbuild';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { hashPassword, verifyPassword } from '@/lib/cloudflare/password';
import { addLocalDays, localParts } from '@/lib/cloudflare/time';

const ORIGIN = 'https://example.com';
const OWNER = 'owner@example.com';
let runtime: Miniflare, noEmail: Miniflare;
let db: D1Database;
const sentEmails: { to: string[]; text: string }[] = [];

async function bundle() {
  const result = await build({stdin:{contents:`import {handleApi} from './src/lib/cloudflare/api'; import {deliverOutbox} from './src/lib/cloudflare/outbox';
    export default {fetch:handleApi,async queue(batch,env) {for (const message of batch.messages) {await deliverOutbox(env,message.body.outboxId);message.ack();}}};`,
    resolveDir:process.cwd(),loader:'ts'},bundle:true,write:false,format:'esm',platform:'browser',target:'es2022',external:['node:*'],tsconfig:'tsconfig.json'});
  return result.outputFiles[0].text;
}

async function start(script: string, bindings: Record<string,string>, queue: string) {
  const mf = new Miniflare(convertV4MiniflareOptions({modules:true,script,compatibilityDate:'2026-10-06',compatibilityFlags:['nodejs_compat'],
    d1Databases:['DB'],r2Buckets:['MEDIA'],bindings,
    queueProducers:{EMAIL_QUEUE:queue},queueConsumers:{[queue]:{maxBatchSize:1,maxBatchTimeout:0}},
    outboundService:async request => {
      if (new URL(request.url).hostname === 'api.resend.com') {
        const body = await request.json() as {to:string[];text:string};
        sentEmails.push({to:body.to,text:body.text});
        return Response.json({id:'provider-id'});
      }
      // Turnstile siteverify: tokens look like "<action>:ok"; anything else fails.
      const {response} = await request.json() as {response:string};
      const [action,verdict] = response.split(':');
      return Response.json({success:verdict === 'ok',hostname:'example.com',action});
    },
  }));
  const database = await mf.getD1Database('DB') as unknown as D1Database, dir = new URL('../../migrations/',import.meta.url);
  for (const file of readdirSync(dir).filter(f => f.endsWith('.sql')).sort()) {
    const sql = readFileSync(new URL(file,dir),'utf8').replace(/^--.*$/gm,'');
    for (const statement of sql.split(/;\s*(?=(?:CREATE|INSERT|PRAGMA|DROP)\b|$)/).filter(s => s.trim())) await database.prepare(statement.trim() + ';').run();
  }
  return {mf,database};
}

beforeAll(async () => {
  const script = await bundle();
  const base = {APP_BASE_URL:ORIGIN,TURNSTILE_SECRET_KEY:'test-only-secret',RATE_LIMIT_SECRET:'test-only-rate'};
  ({mf:runtime,database:db} = await start(script,{...base,ADMIN_EMAIL:OWNER,EMAIL_FROM:'sender@example.com',RESEND_API_KEY:'test-only-resend'},'admin-test-email'));
  ({mf:noEmail} = await start(script,base,'admin-test-email-off'));
},90_000);
afterAll(async () => { await runtime?.dispose(); await noEmail?.dispose(); });

beforeEach(async () => {
  sentEmails.length = 0;
  await db.batch(['admin_sessions','admin_magic_links','email_outbox','audit_log','rate_limits','booking_slot_locks','bookings',
    'content_revisions','content_entries','videos','media'].map(t => db.prepare(`DELETE FROM ${t}`)));
  await db.prepare("DELETE FROM admin_users WHERE id <> 'default-admin'").run();
});

// ---------------------------------------------------------------------------
type Call = { method?: string; body?: unknown; cookie?: string | null; csrf?: string | null; origin?: string | null; headers?: Record<string,string>; on?: Miniflare };
async function call(path: string, {method,body,cookie,csrf,origin = ORIGIN,headers = {},on = runtime}: Call = {}) {
  const h: Record<string,string> = {...headers};
  if (origin) h.origin = origin;
  if (cookie) h.cookie = `__Host-uradynamo_session=${cookie}`;
  if (csrf) h['x-csrf-token'] = csrf;
  let payload: unknown;
  if (body instanceof FormData) {
    // Serialise like a browser: multipart body plus its boundary header.
    const encoded = new Response(body);
    h['content-type'] = encoded.headers.get('content-type')!;
    payload = new Uint8Array(await encoded.arrayBuffer());
  } else if (body instanceof Uint8Array) payload = body;
  else if (body !== undefined) { payload = JSON.stringify(body); h['content-type'] = 'application/json'; }
  const response = await on.dispatchFetch(`${ORIGIN}${path}`,{method:method ?? (body === undefined ? 'GET' : 'POST'),headers:h,body:payload as never});
  const text = await response.text();
  let json: Record<string,unknown> = {};
  try { json = JSON.parse(text); } catch { /* not JSON */ }
  return {status:response.status,json,text,headers:response.headers};
}

async function createAdmin(email: string, password: string, mustChange = false) {
  const id = crypto.randomUUID(), now = Date.now();
  await db.prepare('INSERT INTO admin_users(id,email,password_hash,must_change_password,created_at,updated_at) VALUES(?,?,?,?,?,?)')
    .bind(id,email,await hashPassword(password),mustChange ? 1 : 0,now,now).run();
  return id;
}
const login = (email: string, password: string, extra: Partial<Call> & {turnstile?: string} = {}) =>
  call('/api/admin/password-login',{body:{email,password,turnstileToken:extra.turnstile ?? 'admin-login:ok'},...extra});
function sessionToken(headers: { get(name: string): string | null }) {
  const cookie = headers.get('set-cookie') ?? '';
  return /__Host-uradynamo_session=([a-f0-9]{64})/.exec(cookie)?.[1] ?? null;
}
async function signIn(email: string, password: string) {
  const response = await login(email,password);
  expect(response.status,JSON.stringify(response.json)).toBe(200);
  return {cookie:sessionToken(response.headers)!,csrf:response.json.csrf as string};
}
const count = async (sql: string, ...values: unknown[]) => Number(await db.prepare(sql).bind(...values).first('n'));

const PASSWORD = 'Kesäpäivä ja kolme kissaa';
const NEW_PASSWORD = 'Talvi-ilta, kaksi koiraa ja kuu';

function png(width: number, height: number) {
  const table = Array.from({length:256},(_,n) => { let c = n; for (let k = 0;k < 8;k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (buf: Buffer) => { let c = 0xffffffff; for (const b of buf) c = table[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type: string, data: Buffer) => { const out = Buffer.alloc(12 + data.length); out.writeUInt32BE(data.length,0); out.write(type,4,'ascii');
    data.copy(out,8); out.writeUInt32BE(crc(Buffer.concat([Buffer.from(type,'ascii'),data])),8 + data.length); return out; };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(width,0); ihdr.writeUInt32BE(height,4); ihdr[8] = 8; ihdr[9] = 2;
  const raw = Buffer.alloc((width * 3 + 1) * height); for (let y = 0;y < height;y++) raw.fill(0x5a,y * (width * 3 + 1) + 1,(y + 1) * (width * 3 + 1));
  return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',ihdr),chunk('IDAT',deflateSync(raw)),chunk('IEND',Buffer.alloc(0))]);
}

// ---------------------------------------------------------------------------
describe('default admin account', () => {
  it('exists after migrations with a forced password change and only a strong hash', async () => {
    const row = await db.prepare("SELECT * FROM admin_users WHERE id = 'default-admin'").first<{email:string;password_hash:string;must_change_password:number}>();
    expect(row?.email).toBe('admin@uradynamo.fi');
    expect(row?.must_change_password).toBe(1);
    expect(row?.password_hash).toMatch(/^pbkdf2-sha256\$100000\$[A-Za-z0-9+/=]{24}\$[A-Za-z0-9+/=]{44}$/);
    // Common guesses do not open it.
    for (const guess of ['admin','password','salasana','uradynamo','Uradynamo2026!','admin@uradynamo.fi']) {
      expect(await verifyPassword(guess,row!.password_hash)).toBe(false);
    }
  });
  it('the repository contains no plaintext password next to the hash', () => {
    const sql = readFileSync(new URL('../../migrations/0004_admin_accounts.sql',import.meta.url),'utf8');
    expect(sql.match(/pbkdf2-sha256\$/g)?.length).toBe(2); // CHECK pattern + the one hash
    expect(sql).not.toMatch(/password\s*[:=]\s*['"][^'"]+['"]/i);
  });
});

describe('password sign-in', () => {
  it('signs in with a secure session cookie, CSRF token and audit entry', async () => {
    const id = await createAdmin('omistaja@example.com',PASSWORD);
    const response = await login('omistaja@example.com',PASSWORD);
    expect(response.status).toBe(200);
    expect(response.json).toMatchObject({ok:true,mustChangePassword:false});
    expect(response.json.csrf).toMatch(/^[a-f0-9]{64}$/);
    const cookie = response.headers.get('set-cookie')!;
    for (const part of ['__Host-uradynamo_session=','HttpOnly','Secure','SameSite=Strict','Path=/']) expect(cookie).toContain(part);
    expect(await count("SELECT count(*) AS n FROM admin_sessions WHERE admin_user_id = ? AND auth_method = 'password'",id)).toBe(1);
    expect(await count("SELECT count(*) AS n FROM audit_log WHERE action = 'admin.login' AND actor = ?",id)).toBe(1);
    // The session is stored only as a hash.
    expect(await count('SELECT count(*) AS n FROM admin_sessions WHERE token_hash = ?',sessionToken(response.headers))).toBe(0);
    const me = await call('/api/admin/session',{cookie:sessionToken(response.headers)});
    expect(me.json).toMatchObject({email:'omistaja@example.com',mustChangePassword:false});
  });
  it('accepts the email in any letter case and with surrounding spaces', async () => {
    await createAdmin('omistaja@example.com',PASSWORD);
    expect((await login('  OMISTAJA@Example.com ',PASSWORD)).status).toBe(200);
  });
  it('answers wrong password, unknown email and malformed input identically', async () => {
    await createAdmin('omistaja@example.com',PASSWORD);
    const responses = [
      await login('omistaja@example.com','väärä salasana'),
      await login('ei-ole@example.com',PASSWORD),
      await login('omistaja@example.com',''),
      await call('/api/admin/password-login',{body:{email:42,turnstileToken:'admin-login:ok'}}),
    ];
    for (const r of responses) { expect(r.status).toBe(401); expect(r.json).toEqual({error:'invalid_login'}); }
    expect(await count('SELECT count(*) AS n FROM admin_sessions')).toBe(0);
  });
  it('requires a valid human check (Turnstile) for the sign-in action', async () => {
    await createAdmin('omistaja@example.com',PASSWORD);
    for (const turnstile of ['admin-login:fail','booking:ok','']) {
      const r = await login('omistaja@example.com',PASSWORD,{turnstile});
      expect(r.status).toBe(403); expect(r.json.error).toBe('turnstile_failed');
    }
    expect(await count('SELECT count(*) AS n FROM admin_sessions')).toBe(0);
  });
  it('rejects cross-site and non-JSON requests', async () => {
    await createAdmin('omistaja@example.com',PASSWORD);
    expect((await login('omistaja@example.com',PASSWORD,{origin:'https://evil.example'})).status).toBe(403);
    expect((await login('omistaja@example.com',PASSWORD,{origin:null})).status).toBe(403);
    const form = await call('/api/admin/password-login',{method:'POST',body:new TextEncoder().encode('email=a&password=b'),headers:{'content-type':'application/x-www-form-urlencoded'}});
    expect(form.status).toBe(400);
  });
  it('locks the account for 15 minutes after 5 wrong passwords, without revealing it', async () => {
    const id = await createAdmin('omistaja@example.com',PASSWORD);
    for (let i = 0;i < 5;i++) expect((await login('omistaja@example.com',`väärä ${i}`)).status).toBe(401);
    const locked = await db.prepare('SELECT locked_until FROM admin_users WHERE id = ?').bind(id).first<number>('locked_until');
    expect(locked! - Date.now()).toBeGreaterThan(14 * 60_000);
    // Even the right password is refused during the lock, with the same answer.
    const during = await login('omistaja@example.com',PASSWORD);
    expect(during.status).toBe(401); expect(during.json).toEqual({error:'invalid_login'});
    expect(await count("SELECT count(*) AS n FROM audit_log WHERE action = 'admin.locked'")).toBe(1);
    // After the lock expires the right password works and the counter resets.
    await db.prepare('UPDATE admin_users SET locked_until = ? WHERE id = ?').bind(Date.now() - 1,id).run();
    await db.prepare('DELETE FROM rate_limits').run();
    expect((await login('omistaja@example.com',PASSWORD)).status).toBe(200);
    expect(await db.prepare('SELECT failed_attempts FROM admin_users WHERE id = ?').bind(id).first('failed_attempts')).toBe(0);
  });
  it('limits sign-in attempts per IP address (10 per 15 minutes)', async () => {
    // The limiter uses fixed 15-minute windows of the Worker's real clock. All 11
    // attempts must land in ONE window, so never start in the last 15 s of one.
    const windowMs = 15 * 60_000, left = windowMs - (Date.now() % windowMs);
    if (left < 15_000) await new Promise((r) => setTimeout(r, left + 500));
    for (let i = 0;i < 10;i++) expect((await login(`x${i}@example.com`,'väärä')).status).toBe(401);
    const limited = await login('x@example.com','väärä');
    expect(limited.status).toBe(429); expect(limited.json.error).toBe('rate_limited');
  }, 40_000);
  it('works while email (Resend) is not configured; the email link then reports it honestly', async () => {
    const otherDb = await noEmail.getD1Database('DB') as unknown as D1Database;
    await otherDb.prepare('DELETE FROM rate_limits').run();
    const now = Date.now();
    await otherDb.prepare("INSERT OR REPLACE INTO admin_users(id,email,password_hash,created_at,updated_at) VALUES('no-email','omistaja@example.com',?,?,?)")
      .bind(await hashPassword(PASSWORD),now,now).run();
    expect((await login('omistaja@example.com',PASSWORD,{on:noEmail})).status).toBe(200);
    const link = await call('/api/admin/login',{body:{email:'omistaja@example.com',turnstileToken:'admin-login:ok'},on:noEmail});
    expect(link.status).toBe(503); expect(link.json.error).toBe('email_not_configured');
  });
});

describe('sessions and authorization of every admin endpoint', () => {
  const id = crypto.randomUUID();
  const endpoints: [string,string][] = [
    ['GET','/api/admin/session'],['GET','/api/admin/account'],['GET','/api/admin/bookings'],['GET','/api/admin/outbox'],
    ['GET','/api/admin/content?key=etusivu'],['GET','/api/admin/content/revisions?key=etusivu'],['GET','/api/admin/media'],
    ['GET','/api/admin/videos'],['GET','/api/admin/availability'],['GET','/api/admin/services'],['GET','/api/admin/settings'],
    ['POST','/api/admin/account'],['POST','/api/admin/logout'],['POST','/api/admin/bookings'],['POST',`/api/admin/bookings/${id}/cancel`],
    ['POST','/api/admin/content'],['POST','/api/admin/media'],['PATCH',`/api/admin/media/${id}`],['DELETE',`/api/admin/media/${id}`],
    ['POST','/api/admin/videos'],['PUT',`/api/admin/videos/${id}/upload`],['POST',`/api/admin/videos/${id}/complete`],['DELETE',`/api/admin/videos/${id}`],
    ['POST','/api/admin/availability'],['POST','/api/admin/services'],['POST','/api/admin/settings'],
  ];
  it('every endpoint answers 401 without a session, with a forged cookie, or a malformed one', async () => {
    for (const [method,path] of endpoints) {
      for (const cookie of [null,'a'.repeat(64),'not-a-token']) {
        const r = await call(path,{method,cookie,body:method === 'GET' ? undefined : {}});
        expect(r.status,`${method} ${path} cookie=${cookie}`).toBe(401);
      }
    }
  });
  it('expired, signed-out and deleted-account sessions are refused', async () => {
    const user = await createAdmin('omistaja@example.com',PASSWORD);
    const a = await signIn('omistaja@example.com',PASSWORD);
    await db.prepare('UPDATE admin_sessions SET expires_at = ?').bind(Date.now() - 1).run();
    expect((await call('/api/admin/session',{cookie:a.cookie})).status).toBe(401);

    const b = await signIn('omistaja@example.com',PASSWORD);
    expect((await call('/api/admin/logout',{body:{},cookie:b.cookie,csrf:b.csrf})).status).toBe(200);
    expect((await call('/api/admin/session',{cookie:b.cookie})).status).toBe(401);

    const c = await signIn('omistaja@example.com',PASSWORD);
    await db.prepare('DELETE FROM admin_users WHERE id = ?').bind(user).run();
    expect((await call('/api/admin/session',{cookie:c.cookie})).status).toBe(401);
    expect(await count('SELECT count(*) AS n FROM admin_sessions WHERE admin_user_id = ?',user)).toBe(0);
  });
  it('every change needs the session CSRF token and the site origin', async () => {
    await createAdmin('omistaja@example.com',PASSWORD);
    const s = await signIn('omistaja@example.com',PASSWORD);
    for (const [method,path] of endpoints.filter(([m]) => m !== 'GET')) {
      expect((await call(path,{method,body:{},cookie:s.cookie})).status,`${method} ${path} without CSRF`).toBe(403);
      expect((await call(path,{method,body:{},cookie:s.cookie,csrf:'b'.repeat(64)})).status,`${method} ${path} wrong CSRF`).toBe(403);
      expect((await call(path,{method,body:{},cookie:s.cookie,csrf:s.csrf,origin:'https://evil.example'})).status,`${method} ${path} cross-site`).toBe(403);
    }
  });
  it('the password hash never appears in any admin response', async () => {
    await createAdmin('omistaja@example.com',PASSWORD);
    const s = await signIn('omistaja@example.com',PASSWORD);
    for (const [,path] of endpoints.filter(([m]) => m === 'GET')) {
      const r = await call(path,{cookie:s.cookie});
      expect(r.text,path).not.toContain('pbkdf2');
      expect(r.text,path).not.toContain('password_hash');
    }
  });
});

describe('default-account flow: forced password change', () => {
  it('only the account page works until the password is changed', async () => {
    await createAdmin('admin@example.com',PASSWORD,true);
    const response = await login('admin@example.com',PASSWORD);
    expect(response.json.mustChangePassword).toBe(true);
    const s = {cookie:sessionToken(response.headers)!,csrf:response.json.csrf as string};
    for (const path of ['/api/admin/bookings','/api/admin/content?key=etusivu','/api/admin/media','/api/admin/settings']) {
      const r = await call(path,{cookie:s.cookie});
      expect(r.status,path).toBe(403); expect(r.json.error).toBe('password_change_required');
    }
    const publish = await call('/api/admin/settings',{body:{step:30,notice:60,horizon:30},cookie:s.cookie,csrf:s.csrf});
    expect(publish.status).toBe(403);
    expect((await call('/api/admin/session',{cookie:s.cookie})).json.mustChangePassword).toBe(true);
    expect((await call('/api/admin/account',{cookie:s.cookie})).json).toMatchObject({mustChangePassword:true,needsCurrentPassword:true,hasPassword:true});
  });
  it('refuses to continue without a new, acceptable password', async () => {
    await createAdmin('admin@example.com',PASSWORD,true);
    const s = await signIn('admin@example.com',PASSWORD);
    const change = (body: Record<string,unknown>) => call('/api/admin/account',{body,cookie:s.cookie,csrf:s.csrf});
    expect((await change({currentPassword:PASSWORD,email:'uusi@example.com'})).json.error).toBe('password_required');
    expect((await change({currentPassword:'väärä',newPassword:NEW_PASSWORD})).json.error).toBe('wrong_password');
    expect((await change({newPassword:NEW_PASSWORD})).json.error).toBe('wrong_password');
    expect((await change({currentPassword:PASSWORD,newPassword:'lyhyt'})).json.error).toBe('password_too_short');
    expect((await change({currentPassword:PASSWORD,newPassword:'salasana1234'})).json.error).toBe('password_too_common');
    expect((await change({currentPassword:PASSWORD,newPassword:'aaaaaaaaaaaaaaaa'})).json.error).toBe('password_too_common');
    expect((await change({currentPassword:PASSWORD,newPassword:'admin-ja-pitka-lause'})).json.error).toBe('password_contains_email');
    expect((await change({currentPassword:PASSWORD,newPassword:PASSWORD})).json.error).toBe('password_reused');
    expect(await db.prepare("SELECT must_change_password FROM admin_users WHERE email = 'admin@example.com'").first('must_change_password')).toBe(1);
  });
  it('after the change the admin works, other sessions are signed out and only the new password works', async () => {
    const id = await createAdmin('admin@example.com',PASSWORD,true);
    const other = await signIn('admin@example.com',PASSWORD);
    const s = await signIn('admin@example.com',PASSWORD);
    const changed = await call('/api/admin/account',{body:{currentPassword:PASSWORD,newPassword:NEW_PASSWORD},cookie:s.cookie,csrf:s.csrf});
    expect(changed.status).toBe(200); expect(changed.json).toMatchObject({ok:true,passwordChanged:true});
    expect((await call('/api/admin/bookings',{cookie:s.cookie})).status).toBe(200);
    expect((await call('/api/admin/session',{cookie:other.cookie})).status).toBe(401);
    expect((await login('admin@example.com',PASSWORD)).status).toBe(401);
    expect((await login('admin@example.com',NEW_PASSWORD)).status).toBe(200);
    const row = await db.prepare('SELECT * FROM admin_users WHERE id = ?').bind(id).first<{must_change_password:number;password_changed_at:number}>();
    expect(row?.must_change_password).toBe(0); expect(row?.password_changed_at).toBeGreaterThan(0);
    expect(await count("SELECT count(*) AS n FROM audit_log WHERE action = 'admin.password_changed' AND actor = ?",id)).toBe(1);
  });
});

describe('account: change email and password', () => {
  it('changes the sign-in email only after the current password confirms it, and leaves the hash byte-identical', async () => {
    const id = await createAdmin('vanha@example.com',PASSWORD);
    const s = await signIn('vanha@example.com',PASSWORD);
    const storedHash = async () => db.prepare('SELECT password_hash FROM admin_users WHERE id = ?').bind(id).first<string>('password_hash');
    const before = await storedHash();
    // (UI) saving turns on from the address alone, but the save itself needs a
    // separate confirmation with the current password – missing (even empty) is refused.
    const missing = await call('/api/admin/account',{body:{email:'Uusi@Example.com'},cookie:s.cookie,csrf:s.csrf});
    expect(missing.status).toBe(403); expect(missing.json.error).toBe('current_password_required');
    expect((await call('/api/admin/account',{body:{email:'Uusi@Example.com',currentPassword:''},cookie:s.cookie,csrf:s.csrf})).json.error).toBe('current_password_required');
    expect(await db.prepare('SELECT email FROM admin_users WHERE id = ?').bind(id).first('email')).toBe('vanha@example.com');
    // The confirmation completes the change without touching any password field of its own.
    const r = await call('/api/admin/account',{body:{email:'Uusi@Example.com',currentPassword:PASSWORD},cookie:s.cookie,csrf:s.csrf});
    expect(r.status).toBe(200); expect(r.json).toMatchObject({email:'uusi@example.com',passwordChanged:false});
    // (3) the password hash is not rewritten, rehashed or reset.
    expect(await storedHash()).toBe(before);
    expect(await verifyPassword(PASSWORD,await storedHash() ?? '')).toBe(true);
    // (7) the account endpoint – what the page reads on every load – shows the new address.
    expect((await call('/api/admin/account',{cookie:s.cookie})).json).toMatchObject({email:'uusi@example.com',hasPassword:true,authMethod:'password'});
    expect((await call('/api/admin/session',{cookie:s.cookie})).json.email).toBe('uusi@example.com');
    // (5) the old address is no longer a sign-in name, (4) the new one keeps the old password.
    expect((await login('vanha@example.com',PASSWORD)).status).toBe(401);
    expect((await login('uusi@example.com',PASSWORD)).status).toBe(200);
    expect(await count("SELECT count(*) AS n FROM audit_log WHERE action = 'admin.email_changed' AND actor = ?",id)).toBe(1);
    expect(await count('SELECT count(*) AS n FROM audit_log WHERE action = ? AND actor = ?','admin.password_changed',id)).toBe(0);
    // No magic link is issued for the old address either.
    sentEmails.length = 0;
    expect((await call('/api/admin/login',{body:{email:'vanha@example.com',turnstileToken:'admin-login:ok'}})).status).toBe(200);
    await new Promise(resolve => setTimeout(resolve,150));
    expect(sentEmails).toHaveLength(0);
    expect(await count("SELECT count(*) AS n FROM admin_magic_links WHERE lower(email) = 'vanha@example.com'")).toBe(0);
  });
  it('a wrong current password is refused, never ignored, and password changes still need it', async () => {
    const id = await createAdmin('salana@example.com',PASSWORD);
    const s = await signIn('salana@example.com',PASSWORD);
    const change = (body: Record<string,unknown>) => call('/api/admin/account',{body,cookie:s.cookie,csrf:s.csrf});
    expect((await change({newPassword:NEW_PASSWORD})).json.error).toBe('wrong_password');
    expect((await change({currentPassword:'väärä',newPassword:NEW_PASSWORD})).json.error).toBe('wrong_password');
    expect((await change({currentPassword:'väärä',email:'uusi@example.com'})).json.error).toBe('wrong_password');
    expect(await db.prepare('SELECT email FROM admin_users WHERE id = ?').bind(id).first('email')).toBe('salana@example.com');
    // (8) the password change itself is unchanged.
    expect(await change({currentPassword:PASSWORD,newPassword:NEW_PASSWORD})).toMatchObject({status:200,json:{ok:true,passwordChanged:true}});
    expect((await login('salana@example.com',PASSWORD)).status).toBe(401);
    expect((await login('salana@example.com',NEW_PASSWORD)).status).toBe(200);
  });
  it('changes email and password together', async () => {
    await createAdmin('vanha@example.com',PASSWORD);
    const s = await signIn('vanha@example.com',PASSWORD);
    const r = await call('/api/admin/account',{body:{currentPassword:PASSWORD,email:'uusi@example.com',newPassword:NEW_PASSWORD},cookie:s.cookie,csrf:s.csrf});
    expect(r.json).toMatchObject({ok:true,email:'uusi@example.com',passwordChanged:true});
    expect((await login('uusi@example.com',NEW_PASSWORD)).status).toBe(200);
  });
  it('rejects a taken or invalid email and an empty change', async () => {
    const a = await createAdmin('a@example.com',PASSWORD);
    await createAdmin('b@example.com',PASSWORD);
    const s = await signIn('a@example.com',PASSWORD);
    const change = (body: Record<string,unknown>) => call('/api/admin/account',{body:{currentPassword:PASSWORD,...body},cookie:s.cookie,csrf:s.csrf});
    const taken = await change({email:'B@example.com'});
    expect(taken.status).toBe(409); expect(taken.json.error).toBe('email_taken');
    // (6) invalid addresses are refused with no password input at all, so they can never be saved.
    expect((await change({email:'ei-sahkoposti'})).json.error).toBe('invalid_email');
    expect((await call('/api/admin/account',{body:{email:'myös.kelvoton'},cookie:s.cookie,csrf:s.csrf})).json.error).toBe('invalid_email');
    expect((await call('/api/admin/account',{body:{email:'  '},cookie:s.cookie,csrf:s.csrf})).json.error).toBe('nothing_to_change');
    expect((await call('/api/admin/account',{body:{},cookie:s.cookie,csrf:s.csrf})).json.error).toBe('nothing_to_change');
    expect((await change({})).json.error).toBe('nothing_to_change');
    expect((await change({email:'a@example.com'})).json.error).toBe('nothing_to_change');
    expect(await db.prepare('SELECT email FROM admin_users WHERE id = ?').bind(a).first('email')).toBe('a@example.com');
  });
  it('limits account change attempts (guessing the current password)', async () => {
    await createAdmin('a@example.com',PASSWORD);
    const s = await signIn('a@example.com',PASSWORD);
    for (let i = 0;i < 10;i++) await call('/api/admin/account',{body:{currentPassword:`väärä${i}`,newPassword:NEW_PASSWORD},cookie:s.cookie,csrf:s.csrf});
    expect((await call('/api/admin/account',{body:{currentPassword:PASSWORD,newPassword:NEW_PASSWORD},cookie:s.cookie,csrf:s.csrf})).status).toBe(429);
  });
});

describe('forgotten password: email link', () => {
  async function requestLink(email: string) {
    expect((await call('/api/admin/login',{body:{email,turnstileToken:'admin-login:ok'}})).status).toBe(200);
    for (let i = 0;i < 30 && !sentEmails.length;i++) await new Promise(r => setTimeout(r,100));
    const text = sentEmails.at(-1)?.text ?? '';
    return {to:sentEmails.at(-1)?.to ?? [],token:/#token=([a-f0-9]{64})/.exec(text)?.[1] ?? ''};
  }
  it('sends a one-time link to the account address; signing in with it allows a new password without the old one', async () => {
    const id = await createAdmin('omistaja2@example.com',PASSWORD);
    const {to,token} = await requestLink('omistaja2@example.com');
    expect(to).toEqual(['omistaja2@example.com']);
    const verify = await call('/api/admin/verify',{body:{token}});
    expect(verify.status).toBe(200);
    const s = {cookie:sessionToken(verify.headers)!,csrf:verify.json.csrf as string};
    expect((await call('/api/admin/account',{cookie:s.cookie})).json).toMatchObject({authMethod:'magic_link',needsCurrentPassword:false});
    const reset = await call('/api/admin/account',{body:{newPassword:NEW_PASSWORD},cookie:s.cookie,csrf:s.csrf});
    expect(reset.status).toBe(200);
    expect((await login('omistaja2@example.com',NEW_PASSWORD)).status).toBe(200);
    // Single use.
    expect((await call('/api/admin/verify',{body:{token}})).status).toBe(401);
    // This browser stays signed in (now tied to the account); nothing else is.
    expect(await count("SELECT count(*) AS n FROM admin_sessions WHERE admin_user_id = ? AND revoked_at IS NULL AND auth_method = 'magic_link'",id)).toBe(1);
  });
  it('unknown addresses get the same answer and nothing is sent or stored', async () => {
    const r = await call('/api/admin/login',{body:{email:'tuntematon@example.com',turnstileToken:'admin-login:ok'}});
    expect(r.status).toBe(200); expect(r.json).toEqual({ok:true});
    expect(await count('SELECT count(*) AS n FROM admin_magic_links')).toBe(0);
    expect(await count('SELECT count(*) AS n FROM email_outbox')).toBe(0);
  });
  it('expired links fail, and links for a changed address stop working', async () => {
    await createAdmin('omistaja3@example.com',PASSWORD);
    const first = await requestLink('omistaja3@example.com');
    await db.prepare('UPDATE admin_magic_links SET expires_at = ?').bind(Date.now() - 1).run();
    expect((await call('/api/admin/verify',{body:{token:first.token}})).status).toBe(401);

    sentEmails.length = 0;
    const second = await requestLink('omistaja3@example.com');
    const s = await signIn('omistaja3@example.com',PASSWORD);
    await call('/api/admin/account',{body:{currentPassword:PASSWORD,email:'muutettu@example.com'},cookie:s.cookie,csrf:s.csrf});
    expect((await call('/api/admin/verify',{body:{token:second.token}})).status).toBe(401);
  });
  it('the configured owner address (ADMIN_EMAIL) can set a first password with an email link', async () => {
    const {to,token} = await requestLink(OWNER);
    expect(to).toEqual([OWNER]);
    const verify = await call('/api/admin/verify',{body:{token}});
    const s = {cookie:sessionToken(verify.headers)!,csrf:verify.json.csrf as string};
    expect((await call('/api/admin/account',{cookie:s.cookie})).json).toMatchObject({hasPassword:false,needsCurrentPassword:false});
    expect((await call('/api/admin/account',{body:{email:'x@example.com'},cookie:s.cookie,csrf:s.csrf})).json.error).toBe('password_required');
    expect((await call('/api/admin/account',{body:{newPassword:NEW_PASSWORD},cookie:s.cookie,csrf:s.csrf})).status).toBe(200);
    expect((await login(OWNER,NEW_PASSWORD)).status).toBe(200);
  });
});

describe('admin features over the API', () => {
  let s: {cookie:string;csrf:string};
  const as = (path: string, options: Call = {}) => call(path,{cookie:s.cookie,csrf:s.csrf,...options});
  beforeEach(async () => {
    await createAdmin('omistaja@example.com',PASSWORD);
    s = await signIn('omistaja@example.com',PASSWORD);
  });

  it('content: draft stays private, publish, stale version, revisions, invalid content', async () => {
    const loaded = await as('/api/admin/content?key=etusivu');
    expect(loaded.status).toBe(200);
    const content = loaded.json.content as {hero:{title:string;image:string}};
    const draft = await as('/api/admin/content',{body:{key:'etusivu',version:loaded.json.version,content:{...content,hero:{...content.hero,title:'Luonnosotsikko'}}}});
    expect(draft.status).toBe(200);
    expect(JSON.parse((await db.prepare("SELECT published_value FROM content_entries WHERE key = 'etusivu'").first<string>('published_value')) ?? 'null')).toBeNull();
    const published = await as('/api/admin/content',{body:{key:'etusivu',version:draft.json.version,publish:true,content:{...content,hero:{...content.hero,title:'Julkaistu otsikko'}}}});
    expect(published.status).toBe(200);
    expect(JSON.parse((await db.prepare("SELECT published_value FROM content_entries WHERE key = 'etusivu'").first<string>('published_value'))!).hero.title).toBe('Julkaistu otsikko');
    expect((await as('/api/admin/content',{body:{key:'etusivu',version:draft.json.version,content}})).status).toBe(409);
    expect(((await as('/api/admin/content/revisions?key=etusivu')).json.revisions as {action:string}[]).map(r => r.action)).toEqual(['publish','save']);
    expect((await as('/api/admin/content',{body:{key:'etusivu',version:2,content:{...content,hero:{...content.hero,image:'../../etc/passwd'}}}})).status).toBe(422);
    expect((await as('/api/admin/content',{body:{key:'ei-sivua',version:0,content:{}}})).status).toBe(422);
    expect((await as('/api/admin/content?key=ei-sivua')).status).toBe(404);
  });
  it('content: the price list (Hinnasto) can be edited, reordered and published', async () => {
    const loaded = await as('/api/admin/content?key=hinnasto');
    expect(loaded.status).toBe(200);
    type Group = {title:string;rows:{label:string;price:string}[];ctaHref:string};
    const content = loaded.json.content as {groups:Group[]};
    expect(content.groups[0].rows[0]).toEqual({label:'30 min',price:'42 €'});
    const groups = [...content.groups].reverse();
    groups[0] = {...groups[0],rows:[...groups[0].rows,{label:'Uusi palvelu 30 min',price:'40 €'}]};
    const published = await as('/api/admin/content',{body:{key:'hinnasto',version:loaded.json.version,publish:true,content:{...content,groups}}});
    expect(published.status).toBe(200);
    const stored = JSON.parse((await db.prepare("SELECT published_value FROM content_entries WHERE key = 'hinnasto'").first<string>('published_value'))!) as {groups:Group[]};
    expect(stored.groups[0].title).toBe(content.groups.at(-1)!.title);
    expect(stored.groups[0].rows.at(-1)).toEqual({label:'Uusi palvelu 30 min',price:'40 €'});
    const bad = [{...groups[0],ctaHref:'javascript:alert(1)'},...groups.slice(1)];
    expect((await as('/api/admin/content',{body:{key:'hinnasto',version:published.json.version,content:{...content,groups:bad}}})).status).toBe(422);
  });
  it('content: rich text is sanitised on save', async () => {
    const loaded = await as('/api/admin/content?key=etusivu');
    const content = loaded.json.content as {idea:{body:string}};
    const saved = await as('/api/admin/content',{body:{key:'etusivu',version:0,content:{...content,idea:{...content.idea,body:'<p onclick="x()">Hei<script>alert(1)</script><strong>ok</strong></p>'}}}});
    expect((saved.json.content as {idea:{body:string}}).idea.body).toBe('<p>Hei<strong>ok</strong></p>');
  });
  it('media: upload, list, describe and crop, refuse non-images, protect images in use, delete', async () => {
    const form = new FormData();
    form.append('file',new File([png(240,240)],'kuva.png',{type:'image/png'})); form.append('alt','Testikuva');
    const upload = await as('/api/admin/media',{body:form});
    expect(upload.status).toBe(201);
    const item = upload.json.item as {id:string;url:string};
    expect(((await as('/api/admin/media')).json.media as {id:string}[]).map(m => m.id)).toContain(item.id);
    const patched = await as(`/api/admin/media/${item.id}`,{method:'PATCH',body:{alt:'Uusi kuvaus',focalX:20,focalY:80}});
    expect(patched.json.item).toMatchObject({alt:'Uusi kuvaus',focalX:20,focalY:80});
    const bad = new FormData(); bad.append('file',new File([Buffer.from('MZ not an image')],'evil.png',{type:'image/png'}));
    expect((await as('/api/admin/media',{body:bad})).status).toBe(422);
    const notMultipart = await as('/api/admin/media',{method:'POST',body:new TextEncoder().encode('x'),headers:{'content-type':'text/plain'}});
    expect(notMultipart.status).toBe(400);
    // In use on a page: cannot be deleted.
    const loaded = await as('/api/admin/content?key=etusivu');
    const content = loaded.json.content as {hero:Record<string,unknown>};
    await as('/api/admin/content',{body:{key:'etusivu',version:0,content:{...content,hero:{...content.hero,image:`media:${item.id}`}}}});
    expect((await as(`/api/admin/media/${item.id}`,{method:'DELETE'})).status).toBe(409);
    await as('/api/admin/content',{body:{key:'etusivu',version:1,content}});
    await db.prepare("UPDATE content_entries SET published_value = NULL WHERE key = 'etusivu'").run();
    await db.prepare('DELETE FROM content_revisions').run();
    expect((await as(`/api/admin/media/${item.id}`,{method:'DELETE'})).status).toBe(200);
    expect(await count('SELECT count(*) AS n FROM media')).toBe(0);
  });
  it('videos: start, upload, verify, list, refuse fakes, delete', async () => {
    const mp4 = readFileSync('tests/fixtures/esittely.mp4');
    const started = await as('/api/admin/videos',{body:{name:'esittely.mp4',size:mp4.length,type:'video/mp4'}});
    expect(started.status).toBe(201);
    const id = (started.json.id ?? (started.json.item as {id?:string})?.id) as string;
    const uploadPath = String(started.json.uploadUrl ?? `/api/admin/videos/${id}/upload`).replace(ORIGIN,'');
    const put = await as(uploadPath,{method:'PUT',body:new Uint8Array(mp4),headers:{'content-type':'video/mp4','content-length':String(mp4.length)}});
    expect(put.status,put.text).toBe(200);
    const done = await as(`/api/admin/videos/${id}/complete`,{body:{width:480,height:270,durationSeconds:2}});
    expect(done.status,done.text).toBe(200);
    expect(((await as('/api/admin/videos')).json.videos as {id:string}[]).map(v => v.id)).toContain(id);
    expect((await as(`/api/admin/videos/${id}`,{method:'DELETE'})).status).toBe(200);

    const fake = Buffer.from('<html>not a video</html>'.repeat(10));
    const f = await as('/api/admin/videos',{body:{name:'video.mp4',size:fake.length,type:'video/mp4'}});
    const fid = (f.json.id ?? (f.json.item as {id?:string})?.id) as string;
    await as(String(f.json.uploadUrl ?? `/api/admin/videos/${fid}/upload`).replace(ORIGIN,''),{method:'PUT',body:new Uint8Array(fake),headers:{'content-type':'video/mp4','content-length':String(fake.length)}});
    expect((await as(`/api/admin/videos/${fid}/complete`,{body:{}})).status).toBe(422);
    expect((await as('/api/admin/videos',{body:{name:'x.exe',size:10,type:'application/octet-stream'}})).status).toBe(422);
    expect((await as('/api/admin/videos',{body:{name:'iso.mp4',size:60 * 1024 * 1024,type:'video/mp4'}})).status).toBe(422);
  });
  it('availability: weekly hours and exceptions are saved, validated and removed', async () => {
    const rule = await as('/api/admin/availability',{body:{weekday:6,start:'10:00',end:'12:00'}});
    expect(rule.status).toBe(200);
    const day = addLocalDays(localParts(Date.now()).date,5);
    expect((await as('/api/admin/availability',{body:{date:day,kind:'closed',wholeDay:true,reason:'Loma'}})).status).toBe(200);
    expect((await as('/api/admin/availability',{body:{weekday:6,start:'12:00',end:'10:00'}})).status).toBe(422);
    expect((await as('/api/admin/availability',{body:{weekday:9,start:'10:00',end:'12:00'}})).status).toBe(422);
    const listed = await as('/api/admin/availability');
    const saturday = (listed.json.rules as {id:string;weekday:number}[]).find(r => r.weekday === 6)!;
    const exception = (listed.json.exceptions as {id:string;date:string}[]).find(e => e.date === day)!;
    expect(exception).toBeTruthy();
    expect((await as('/api/admin/availability',{body:{id:saturday.id,delete:true}})).status).toBe(200);
    expect((await as('/api/admin/availability',{body:{id:exception.id,date:day,delete:true}})).status).toBe(200);
    const after = await as('/api/admin/availability');
    expect((after.json.rules as {id:string}[]).some(r => r.id === saturday.id)).toBe(false);
    expect((after.json.exceptions as {id:string}[]).some(e => e.id === exception.id)).toBe(false);
    expect(await count("SELECT count(*) AS n FROM audit_log WHERE action = 'availability.updated'")).toBe(4);
  });
  it('services and booking rules are updated and validated', async () => {
    const service = ((await as('/api/admin/services')).json.services as {id:string;name:string;description:string;duration_minutes:number;active:number}[])[0];
    const updated = await as('/api/admin/services',{body:{id:service.id,name:'Uusi nimi',description:'Kuvaus',duration:45,active:true}});
    expect(updated.status).toBe(200);
    expect(((await as('/api/admin/services')).json.services as {id:string;name:string}[]).find(x => x.id === service.id)?.name).toBe('Uusi nimi');
    expect((await as('/api/admin/services',{body:{id:service.id,name:'',description:'',duration:45,active:true}})).status).toBe(422);
    expect((await as('/api/admin/services',{body:{id:service.id,name:'X',description:'',duration:2,active:true}})).status).toBe(422);
    await as('/api/admin/services',{body:{id:service.id,name:service.name,description:service.description,duration:service.duration_minutes,active:Boolean(service.active)}});

    expect((await as('/api/admin/settings',{body:{step:15,notice:120,horizon:90}})).status).toBe(200);
    expect((await as('/api/admin/settings')).json).toMatchObject({slot_step_minutes:15,min_notice_minutes:120,max_days_ahead:90});
    expect((await as('/api/admin/settings',{body:{step:7,notice:120,horizon:90}})).status).toBe(422);
    expect((await as('/api/admin/settings',{body:{step:30,notice:120,horizon:0}})).status).toBe(422);
    await as('/api/admin/settings',{body:{step:30,notice:720,horizon:60}});
  });
  it('bookings: create as admin, list, search, cancel once, outbox shows the emails', async () => {
    const services = (await as('/api/admin/services')).json.services as {slug:string;active:number;heldBack:boolean}[];
    // Future career bookings stay inactive; linked upcoming services are held back separately.
    expect(services.find(x => x.slug === 'uraohjaus')).toMatchObject({active:0,heldBack:false});
    expect(services.find(x => x.slug === 'opinto-ohjaus')).toMatchObject({active:0,heldBack:false});
    expect(services.find(x => x.slug === 'hieronta')?.heldBack).toBe(true);
    const slug = services.find(x => x.active && !x.heldBack)!.slug;
    const availability = await call(`/api/booking/availability?service=${slug}`);
    const day = (availability.json.days as {date:string;slots:string[]}[]).find(d => d.slots.length)!;
    const created = await as('/api/admin/bookings',{body:{service:slug,date:day.date,time:day.slots[0],name:'Testi Asiakas',email:'asiakas@example.com',idempotencyKey:crypto.randomUUID()}});
    expect(created.status,created.text).toBe(201);
    const booking = created.json.booking as {id:string};
    const listed = await as('/api/admin/bookings?filter=all&search=Testi');
    expect((listed.json.bookings as {id:string}[]).map(b => b.id)).toEqual([booking.id]);
    expect(((await as('/api/admin/bookings?filter=upcoming&search=Testi')).json.bookings as {id:string}[]).map(b => b.id)).toEqual([booking.id]);
    expect((await as('/api/admin/bookings?filter=past&search=Testi')).json.bookings).toEqual([]);
    expect(((await as('/api/admin/bookings?filter=all&search=ei-loydy')).json.bookings as unknown[]).length).toBe(0);
    expect((await as(`/api/admin/bookings/${booking.id}/cancel`,{body:{}})).status).toBe(200);
    // These filters describe time, not status: future cancellations remain
    // visible in the upcoming list and keep their explicit cancelled status.
    expect((await as('/api/admin/bookings?filter=upcoming&search=Testi')).json.bookings).toMatchObject([{id:booking.id,status:'cancelled'}]);
    expect((await as('/api/admin/bookings?filter=past&search=Testi')).json.bookings).toEqual([]);
    expect((await as(`/api/admin/bookings/${booking.id}/cancel`,{body:{}})).status).toBe(409);
    expect((await as(`/api/admin/bookings/${crypto.randomUUID()}/cancel`,{body:{}})).status).toBe(404);
    const jobs = (await as('/api/admin/outbox')).json.jobs as {event_type:string}[];
    expect(jobs.map(j => j.event_type).sort()).toEqual(['booking-admin','booking-cancellation','booking-cancellation-admin','booking-confirmation']);
  });
});
