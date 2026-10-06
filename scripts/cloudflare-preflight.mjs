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
const required = ['RESEND_API_KEY','TURNSTILE_SECRET_KEY','RATE_LIMIT_SECRET','ADMIN_EMAIL','EMAIL_FROM','NEXT_PUBLIC_TURNSTILE_SITE_KEY'];
const missing = required.filter(name => !names.has(name) && !new RegExp(`"${name}"\\s*:`).test(config));
if (missing.length) {
  console.error(`Deployment blocked: missing production configuration names: ${missing.join(', ')}.`);
  process.exit(1);
}
