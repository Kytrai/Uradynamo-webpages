// Worker CPU / Error 1102 verification against a deployed PREVIEW (never production).
//
//   $env:PREVIEW_BASE_URL = "https://uradynamo-rc-preview.t3jato02.workers.dev"
//   node tests/release/cpu-verify.mjs <worker-name> [<session-file>]
//
// Runs `wrangler tail <worker-name> --format json` while sending:
//   100 sequential  /            100 sequential  /ajanvaraus
//    50 sequential  /admin/login  50 sequential  /admin/kalenteri (authenticated)
//    50 sequential  /api/admin/calendar (authenticated)
//   10 x 10 parallel on / and on /ajanvaraus
// Each request carries ?rc=<tag>; CPU time comes from Cloudflare's tail events
// (cpuTime), never from client timing. Tail may sample under load: the report
// says how many requests it captured. PASS = 0 Error 1102 responses.
// Session file: JSON {"token": "<64 hex>"} for a preview admin session.
import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';

const base = process.env.PREVIEW_BASE_URL ?? '';
const host = (() => { try { return new URL(base); } catch { return null; } })();
if (!host || host.protocol !== 'https:' || !host.hostname.endsWith('.workers.dev')
  || host.hostname.startsWith('uradynamo-webpages.') || /(^|\.)uradynamo\.fi$/.test(host.hostname)) {
  throw new Error('PREVIEW_BASE_URL must be an https *.workers.dev PREVIEW host (never production).');
}
const worker = process.argv[2];
if (!worker || worker === 'uradynamo-webpages') throw new Error('Give the PREVIEW worker name (not the production worker).');
const sessionFile = process.argv[3] ?? '.wrangler/rc/preview-session.json';
const token = existsSync(sessionFile) ? JSON.parse(readFileSync(sessionFile, 'utf8')).token : null;

// Tail: collect JSON events (pretty-printed objects on stdout).
let raw = '';
const tail = spawn(process.execPath, ['node_modules/wrangler/bin/wrangler.js', 'tail', worker, '--format', 'json'], { stdio: ['ignore', 'pipe', 'ignore'] });
tail.stdout.on('data', (d) => { raw += d; });
await new Promise((r) => setTimeout(r, 12000)); // tail connection

const runs = [
  { name: '/', path: '/', n: 100 }, { name: '/ajanvaraus', path: '/ajanvaraus', n: 100 },
  { name: '/admin/login', path: '/admin/login', n: 50 },
  ...(token ? [{ name: '/admin/kalenteri', path: '/admin/kalenteri', n: 50, auth: true },
    { name: '/api/admin/calendar', path: '/api/admin/calendar?from=2026-11-02&to=2026-11-08', n: 50, auth: true }] : []),
];
const sent = [];
async function one(run, tag) {
  const url = `${base}${run.path}${run.path.includes('?') ? '&' : '?'}rc=${tag}`;
  try {
    const r = await fetch(url, { headers: run.auth ? { cookie: `__Host-uradynamo_session=${token}` } : {}, redirect: 'manual' });
    const body = await r.text();
    sent.push({ run: run.name, tag, status: r.status, e1102: !r.ok && body.includes('1102') });
  } catch { sent.push({ run: run.name, tag, status: 'network', e1102: false }); }
}
for (const run of runs) for (let i = 0; i < run.n; i++) { await one(run, `s${i}-${Math.random().toString(36).slice(2, 8)}`); await new Promise((r) => setTimeout(r, 150)); }
for (const run of runs.slice(0, 2)) for (let b = 0; b < 10; b++) {
  await Promise.all(Array.from({ length: 10 }, () => one({ ...run, name: `${run.name} (10x10 parallel)` }, `p${b}-${Math.random().toString(36).slice(2, 8)}`)));
  await new Promise((r) => setTimeout(r, 1000));
}
await new Promise((r) => setTimeout(r, 15000)); // late tail events
tail.kill();

const events = [];
let depth = 0, start = -1, inStr = false, esc = false;
for (let i = 0; i < raw.length; i++) {
  const c = raw[i];
  if (inStr) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === '"') inStr = false; continue; }
  if (c === '"') inStr = true; else if (c === '{') { if (depth++ === 0) start = i; }
  else if (c === '}' && --depth === 0) { try { events.push(JSON.parse(raw.slice(start, i + 1))); } catch { /* partial */ } }
}
const cpuByTag = new Map();
for (const e of events) {
  const url = e.event?.request?.url; if (!url) continue;
  const tag = new URL(url).searchParams.get('rc'); if (tag) cpuByTag.set(tag, { cpu: e.cpuTime, outcome: e.outcome });
}
const pct = (a, p) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.ceil(p * s.length) - 1)]; };
let total1102 = 0;
for (const name of [...new Set(sent.map((s) => s.run))]) {
  const rows = sent.filter((s) => s.run === name);
  const statuses = {}; for (const r of rows) statuses[r.status] = (statuses[r.status] ?? 0) + 1;
  const e1102 = rows.filter((r) => r.e1102).length; total1102 += e1102;
  const cpu = rows.map((r) => cpuByTag.get(r.tag)?.cpu).filter((v) => typeof v === 'number');
  const outcomes = {}; for (const r of rows) { const o = cpuByTag.get(r.tag)?.outcome ?? 'not captured'; outcomes[o] = (outcomes[o] ?? 0) + 1; }
  console.log(name.padEnd(30), JSON.stringify({ requests: rows.length, statuses, e1102, tailCaptured: cpu.length, outcomes,
    cpuMs: { median: pct(cpu, 0.5), p95: pct(cpu, 0.95), max: cpu.length ? Math.max(...cpu) : null } }));
}
console.log(`\nTOTAL requests ${sent.length}, Error 1102: ${total1102} -> ${total1102 === 0 ? 'PASS' : 'FAIL'}`);
process.exit(total1102 === 0 ? 0 : 1);
