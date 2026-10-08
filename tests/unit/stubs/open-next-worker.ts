// Stand-in for the generated .open-next/worker.js (built by build:cloudflare), so
// unit tests can drive worker.ts. Mirrors what the production Next build serves:
// pages carry <meta name="robots" content="index, follow"> (isIndexable() is true
// in production builds) and /robots.txt allows crawling; host-level noindex is
// worker.ts's job.
const nextWorker = {
  async fetch(request: Request) {
    const { pathname } = new URL(request.url);
    if (pathname === '/robots.txt') {
      return new Response('User-Agent: *\nAllow: /\nDisallow: /api/\n\nSitemap: https://uradynamo.fi/sitemap.xml\n',
        { headers: { 'Content-Type': 'text/plain' } });
    }
    return new Response('<!doctype html><html><head><meta name="robots" content="index, follow"/></head><body>ok</body></html>',
      { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
  },
};

export default nextWorker;
