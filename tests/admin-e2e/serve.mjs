// Starts the BUILT Worker (npm run build:cloudflare) for the admin browser tests:
// a fresh, isolated local D1/R2 state from the versioned migrations, seeded test
// admin accounts, and a local Turnstile siteverify mock. Never touches remote
// resources. Used as the Playwright webServer (playwright.admin.config.ts).
import { spawn, spawnSync } from 'node:child_process';
import { pbkdf2Sync, randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import { rm } from 'node:fs/promises';
import { resolve,sep } from 'node:path';
import { ADMIN_E2E } from './accounts.mjs';

const state = '.wrangler/admin-e2e-state';
const wrangler = (...args) => spawnSync(process.execPath,['node_modules/wrangler/bin/wrangler.js',...args],{encoding:'utf8'});
// Same format as src/lib/cloudflare/password.ts.
const hash = (password) => {
  const salt = randomBytes(16);
  return `pbkdf2-sha256$100000$${salt.toString('base64')}$${pbkdf2Sync(password.normalize('NFKC'),salt,100000,32,'sha256').toString('base64')}`;
};

const statePath=resolve(state),workspacePath=resolve(process.cwd());
if(!statePath.startsWith(workspacePath+sep)||statePath!==resolve(workspacePath,'.wrangler','admin-e2e-state'))throw Error('Unsafe test state path');
await rm(statePath,{recursive:true,force:true});
const migrate = wrangler('d1','migrations','apply','DB','--local','--persist-to',state);
if (migrate.status !== 0) throw new Error(`migrations failed: ${migrate.stderr.slice(-400)}`);
const now = Date.now();
const rows = ADMIN_E2E.accounts.map(a => `('${a.id}','${a.email}','${hash(a.password)}',${a.mustChange ? 1 : 0},${now},${now})`).join(',');
const seed = wrangler('d1','execute','DB','--local','--persist-to',state,'--command',
  `INSERT INTO admin_users(id,email,password_hash,must_change_password,created_at,updated_at) VALUES ${rows}`);
if (seed.status !== 0) throw new Error(`seeding failed: ${seed.stderr.slice(-400)}`);

// Turnstile siteverify mock: tokens are "<action>:ok".
createServer((req,res) => {
  let body = '';
  req.on('data',c => { body += c; });
  req.on('end',() => {
    const {response = ''} = JSON.parse(body || '{}');
    const [action,verdict] = String(response).split(':');
    res.writeHead(200,{'Content-Type':'application/json'});
    res.end(JSON.stringify({success:verdict === 'ok',hostname:'127.0.0.1',action}));
  });
}).listen(ADMIN_E2E.turnstilePort,'127.0.0.1');

const child = spawn(process.execPath,['node_modules/wrangler/bin/wrangler.js','dev','--local','--port',String(ADMIN_E2E.port),'--ip','127.0.0.1',
  '--persist-to',state,'--var',`APP_BASE_URL:${ADMIN_E2E.base}`,'--var','RESEND_API_KEY:','--var','EMAIL_FROM:','--var','ADMIN_EMAIL:',
  '--var','NEXT_PUBLIC_TURNSTILE_SITE_KEY:admin-e2e-site-key','--var','TURNSTILE_SECRET_KEY:admin-e2e-secret',
  '--var',`TURNSTILE_VERIFY_URL:http://127.0.0.1:${ADMIN_E2E.turnstilePort}/verify`,'--var','RATE_LIMIT_SECRET:admin-e2e'],{stdio:['ignore','inherit','inherit']});
const stop = () => { child.kill('SIGTERM'); process.exit(0); };
process.on('SIGTERM',stop); process.on('SIGINT',stop);
child.on('exit',code => process.exit(code ?? 1));
