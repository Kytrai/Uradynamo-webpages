export const SECURITY_CSP = [
  "default-src 'self'", "script-src 'self' 'unsafe-inline' https://challenges.cloudflare.com",
  "style-src 'self' 'unsafe-inline'", "img-src 'self' data: blob: https://images.unsplash.com",
  "font-src 'self'", "connect-src 'self' https://challenges.cloudflare.com",
  "frame-src https://challenges.cloudflare.com https://www.youtube-nocookie.com https://www.youtube.com https://player.vimeo.com",
  "media-src 'self' blob:", "frame-ancestors 'none'", "base-uri 'self'", "form-action 'self'", "object-src 'none'",
].join('; ');

/**
 * HTML pages carry `no-transform`, so Cloudflare does not rewrite them, for
 * example by injecting the Web Analytics beacon: the CSP above blocks it and
 * the privacy notice promises no analytics. Existing cache directives are kept.
 */
export function withNoTransform(headers: Headers): void {
  if (!(headers.get('Content-Type') ?? '').toLowerCase().startsWith('text/html')) return;
  const current = headers.get('Cache-Control') ?? '';
  if (/(^|,)\s*no-transform\s*(,|$)/i.test(current)) return;
  headers.set('Cache-Control', current.trim() ? `${current}, no-transform` : 'no-transform');
}
