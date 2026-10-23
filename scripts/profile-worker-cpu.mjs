// Read-only bounded RC preview profiling. Uses Cloudflare's cpuTime, never wall
// time as a substitute. No credentials, request headers or bodies are persisted.
import { spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
const require = createRequire(import.meta.url);
const base = 'https://uradynamo-rc-preview.t3jato02.workers.dev';
const tag = `cpu-${Date.now()}`;
const phase = process.argv[2] ?? 'baseline';
const load = phase.endsWith('-load');
if (!/^[a-z0-9-]+$/.test(phase)) throw new Error('Invalid phase');
// Filter at the provider so unrelated browser/asset traffic cannot consume the
// real-time log stream's throughput. No probabilistic sampling is requested.
// Missing events still fail completeness; they are never treated as zero CPU.
const tail = spawn(process.execPath, [join(dirname(require.resolve('wrangler/package.json')), 'bin/wrangler.js'), 'tail', 'uradynamo-rc-preview', '--format', 'json', '--header', `X-CPU-Audit:${tag}`], { env: process.env });
let buffer = '', events = [], tailReady=false, tailReadinessProbes=0, headerFallbacks=0;
const diagnostics={sampling:0,reconnect:0,other:0};
tail.stderr.on('data', chunk => {
  const message=String(chunk);
  if(/sampl|limit|drop/i.test(message))diagnostics.sampling++;
  else if(/connect|socket|retry/i.test(message))diagnostics.reconnect++;
  else diagnostics.other++;
});
tail.stdout.on('data', chunk => {
  buffer += chunk;
  // CLI JSON events are formatted on multiple lines. Only parse complete objects.
  let start = buffer.indexOf('{');
  while (start >= 0) {
    let depth = 0, quoted = false, escaped = false, end = -1;
    for (let i = start; i < buffer.length; i++) {
      const c = buffer[i];
      if (quoted) { if (escaped) escaped = false; else if (c === '\\') escaped = true; else if (c === '"') quoted = false; }
      else if (c === '"') quoted = true;
      else if (c === '{') depth++;
      else if (c === '}' && --depth === 0) { end = i; break; }
    }
    if (end < 0) break;
    try {
      const e = JSON.parse(buffer.slice(start, end + 1));
      const url = new URL(e.event?.request?.url ?? base);
      const headers=e.event?.request?.headers??{};
      const header=name=>Object.entries(headers).find(([key])=>key.toLowerCase()===name)?.[1];
      if (url.searchParams.get('cpu_audit') === tag || header('x-cpu-audit')===tag) {
        const sample = url.searchParams.get('sample')??header('x-cpu-audit-sample');
        if(url.searchParams.get('cpu_audit')!==tag)headerFallbacks++;
        url.searchParams.delete('cpu_audit'); url.searchParams.delete('sample');
        const row = { path: url.pathname + url.search, sample, cpuMs: e.cpuTime,
          wallMs: e.wallTime, outcome: e.outcome, status: e.event?.response?.status, version: e.scriptVersion?.id };
        if(sample==='ready')tailReady=true;
        else {events.push(row); console.log(JSON.stringify(row));}
      }
    } catch { /* Ignore CLI preamble. Missing events fail completeness below. */ }
    buffer = buffer.slice(end + 1); start = buffer.indexOf('{');
  }
});
const sleep = ms => new Promise(r => setTimeout(r, ms));
const from = new Date(Date.now()+7*86400000).toISOString().slice(0,10);
const to = new Date(Date.now()+34*86400000).toISOString().slice(0,10);
let routes = ['/', '/ura-ja-osaaminen', '/fysioterapia-ja-toimintakyky', '/ajanvaraus', '/yhteystiedot', '/admin/login', '/admin/kalenteri', '/api/config', '/api/booking/services', '/api/admin/session',
  `/api/booking/availability?service=fysioterapia&from=${from}&to=${from}`,
  `/api/booking/availability?service=fysioterapia&from=${from}&to=${to}`];
if (phase.endsWith('-availability')) routes = routes.filter(p => p.startsWith('/api/booking/availability?'));
if (load) routes = routes.filter(p => !p.startsWith('/api/') && p !== '/admin/kalenteri');
if(process.env.CPU_AUDIT_PATH){
  routes=routes.filter(path=>path===process.env.CPU_AUDIT_PATH);
  if(routes.length!==1){tail.kill();throw Error('Requested audit route is not allowlisted');}
}
const requests = [];
const expectedStatus = path => path === '/admin/kalenteri' ? 307 : path === '/api/admin/session' ? 401 : 200;
const levels = load ? [1,5] : [1];
const plannedRequests = routes.length*5*levels.length;
try {
  const readyDeadline=Date.now()+60_000;
  while(!tailReady&&Date.now()<readyDeadline){
    if (tail.exitCode !== null) throw new Error(`Tail exited before measurement (${tail.exitCode})`);
    const probe=new URL('/api/health',base);probe.searchParams.set('cpu_audit',tag);probe.searchParams.set('sample','ready');
    tailReadinessProbes++;
    try{const response=await fetch(probe,{headers:{'X-CPU-Audit':tag,'X-CPU-Audit-Sample':'ready'},signal:AbortSignal.timeout(5000)});await response.body?.cancel();}catch{/* Retry readiness, never infer CPU from a missing event. */}
    await sleep(1000);
  }
  if(!tailReady)throw new Error('Tail readiness was not confirmed');
  stages: for (const concurrency of levels) for (const path of routes) {
    const run = async index => {
    const sample = index+(concurrency === 5 ? 5 : 0);
    const url = new URL(path, base); url.searchParams.set('cpu_audit', tag); url.searchParams.set('sample', String(sample));
    try {
      const r = await fetch(url, { headers:{'X-CPU-Audit':tag,'X-CPU-Audit-Sample':String(sample)},redirect: 'manual', signal: AbortSignal.timeout(15000) });
      const body = await r.text();
      requests.push({ path, sample, concurrency, status: r.status, error1102: r.status >= 500 && body.includes('1102') });
    } catch { requests.push({ path, sample, status: 'network' }); }
    };
    if (concurrency === 1) for (let i=0;i<5;i++) {await run(i);await sleep(1000);}
    else {await Promise.all(Array.from({length:5},(_,i)=>run(i)));await sleep(1000);}
    // A load test stops increasing pressure once the preview already fails.
    if (load && requests.some(r=>r.status !== expectedStatus(r.path))) break stages;
  }
  // Tail delivery can lag the HTTP response, particularly after a concurrent
  // burst. Wait for coverage, rather than declaring a missing sample zero CPU.
  const flushDeadline=Date.now()+45_000;
  while(events.length<requests.length&&Date.now()<flushDeadline)await sleep(1000);
} finally { tail.kill(); }
const keys = new Set(events.map(e=>`${e.path}#${e.sample}`));
const complete = events.length === requests.length && keys.size === requests.length && requests.every(r=>keys.has(`${r.path}#${r.sample}`));
const versions = [...new Set(events.map(e=>e.version))];
const pass = complete && requests.length === plannedRequests && versions.length === 1 && Boolean(versions[0]) &&
  requests.every(r=>r.status === expectedStatus(r.path) && !r.error1102) &&
  events.every(e=>e.outcome === 'ok' && Number.isFinite(e.cpuMs) && e.cpuMs < 10);
const result = { at: new Date().toISOString(), phase, base, requests, events, plannedRequests, pass,
  maxCpuMsExclusive:10, versions,
  note: 'Admin HTML is unauthenticated redirect only; authenticated admin CPU is not established.',
  complete,tailReadinessProbes,headerFallbacks,diagnostics };
await mkdir('test-results/cpu', { recursive: true });
await writeFile(`test-results/cpu/${phase}.json`, JSON.stringify(result, null, 2));
console.log(`WORKERS_FREE_CPU=${pass ? 'PASS' : 'FAIL'}`);
if (!pass) process.exitCode = 1;
