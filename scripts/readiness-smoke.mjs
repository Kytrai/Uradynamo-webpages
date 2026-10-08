import { mkdir, writeFile } from 'node:fs/promises';

// GET-only: never invoke login, booking, contact, cron, or email mutation endpoints.
const target = new URL(process.env.READINESS_BASE_URL ?? 'http://localhost:8787');
if (target.username || target.password || target.search || target.hash || target.pathname !== '/') {
  throw new Error('READINESS_BASE_URL must be an origin without credentials or query');
}
if (target.protocol !== 'https:' && !['localhost', '127.0.0.1', '[::1]'].includes(target.hostname)) {
  throw new Error('Remote smoke targets require HTTPS');
}
const checks = [];
async function check(path, expected, inspect = () => true, headers = {}) {
  try {
    const response = await fetch(new URL(path, target), { method: 'GET', redirect: 'manual', headers, signal: AbortSignal.timeout(15000) });
    const body = await response.text();
    const pass = expected.includes(response.status) && inspect(response, body);
    checks.push({ path, status: response.status, result: pass ? 'PASS' : 'FAIL' });
  } catch {
    checks.push({ path, result: 'FAIL', reason: 'network_or_timeout' });
  }
}
for (const path of ['/', '/ura-ja-osaaminen', '/opetus-ja-koulutus', '/fysioterapia-ja-toimintakyky', '/liike-ja-hyvinvointi', '/uradynamo', '/ajanvaraus', '/yhteystiedot', '/tietosuoja', '/ajanvarausehdot', '/admin/login']) {
  await check(path, [200], (r, body) => r.headers.get('content-type')?.includes('text/html') && body.includes('<html'));
}
await check('/robots.txt', [200], (_, body) => /User-agent:/i.test(body));
await check('/sitemap.xml', [200], (_, body) => /<urlset[\s>]/.test(body));
await check('/api/health', [200], (_, body) => { try { return JSON.parse(body).ok === true; } catch { return false; } });
await check('/api/booking/services', [200], (_, body) => { try { return JSON.parse(body).services.length > 0; } catch { return false; } });
for (const path of ['/api/admin/session', '/api/admin/bookings', '/api/admin/media', '/api/admin/content']) {
  await check(path, [401]);
}
await check('/admin/varaukset', [302, 303, 307, 308], r => /\/admin\/login/.test(r.headers.get('location') ?? ''));
await check('/readiness-missing-page-824c9', [404]);
for (const agent of ['Googlebot', 'bingbot', 'OAI-SearchBot']) {
  await check('/', [200], (_, body) => body.includes('UraDynamo') && /<h1[\s>]/.test(body), { 'User-Agent': agent });
}
await mkdir('test-results', { recursive: true });
await writeFile('test-results/production-smoke.json', JSON.stringify({ target: target.origin, time: new Date().toISOString(), mode: 'GET_ONLY', checks }, null, 2));
for (const result of checks) console.log(`${result.result} GET ${result.path}${result.status ? ` (${result.status})` : ''}`);
process.exitCode = checks.some(c => c.result === 'FAIL') ? 1 : 0;
