// Bounded GET-only workload: local test Worker or the named RC preview only.
// No bookings, email deliveries, uploads or production requests.
// Local mode authenticates once with the versioned local test account.
import { mkdir, writeFile } from 'node:fs/promises';
import { BOOKING_E2E } from '../tests/booking-e2e/env.mjs';

const phase = process.argv[2];
if (!['baseline', 'optimized'].includes(phase)) throw new Error('Use baseline|optimized');
const base = new URL(process.env.PERFORMANCE_BASE_URL ?? BOOKING_E2E.base);
const local = ['localhost', '127.0.0.1', '[::1]'].includes(base.hostname);
const preview = base.protocol === 'https:' && base.hostname === 'uradynamo-rc-preview.t3jato02.workers.dev';
if (!['http:', 'https:'].includes(base.protocol) || (!local && !preview) || base.username || base.password || base.pathname !== '/' || base.search || base.hash) throw new Error('Only local HTTP(S) or the named RC preview is allowed');
let cookie;
if (local) {
  const r = await fetch(new URL('/api/admin/password-login', base), { method: 'POST',
    headers: { origin: base.origin, 'content-type': 'application/json' },
    body: JSON.stringify({ ...BOOKING_E2E.admin, turnstileToken: 'admin-login:ok' }),
  });
  if (!r.ok) throw new Error(`Local test login failed: ${r.status}`);
  cookie = r.headers.get('set-cookie')?.split(';')[0];
  if (!cookie) throw new Error('Local session missing');
}
const date = new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10);
const monthEnd = new Date(Date.now() + 41 * 86400000).toISOString().slice(0, 10);
const routes = ['/', '/ajanvaraus', '/yhteystiedot', '/ura-ja-osaaminen', '/admin/login', '/api/health',
  `/api/booking/availability?service=fysioterapia&from=${date}&to=${date}`,
  `/api/booking/availability?service=fysioterapia&from=${date}&to=${monthEnd}`,
  ...(local ? ['/admin/kalenteri', `/api/admin/calendar?from=${date}&to=${date}`, '/api/admin/bookings?filter=all', '/api/admin/outbox'] : []),
];
const rows = [];
const percentile = (a, p) => [...a].sort((x, y) => x - y)[Math.ceil(a.length * p) - 1];
stages: for (const concurrency of [1, 5, 10]) for (const path of routes) {
  const samples = [];
  let next = 0;
  const began = performance.now();
  await Promise.all(Array.from({ length: concurrency }, async () => {
    while (next++ < 12) {
      const start = performance.now();
      try {
        const r = await fetch(new URL(path, base), { redirect: 'manual', signal: AbortSignal.timeout(15000),
          headers: path.startsWith('/api/admin/') || path === '/admin/kalenteri' ? { cookie } : {},
        });
        const text = await r.text();
        samples.push({ ms: performance.now() - start, status: r.status, error1102: r.status !== 200 && text.includes('1102') });
      } catch { samples.push({ ms: performance.now() - start, status: 'network', error1102: false }); }
    }
  }));
  const statuses = {};
  for (const s of samples) statuses[s.status] = (statuses[s.status] ?? 0) + 1;
  const row = { path, concurrency, requests: samples.length, statuses,
    p50Ms: percentile(samples.map(s => s.ms), .5), p95Ms: percentile(samples.map(s => s.ms), .95),
    error1102: samples.filter(s => s.error1102).length, elapsedMs: performance.now() - began,
  };
  rows.push(row); console.log(JSON.stringify(row));
  // Do not increase pressure on a preview that already exhausts resources.
  if (preview && (samples.some(s => s.status !== 200) || row.p95Ms > 3000)) break stages;
}
const result = { phase, base: base.origin, at: new Date().toISOString(), type: 'bounded GET burst, not a capacity or CPU benchmark',
  budgets: { successfulStatus: 200, maxP95Ms: 3000 }, rows,
  completedStages: rows.length, plannedStages: routes.length * 3,
  pass: rows.every(r => Object.keys(r.statuses).every(s => s === '200') && r.p95Ms <= 3000),
};
await mkdir('test-results/performance', { recursive: true });
await writeFile(`test-results/performance/${phase}-${local ? 'local' : 'preview'}-load.json`, JSON.stringify(result, null, 2));
console.log(`LOAD_${phase.toUpperCase()}=${result.pass ? 'PASS' : 'FAIL'}`);
process.exitCode = result.pass ? 0 : 1;
