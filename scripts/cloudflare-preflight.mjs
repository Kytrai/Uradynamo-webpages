import {readFile} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
const config = await readFile('wrangler.jsonc','utf8');
const id = /"database_id"\s*:\s*"([^"]+)"/.exec(config)?.[1];
const worker = /"name"\s*:\s*"([^"]+)"/.exec(config)?.[1];
if (worker !== 'uradynamo-webpages' || !id || id === '00000000-0000-0000-0000-000000000000') {
  console.error('Deployment blocked: verify the existing Worker and replace the local D1 placeholder with the verified EU production database ID. Follow docs/CLOUDFLARE-MIGRATION.md before deploying.');
  process.exit(1);
}
let names;
try {
  const result = execFileSync(process.execPath,['node_modules/wrangler/bin/wrangler.js','secret','list','--name',worker],{encoding:'utf8',stdio:['ignore','pipe','pipe']});
  names = new Set(JSON.parse(result).map(secret => secret.name));
} catch {
  console.error('Deployment blocked: cannot verify production secret names. Authenticate Wrangler and follow the migration runbook.');
  process.exit(1);
}
const configured = name => names.has(name) || new RegExp(`"${name}"\\s*:`).test(config);
const required = ['TURNSTILE_SECRET_KEY','RATE_LIMIT_SECRET','NEXT_PUBLIC_TURNSTILE_SITE_KEY'];
const missing = required.filter(name => !configured(name));
if (missing.length) {
  console.error(`Deployment blocked: missing production configuration names: ${missing.join(', ')}.`);
  process.exit(1);
}
// Email is optional: without it the Worker runs with public booking and admin
// login disabled (email_not_configured). Report it, never block on it.
const email = ['RESEND_API_KEY','EMAIL_FROM','ADMIN_EMAIL'].filter(name => !configured(name));
if (email.length) console.warn(`Email not configured (${email.join(', ')}): public booking and admin login stay disabled.`);
// Deploy only committed code, so the deployed version maps to exactly one Git SHA.
const dirty = execFileSync('git',['status','--porcelain','--untracked-files=no'],{encoding:'utf8'}).trim();
if (dirty) {
  console.error('Deployment blocked: commit or stash tracked changes first.');
  process.exit(1);
}
console.log(`Preflight OK at ${execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim()}`);
