import { afterEach, describe, expect, it, vi } from 'vitest';
import robots from '@/app/robots';
import sitemap from '@/app/sitemap';
import { organizationSchema, pageMetadata } from '@/lib/seo';
import { getPageDefinition, type SettingsContent } from '@/lib/cms/pages';
import { getSiteUrl } from '@/lib/site-url';
import { requireOrigin, limitedBody, jsonBody, turnstile } from '@/lib/cloudflare/security';
import type { CloudflareEnv } from '@/lib/cloudflare/types';

const env = { APP_BASE_URL: 'https://uradynamo.fi', TURNSTILE_SECRET_KEY: 'local-test-only' } as CloudflareEnv;
afterEach(() => vi.unstubAllEnvs());

describe('public discovery metadata', () => {
  it('uses Organization without inventing a local business address or VAT registration', () => {
    const defaults = getPageDefinition('asetukset')!.defaults as SettingsContent;
    const settings: SettingsContent = {
      ...defaults, company: { ...defaults.company, businessId: '', street: '', city: '' },
    };
    const schema = organizationSchema(settings);
    expect(schema['@type']).toBe('Organization');
    expect(schema).not.toHaveProperty('address');
    expect(schema).not.toHaveProperty('vatID');
    expect(schema).not.toHaveProperty('taxID');
    const withBusinessId: SettingsContent = {
      ...settings, company: { ...settings.company, businessId: '1234567-8' },
    };
    expect(organizationSchema(withBusinessId)).toHaveProperty('taxID', '1234567-8');
    expect(organizationSchema(withBusinessId)).not.toHaveProperty('vatID');
  });
  it('normalizes canonical origins and lists only unique public pages', () => {
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', ' https://uradynamo.fi/// ');
    expect(getSiteUrl()).toBe('https://uradynamo.fi');
    const urls = sitemap().map(entry => entry.url);
    expect(new Set(urls).size).toBe(urls.length);
    expect(urls).toContain('https://uradynamo.fi/ajanvaraus');
    expect(urls.every(url => url.startsWith('https://uradynamo.fi') && !/\/(admin|api)(\/|$)/.test(url))).toBe(true);
  });
  it('blocks development crawlers and advertises the production sitemap', () => {
    vi.stubEnv('NODE_ENV', 'development');
    expect(robots()).toEqual({ rules: { userAgent: '*', disallow: '/' } });
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', 'https://uradynamo.fi');
    expect(robots()).toEqual({ rules: { userAgent: '*', allow: '/', disallow: ['/api/'] }, sitemap: 'https://uradynamo.fi/sitemap.xml' });
  });
  it('uses published SEO fields for canonical and social metadata', () => {
    const metadata = pageMetadata({ title: 'Fallback', description: 'Fallback description', path: '/uradynamo',
      seo: { title: 'Published title', description: 'Published description', ogImage: '' } });
    expect(metadata.title).toBe('Published title');
    expect(metadata.description).toBe('Published description');
    expect(metadata.alternates?.canonical).toBe('/uradynamo');
    expect(metadata.openGraph).toMatchObject({ url: '/uradynamo', description: 'Published description', locale: 'fi_FI' });
  });
});

describe('public mutation boundary defenses', () => {
  it.each([undefined, 'https://attacker.example', 'null'])('rejects untrusted origin %s', origin => {
    const request = new Request('https://uradynamo.fi/api/contact', { method: 'POST', headers: origin ? { origin } : {} });
    expect(() => requireOrigin(request, env)).toThrow();
  });
  it('requires both origin and destination to match the configured application', () => {
    expect(() => requireOrigin(new Request('https://uradynamo.fi/api/contact', { headers: { origin: env.APP_BASE_URL } }), env)).not.toThrow();
    expect(() => requireOrigin(new Request('https://attacker.example/api/contact', { headers: { origin: env.APP_BASE_URL } }), env)).toThrow();
  });
  it('limits actual UTF-8 bytes even without a content-length header', async () => {
    await expect(limitedBody(new Request('https://uradynamo.fi', { method: 'POST', body: 'ä'.repeat(3) }), 5)).rejects.toMatchObject({ status: 413 });
  });
  it('rejects malformed JSON and incorrect media types', async () => {
    await expect(jsonBody(new Request('https://uradynamo.fi', { method: 'POST', body: '{', headers: { 'content-type': 'application/json' } }))).rejects.toMatchObject({ code: 'invalid_request' });
    await expect(jsonBody(new Request('https://uradynamo.fi', { method: 'POST', body: '{}' }))).rejects.toMatchObject({ code: 'invalid_request' });
  });
  it.each([
    { success: false, hostname: 'uradynamo.fi', action: 'contact' },
    { success: true, hostname: 'attacker.example', action: 'contact' },
    { success: true, hostname: 'uradynamo.fi', action: 'booking' },
  ])('rejects invalid challenge identity %j', async result => {
    const transport = vi.fn(async () => Response.json(result));
    await expect(turnstile(env, new Request('https://uradynamo.fi'), 'token', 'contact', transport)).rejects.toMatchObject({ status: 403 });
  });
  it('fails closed when challenge verification transport is unavailable', async () => {
    const transport = vi.fn(async () => { throw new Error('offline'); });
    await expect(turnstile(env, new Request('https://uradynamo.fi'), 'token', 'contact', transport)).rejects.toMatchObject({ status: 403 });
  });
});
