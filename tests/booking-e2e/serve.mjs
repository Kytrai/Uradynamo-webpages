// Starts the BUILT Worker (npm run build:cloudflare) for the public booking
// browser tests: a fresh local D1 from the versioned migrations, a Turnstile
// siteverify mock and an email API mock (Resend-compatible) that records every
// delivery, so tests can assert the real outbox → queue → email path.
// Email is "configured" here (booking is gated on it), but nothing ever leaves
// the machine: RESEND_API_URL / TURNSTILE_VERIFY_URL are honoured only because
// APP_BASE_URL is a loopback address (see src/lib/cloudflare/security.ts).
import { spawn, spawnSync } from 'node:child_process';
import { pbkdf2Sync, randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import { rm } from 'node:fs/promises';
import { resolve,sep } from 'node:path';
import { BOOKING_E2E } from './env.mjs';

const state = '.wrangler/booking-e2e-state';
const wrangler = (...args) => spawnSync(process.execPath,['node_modules/wrangler/bin/wrangler.js',...args],{encoding:'utf8'});

const statePath=resolve(state),workspacePath=resolve(process.cwd());
if(!statePath.startsWith(workspacePath+sep)||statePath!==resolve(workspacePath,'.wrangler','booking-e2e-state'))throw Error('Unsafe test state path');
await rm(statePath,{recursive:true,force:true});
const migrate = wrangler('d1','migrations','apply','DB','--local','--persist-to',state);
if (migrate.status !== 0) throw new Error(`migrations failed: ${migrate.stderr.slice(-400)}`);
// Same format as src/lib/cloudflare/password.ts.
const salt = randomBytes(16), password = BOOKING_E2E.admin.password.normalize('NFKC');
const hash = `pbkdf2-sha256$100000$${salt.toString('base64')}$${pbkdf2Sync(password,salt,100000,32,'sha256').toString('base64')}`;
const seed = wrangler('d1','execute','DB','--local','--persist-to',state,'--command',
  `INSERT INTO admin_users(id,email,password_hash,must_change_password,created_at,updated_at) VALUES ('booking-e2e-admin','${BOOKING_E2E.admin.email}','${hash}',0,${Date.now()},${Date.now()})`);
if (seed.status !== 0) throw new Error(`seeding failed: ${seed.stderr.slice(-400)}`);

const readBody = (req) => new Promise((resolve) => { let b = ''; req.on('data',c => { b += c; }); req.on('end',() => resolve(b)); });
const send = (res, status, value) => { res.writeHead(status,{'Content-Type':'application/json'}); res.end(JSON.stringify(value)); };

// Turnstile siteverify mock: tokens are "<action>:ok".
createServer(async (req,res) => {
  const {response = ''} = JSON.parse(await readBody(req) || '{}');
  const [action,verdict] = String(response).split(':');
  send(res,200,{success:verdict === 'ok',hostname:'127.0.0.1',action});
}).listen(BOOKING_E2E.turnstilePort,'127.0.0.1');

// Email API mock. Like Resend, a repeated Idempotency-Key returns the original
// message id and is not delivered twice. POST /control {failNext:n} makes the
// next n deliveries fail with 503 (provider outage).
const delivered = [];
const byKey = new Map();
let failNext = 0, attempts = 0;
createServer(async (req,res) => {
  const url = new URL(req.url,'http://x');
  if (req.method === 'GET' && url.pathname === '/emails') return send(res,200,{emails:delivered,attempts});
  if (req.method === 'POST' && url.pathname === '/control') {
    const body = JSON.parse(await readBody(req) || '{}');
    if (typeof body.failNext === 'number') failNext = body.failNext;
    return send(res,200,{ok:true});
  }
  if (req.method === 'POST' && url.pathname === '/emails') {
    const message = JSON.parse(await readBody(req) || '{}');
    attempts++;
    if (failNext > 0) { failNext--; return send(res,503,{message:'mock outage'}); }
    const key = req.headers['idempotency-key'];
    if (key && byKey.has(key)) return send(res,200,{id:byKey.get(key)});
    const id = `mock-${delivered.length + 1}`;
    if (key) byKey.set(key,id);
    delivered.push({id,idempotencyKey:key ?? null,to:message.to,subject:message.subject,text:message.text,html:message.html});
    return send(res,200,{id});
  }
  send(res,404,{});
}).listen(BOOKING_E2E.emailPort,'127.0.0.1');

const child = spawn(process.execPath,['node_modules/wrangler/bin/wrangler.js','dev','--local','--port',String(BOOKING_E2E.port),'--ip','127.0.0.1',
  '--test-scheduled','--persist-to',state,'--var',`APP_BASE_URL:${BOOKING_E2E.base}`,
  '--var','RESEND_API_KEY:booking-e2e-key','--var','EMAIL_FROM:UraDynamo <ajanvaraus@example.test>',
  '--var',`ADMIN_EMAIL:${BOOKING_E2E.ownerEmail}`,'--var',`RESEND_API_URL:http://127.0.0.1:${BOOKING_E2E.emailPort}/emails`,
  '--var','NEXT_PUBLIC_TURNSTILE_SITE_KEY:booking-e2e-site-key','--var','TURNSTILE_SECRET_KEY:booking-e2e-secret',
  '--var',`TURNSTILE_VERIFY_URL:http://127.0.0.1:${BOOKING_E2E.turnstilePort}/verify`,'--var','RATE_LIMIT_SECRET:booking-e2e'],{stdio:['ignore','inherit','inherit']});
const stop = () => { child.kill('SIGTERM'); process.exit(0); };
process.on('SIGTERM',stop); process.on('SIGINT',stop);
child.on('exit',code => process.exit(code ?? 1));
