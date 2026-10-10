// Production smoke after every release (read-only GETs; never books, never logs in).
//   node scripts/production-smoke.mjs [baseUrl]     default: APP_BASE_URL of wrangler.production.jsonc
// Exit 0 = all checks passed. Exit 1 = a check failed: the last line says
// whether the failures were ONLY Cloudflare Error 1102 (known Free-plan CPU
// limit, infrastructure) or an application failure (wrong status/content).
// Exports runSmoke() for scripts/release-production.mjs.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export function productionBaseUrl() {
  const config = readFileSync('wrangler.production.jsonc', 'utf8');
  const base = /"APP_BASE_URL"\s*:\s*"([^"]+)"/.exec(config)?.[1];
  if (!base) throw new Error('APP_BASE_URL not found in wrangler.production.jsonc');
  return base.replace(/\/$/, '');
}

const helsinkiDate = (offsetDays) => {
  const d = new Date(Date.now() + offsetDays * 86400000);
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Helsinki' }).format(d);
};

/** Each check: { name, path, expect(res, body) -> true | "reason" }. */
function checks() {
  const json = (body) => { try { return JSON.parse(body); } catch { return null; } };
  return [
    { name: 'home page', path: '/', expect: (r, b) => (r.status === 200 && /<h1[\s>]/.test(b)) || `status ${r.status}` },
    { name: 'booking page', path: '/ajanvaraus', expect: (r, b) => (r.status === 200 && b.includes('Varaa aika')) || `status ${r.status}` },
    { name: 'health', path: '/api/health', expect: (r, b) => (r.status === 200 && json(b)?.ok === true) || `status ${r.status}` },
    { name: 'config (Turnstile + email on)', path: '/api/config', expect: (r, b) => {
      const c = json(b);
      return (r.status === 200 && Boolean(c?.turnstileSiteKey) && c?.emailConfigured === true && c?.bookingEnabled === true) || `status ${r.status} ${b.slice(0, 80)}`;
    } },
    { name: 'booking services', path: '/api/booking/services', expect: (r, b) => (r.status === 200 && (json(b)?.services?.length ?? 0) > 0) || `status ${r.status}` },
    { name: 'booking-times API', path: `/api/booking/availability?service=fysioterapia&from=${helsinkiDate(1)}&to=${helsinkiDate(14)}`,
      expect: (r, b) => (r.status === 200 && Array.isArray(json(b)?.days)) || `status ${r.status} ${b.slice(0, 80)}` },
    { name: 'admin login page', path: '/admin/login', expect: (r, b) => (r.status === 200 && /Kirjaudu/.test(b)) || `status ${r.status}` },
    { name: 'admin requires sign-in', path: '/admin', expect: (r) => ([302, 303, 307, 308].includes(r.status) && /\/admin\/login/.test(r.headers.get('location') ?? '')) || `status ${r.status}` },
    { name: 'admin API refuses anonymous', path: `/api/admin/calendar?from=${helsinkiDate(0)}&to=${helsinkiDate(6)}`, expect: (r) => r.status === 401 || `status ${r.status}` },
  ];
}

export async function runSmoke(base, { attempts = 8, delayMs = 5000, log = console.log } = {}) {
  const results = [];
  for (const c of checks()) {
    let last = '', only1102 = true, ok = false;
    for (let i = 1; i <= attempts && !ok; i++) {
      try {
        const res = await fetch(`${base}${c.path}`, { redirect: 'manual', headers: { 'cache-control': 'no-cache' }, signal: AbortSignal.timeout(20000) });
        const body = await res.text();
        if (!res.ok && res.status >= 500 && body.includes('1102')) { last = 'Cloudflare Error 1102 (CPU limit)'; }
        else {
          const verdict = c.expect(res, body);
          if (verdict === true) ok = true; else { last = verdict; only1102 = false; }
        }
      } catch (e) { last = `network: ${String(e).slice(0, 80)}`; only1102 = false; }
      if (!ok && i < attempts) await new Promise((r) => setTimeout(r, delayMs));
    }
    results.push({ name: c.name, ok, detail: ok ? '' : last, only1102: !ok && only1102 });
    log(`${ok ? '  ok ' : ' FAIL'}  ${c.name}${ok ? '' : `: ${last}`}`);
  }
  const failed = results.filter((r) => !r.ok);
  return { ok: failed.length === 0, failed, infrastructureOnly: failed.length > 0 && failed.every((r) => r.only1102) };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const base = process.argv[2] ?? productionBaseUrl();
  console.log(`Production smoke: ${base}`);
  const r = await runSmoke(base);
  if (r.ok) console.log('SMOKE PASSED');
  else console.log(`SMOKE FAILED (${r.infrastructureOnly ? 'only Cloudflare Error 1102: infrastructure' : 'APPLICATION FAILURE'}): ${r.failed.map((f) => f.name).join(', ')}`);
  process.exit(r.ok ? 0 : 1);
}
