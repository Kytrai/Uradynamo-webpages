import { describe, expect, it } from 'vitest';
import type { ExecutionContext } from '@cloudflare/workers-types';
import worker from '../../worker';
import { hostPolicy, PRODUCTION_HOSTNAME } from '@/lib/cloudflare/host-policy';
import type { CloudflareEnv } from '@/lib/cloudflare/types';

// Host-level indexing policy (worker.ts): only the production domain, as the
// canonical APP_BASE_URL host, may be indexed. Everything else is noindex.

const PRODUCTION = 'https://uradynamo.fi'; // APP_BASE_URL once the domain is live
const WORKERS_DEV = 'https://uradynamo-webpages.t3jato02.workers.dev'; // current production APP_BASE_URL

const NON_PRODUCTION_HOSTS = [
  'uradynamo-webpages.t3jato02.workers.dev', // production Worker's workers.dev host
  '0956e360-uradynamo-webpages.t3jato02.workers.dev', // preview version URL
  'staging.uradynamo.fi', 'preview.uradynamo.fi', // preview / staging
  'localhost', '127.0.0.1', '[::1]', // local / CI
  'example.com', 'uradynamo.fi.evil.example', 'eviluradynamo.fi', 'uradynamo.com', 'www.www.uradynamo.fi', // unknown
];

describe('hostPolicy (APP_BASE_URL = production domain)', () => {
  it('indexes uradynamo.fi', () => {
    expect(hostPolicy('https://uradynamo.fi/ajanvaraus', PRODUCTION)).toEqual({ indexable: true });
    expect(hostPolicy('https://URADYNAMO.FI/', PRODUCTION)).toEqual({ indexable: true }); // hosts are case-insensitive
  });

  it('redirects www.uradynamo.fi permanently to the indexable apex, keeping path and query', () => {
    expect(hostPolicy('https://www.uradynamo.fi/ajanvaraus?palvelu=x', PRODUCTION))
      .toEqual({ redirectTo: 'https://uradynamo.fi/ajanvaraus?palvelu=x' });
  });

  it.each(NON_PRODUCTION_HOSTS)('keeps %s noindex', host => {
    expect(hostPolicy(`https://${host}/`, PRODUCTION)).toEqual({ indexable: false });
  });
});

describe('hostPolicy (current production: APP_BASE_URL = workers.dev)', () => {
  it('keeps the workers.dev host noindex even though it is canonical', () => {
    expect(hostPolicy(`${WORKERS_DEV}/`, WORKERS_DEV)).toEqual({ indexable: false });
  });
  it('keeps uradynamo.fi noindex until it is the canonical APP_BASE_URL', () => {
    expect(hostPolicy('https://uradynamo.fi/', WORKERS_DEV)).toEqual({ indexable: false });
    expect(hostPolicy('https://www.uradynamo.fi/', WORKERS_DEV)).toEqual({ indexable: false });
  });
});

describe('no preview or test deployment can make itself indexable', () => {
  const nonProductionBases = [WORKERS_DEV, 'http://127.0.0.1:8787', 'http://localhost:3000',
    'https://staging.uradynamo.fi', 'https://0956e360-uradynamo-webpages.t3jato02.workers.dev', 'https://example.com'];
  const requestHosts = [...NON_PRODUCTION_HOSTS, PRODUCTION_HOSTNAME, `www.${PRODUCTION_HOSTNAME}`];
  it.each(nonProductionBases)('APP_BASE_URL %s: no request host is indexable', base => {
    for (const host of [...requestHosts, new URL(base).host]) {
      const policy = hostPolicy(`https://${host}/`, base);
      expect(policy.indexable, `${host} under ${base}`).not.toBe(true);
    }
  });
});

describe('worker.fetch applies the policy to responses', () => {
  const ctx = {} as ExecutionContext;
  const call = (url: string, base: string) =>
    worker.fetch(new Request(url), { APP_BASE_URL: base } as CloudflareEnv, ctx);

  it('serves the canonical production host without X-Robots-Tag and with the crawlable robots.txt', async () => {
    const page = await call('https://uradynamo.fi/', PRODUCTION);
    expect(page.status).toBe(200);
    expect(page.headers.get('X-Robots-Tag')).toBeNull();
    expect(await page.text()).toContain('<meta name="robots" content="index, follow"/>');
    const robots = await call('https://uradynamo.fi/robots.txt', PRODUCTION);
    expect(robots.headers.get('X-Robots-Tag')).toBeNull();
    expect(await robots.text()).toMatch(/Allow: \//);
  });

  it('redirects www.uradynamo.fi with 301', async () => {
    const res = await call('https://www.uradynamo.fi/yhteystiedot', PRODUCTION);
    expect(res.status).toBe(301);
    expect(res.headers.get('Location')).toBe('https://uradynamo.fi/yhteystiedot');
  });
  it.each(['/admin','/admin/login','/admin/kalenteri'])('keeps %s private even on the indexable production host without a Next proxy', async path => {
    const response = await call(`https://uradynamo.fi${path}`,PRODUCTION);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(response.headers.get('X-Robots-Tag')).toBe('noindex, nofollow');
    expect(response.headers.get('Content-Security-Policy')).toContain("frame-ancestors 'none'");
  });
  it.each([false,true])('serves only the session-free login artifact (RSC=%s) without forwarding cookies to assets', async rsc => {
    const requests: Request[] = [];
    const env = {APP_BASE_URL:PRODUCTION,ASSETS:{fetch:async (request:Request) => {
      requests.push(request); return new Response('static-login-form');
    }}} as unknown as CloudflareEnv;
    const response = await worker.fetch(new Request(`${PRODUCTION}/admin/login`,{headers:{cookie:'private-session',...(rsc ? {RSC:'1'} : {})}}),env,ctx);
    expect(await response.text()).toBe('static-login-form');
    expect(new URL(requests[0].url).pathname).toBe(`/cdn-cgi/prerender/admin-login.${rsc ? 'rsc' : 'html'}`);
    expect(requests[0].headers.get('cookie')).toBeNull();
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(response.headers.get('X-Robots-Tag')).toBe('noindex, nofollow');
    requests.length = 0;
    await worker.fetch(new Request(`${PRODUCTION}/admin/kalenteri`),env,ctx);
    expect(requests).toHaveLength(0);
  });

  it.each([
    [`${WORKERS_DEV}/`, WORKERS_DEV], // current production configuration
    ['https://staging.uradynamo.fi/', 'https://staging.uradynamo.fi'], // staging with its own APP_BASE_URL
    ['http://127.0.0.1:8787/', 'http://127.0.0.1:8787'], // local / CI wrangler config
    ['https://uradynamo.fi.evil.example/', PRODUCTION], // unknown host
  ])('%s (APP_BASE_URL %s): noindex header overrides the page meta and robots.txt disallows all', async (url, base) => {
    const page = await call(url, base);
    expect(page.headers.get('X-Robots-Tag')).toBe('noindex, nofollow');
    const robots = await call(new URL('/robots.txt', url).toString(), base);
    expect(robots.headers.get('X-Robots-Tag')).toBe('noindex, nofollow');
    expect(await robots.text()).toBe('User-agent: *\nDisallow: /\n');
  });
});
