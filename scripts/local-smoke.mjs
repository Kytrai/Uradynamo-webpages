import { spawn } from 'node:child_process';
import { writeFile,readFile } from 'node:fs/promises';
const base = 'http://localhost:8787';
let localVarsExisted = false;
try { await readFile('.dev.vars');localVarsExisted = true; } catch { }
if (!localVarsExisted) await writeFile('.dev.vars',[
  `APP_BASE_URL=${base}`,'ADMIN_EMAIL=owner@example.invalid','EMAIL_FROM=UraDynamo <sender@example.invalid>',
  'RESEND_API_KEY=local-smoke-placeholder','RATE_LIMIT_SECRET=local-smoke-placeholder',
  'TURNSTILE_SECRET_KEY=1x0000000000000000000000000000000AA','NEXT_PUBLIC_TURNSTILE_SITE_KEY=1x00000000000000000000AA',
].join('\n'));
const child = spawn(process.execPath,['node_modules/wrangler/bin/wrangler.js','dev','--local','--port','8787'],{stdio:['ignore','pipe','pipe'],detached:process.platform !== 'win32'});
let output = '';
child.stdout.on('data',data => { output += data.toString(); });
child.stderr.on('data',data => { output += data.toString(); });
try {
  let ready = false;
  for (let n = 0;n < 60;n++) {
    try { if ((await fetch(`${base}/api/health`,{signal:AbortSignal.timeout(2000)})).ok) {ready = true;break;} } catch { }
    if (child.exitCode !== null) break;
    await new Promise(resolve => setTimeout(resolve,1000));
  }
  if (!ready) { console.error(output.replace(/(RESEND_API_KEY|TURNSTILE_SECRET_KEY|RATE_LIMIT_SECRET)[^\n]*/g,'$1=[redacted]'));throw new Error('Local Worker did not become healthy'); }
  for (const path of ['/','/ura-ja-osaaminen','/opetus-ja-koulutus','/fysioterapia-ja-toimintakyky','/liike-ja-hyvinvointi','/ajanvaraus','/admin/login','/api/health','/api/booking/services','/brand/uradynamo-mark.svg']) {
    const response = await fetch(`${base}${path}`);
    if (response.status !== 200) throw new Error(`${path}: ${response.status}`);
    console.log(`PASS ${path}`);
  }
  for (const path of ['/api/admin/bookings','/api/admin/media','/api/admin/content']) {
    if ((await fetch(`${base}${path}`)).status !== 401) throw new Error(`Unprotected admin API: ${path}`);
    console.log(`PASS authorization ${path}`);
  }
  const unknown = await fetch(`${base}/api/unknown`);
  if (unknown.status !== 404 || !unknown.headers.get('content-type')?.includes('application/json')) throw new Error('API fell through to frontend');
  const admin = await fetch(`${base}/admin/varaukset`,{redirect:'manual'});
  if (![302,303,307,308].includes(admin.status)) throw new Error('Admin page was not protected');
  console.log('PASS admin refresh and API routing');
} finally {
  try {if (process.platform !== 'win32') process.kill(-child.pid,'SIGTERM');else child.kill('SIGTERM');} catch { }
  child.stdout.destroy();child.stderr.destroy();child.unref();
}
