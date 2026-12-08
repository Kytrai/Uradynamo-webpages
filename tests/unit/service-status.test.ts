import { readFileSync, readdirSync } from 'node:fs';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createD1Booking, unreleasedServices } from '@/lib/cloudflare/booking';
import { handleApi } from '@/lib/cloudflare/api';
import { loadContent, saveContent } from '@/lib/cloudflare/content';
import { addLocalDays, localParts } from '@/lib/cloudflare/time';
import { contentSchema, withDefaults } from '@/lib/cms/fields';
import { getPageDefinition, serviceKeys, type ServiceContent as StoredService } from '@/lib/cms/pages';
import { sanitizeRichText } from '@/lib/cms/sanitize';
import { serviceSchema } from '@/lib/seo';
import { serviceAreas } from '@/content/services';
import {
  BOOKING_LINKS, bookingStatesOf, comingLabel, isBookable, isListed, serviceAnchor, unreleasedBookingSlugs,
} from '@/lib/services/status';
import type { CloudflareEnv } from '@/lib/cloudflare/types';

// Mutable view of a service page's content for the tests.
type ServiceContent = Omit<StoredService, 'items'> & { items: { title: string; text: string; status: string; availableFrom: string; booking: string }[] };
const defaults = (key: string) => structuredClone(getPageDefinition(key)!.defaults) as unknown as ServiceContent;
const allDefaultItems = () => serviceKeys.flatMap(k => defaults(k).items);
const item = (title: string) => allDefaultItems().find(i => i.title === title)!;

describe('service status rules', () => {
  it('labels coming services, with and without an estimated start', () => {
    expect(comingLabel({ status: 'coming', availableFrom: 'kesällä 2027' })).toBe('Tulossa kesällä 2027');
    expect(comingLabel({ status: 'coming', availableFrom: '  ' })).toBe('Tulossa pian');
    expect(comingLabel({ status: 'available', availableFrom: 'kesällä 2027' })).toBeNull();
    expect(comingLabel({ status: 'hidden', availableFrom: '' })).toBeNull();
  });
  it('holds back booking services linked from coming or hidden services', () => {
    const blocked = unreleasedBookingSlugs([
      { status: 'coming', booking: 'uraohjaus' },
      { status: 'hidden', booking: 'hieronta' },
      { status: 'available', booking: 'fysioterapia' },
      { status: 'coming', booking: '' },
    ]);
    expect([...blocked].sort()).toEqual(['hieronta', 'uraohjaus']);
  });
  it('keeps a booking service closed while any service linking to it is unreleased', () => {
    const blocked = unreleasedBookingSlugs([{ status: 'available', booking: 'x' }, { status: 'coming', booking: 'x' }]);
    expect(blocked.has('x')).toBe(true);
  });
  it('is bookable only when switched on and not held back', () => {
    const none = new Set<string>(), held = new Set(['uraohjaus']);
    expect(isBookable({ slug: 'uraohjaus', active: 1 }, none)).toBe(true);
    expect(isBookable({ slug: 'uraohjaus', active: 0 }, none)).toBe(false);
    expect(isBookable({ slug: 'uraohjaus', active: 1 }, held)).toBe(false);
  });
  it('reads status and booking link from stored content, legacy items as available', () => {
    expect(bookingStatesOf({ items: [{ title: 'Vanha' }, { status: 'coming', booking: 'uraohjaus' }] }))
      .toEqual([{ status: 'available', booking: '' }, { status: 'coming', booking: 'uraohjaus' }]);
    expect(bookingStatesOf(null)).toEqual([]);
  });
  it('builds stable anchors for Finnish service names', () => {
    expect(serviceAnchor('Erityinen tuki')).toBe('palvelu-erityinen-tuki');
    expect(serviceAnchor('Ryhmäliikunta')).toBe('palvelu-ryhmaliikunta');
    expect(serviceAnchor('Hyvinvointi & ölyt')).toBe('palvelu-hyvinvointi-olyt');
  });
});

describe('default service content (client feedback 2026-10)', () => {
  it('marks career guidance services as coming in summer 2027 without booking links', () => {
    for (const service of defaults('ura-ja-osaaminen').items) {
      expect(service).toMatchObject({ status: 'coming', availableFrom: 'kesällä 2027' });
      expect(service.booking).toBe('');
    }
  });
  it('lists hieronta and urheiluhieronta without booking (availability not confirmed)', () => {
    for (const title of ['Hieronta', 'Urheiluhieronta']) expect(item(title).status).toBe('coming');
    expect(defaults('fysioterapia-ja-toimintakyky').items.map(i => i.title)).toEqual(expect.arrayContaining(['Hieronta', 'Urheiluhieronta']));
  });
  it('shows ryhmäohjaus as coming and ryhmäliikunta as available in their areas', () => {
    expect(defaults('ura-ja-osaaminen').items.find(i => i.title === 'Ryhmäohjaus')?.status).toBe('coming');
    expect(defaults('liike-ja-hyvinvointi').items.find(i => i.title === 'Ryhmäliikunta')?.status).toBe('available');
    expect(defaults('liike-ja-hyvinvointi').keywords).toContain('Ryhmäliikunta');
  });
  it('uses confirmed qualifications without changing unreleased service availability', () => {
    const about = JSON.stringify(getPageDefinition('uradynamo')!.defaults);
    expect(about).not.toMatch(/opinto-ohjaaja|erityisopettaja|hieroja/i);
    for (const key of serviceKeys) {
      const page = defaults(key);
      const offered = [page.summary, ...page.keywords, page.cta.text, page.seo.title, ...page.items.filter(i => i.status === 'available').map(i => i.title)].join(' ');
      expect(offered, key).not.toMatch(/opinto-ohjau|erityinen tuki|hieronta/i);
    }
    expect(JSON.stringify(getPageDefinition('etusivu')!.defaults)).not.toMatch(/opinto-ohjau/i);
  });
  it('links only to booking services that exist in the database migrations', () => {
    const sql = readdirSync(new URL('../../migrations/', import.meta.url)).filter(f => f.endsWith('.sql'))
      .map(f => readFileSync(new URL(`../../migrations/${f}`, import.meta.url), 'utf8')).join('\n');
    for (const { value } of BOOKING_LINKS.filter(l => l.value)) expect(sql, value).toContain(`'${value}'`);
    for (const i of allDefaultItems()) expect(BOOKING_LINKS.map(l => l.value)).toContain(i.booking);
  });
  it('points every "Varaa aika" call to action at a service that is not held back', () => {
    const unreleased = unreleasedBookingSlugs(allDefaultItems());
    for (const area of serviceAreas) {
      const slug = new URL(area.cta.href, 'https://x').searchParams.get('palvelu');
      if (slug) expect(unreleased.has(slug), area.slug).toBe(false);
    }
  });
});

describe('content model: service status fields', () => {
  const def = getPageDefinition('ura-ja-osaaminen')!;
  const schema = contentSchema(def.fields, sanitizeRichText);
  it('content published before the status fields existed stays valid and available', () => {
    const legacy = structuredClone(def.defaults) as { items: Record<string, unknown>[] };
    legacy.items = [{ title: 'Vanha palvelu', text: 'Tallennettu ennen tilakenttiä.' }];
    const parsed = schema.parse(withDefaults(def.defaults, legacy)) as unknown as ServiceContent;
    expect(parsed.items).toEqual([{ title: 'Vanha palvelu', text: 'Tallennettu ennen tilakenttiä.', status: 'available', availableFrom: '', booking: '' }]);
  });
  it('rejects unknown statuses and booking links', () => {
    const bad = defaults('ura-ja-osaaminen');
    bad.items[0].status = 'tulossa-pian' as never;
    expect(schema.safeParse(bad).success).toBe(false);
    const bad2 = defaults('ura-ja-osaaminen');
    bad2.items[0].booking = 'olematon' as never;
    expect(schema.safeParse(bad2).success).toBe(false);
  });
  it('announces only available services to search engines (JSON-LD)', () => {
    const names = serviceSchema('/ura-ja-osaaminen', defaults('ura-ja-osaaminen') as unknown as StoredService).hasOfferCatalog.itemListElement.map(o => o.itemOffered.name);
    expect(names).not.toContain('Uraohjaus opintojen tueksi');
    expect(names).not.toContain('Uraohjaus');
    expect(names).not.toContain('Erityinen tuki');
  });
  it('hidden services are not listed', () => {
    expect(isListed({ status: 'hidden' })).toBe(false);
    expect(isListed({ status: 'coming' })).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Integration: real migrations in workerd D1, booking API called directly.
// ---------------------------------------------------------------------------
let mf: Miniflare, env: CloudflareEnv;
const request = (path: string, method = 'GET', body?: unknown) => new Request(`https://example.com${path}`,
  { method, headers: { origin: 'https://example.com', 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
const now = Date.now();
const day = addLocalDays(localParts(now).date, 3);
const customer = { name: 'Testi Asiakas', email: 'asiakas@example.com' };

async function publishItems(key: string, change: (items: ServiceContent['items']) => void) {
  const current = await loadContent(env.DB, key, true);
  const content = current.content as unknown as ServiceContent;
  change(content.items);
  await saveContent(env, key, content, current.version, true);
}
const setActive = (slug: string, active: 0 | 1) => env.DB.prepare('UPDATE services SET active = ? WHERE slug = ?').bind(active, slug).run();

describe('booking API refuses services that are not released (workerd D1)', () => {
  beforeAll(async () => {
    mf = new Miniflare(convertV4MiniflareOptions({ modules: true, script: 'export default { fetch() { return new Response("ok") } }',
      compatibilityDate: '2026-10-06', d1Databases: ['DB'], r2Buckets: ['MEDIA'] }));
    env = { DB: await mf.getD1Database('DB') as unknown as D1Database, MEDIA: await mf.getR2Bucket('MEDIA') as unknown as R2Bucket,
      EMAIL_QUEUE: { send: vi.fn(async () => {}) } as unknown as CloudflareEnv['EMAIL_QUEUE'], RESEND_API_KEY: 'test-secret',
      ADMIN_EMAIL: 'owner@example.com', EMAIL_FROM: 'UraDynamo <sender@example.com>', APP_BASE_URL: 'https://example.com',
      TURNSTILE_SECRET_KEY: 'turnstile-test-secret', RATE_LIMIT_SECRET: 'test-rate-secret' };
    const dir = new URL('../../migrations/', import.meta.url);
    for (const file of readdirSync(dir).filter(name => name.endsWith('.sql')).sort()) {
      const sql = readFileSync(new URL(file, dir), 'utf8').replace(/^--.*$/gm, '');
      for (const statement of sql.split(/;\s*(?=(?:CREATE|INSERT|PRAGMA|DROP|UPDATE)\b|$)/).filter(s => s.trim()))
        await env.DB.prepare(statement.trim() + ';').run();
    }
  }, 60_000);
  afterAll(async () => { await mf?.dispose(); });
  beforeEach(async () => {
    await env.DB.batch(['email_outbox', 'booking_slot_locks', 'bookings', 'content_entries', 'content_revisions', 'rate_limits', 'audit_log']
      .map(t => env.DB.prepare(`DELETE FROM ${t}`)));
    await env.DB.prepare('UPDATE booking_settings SET min_notice_minutes = 0, max_days_ahead = 60 WHERE id = 1').run();
    await env.DB.prepare('DELETE FROM availability_rules').run();
    for (let d = 1; d <= 7; d++) await env.DB.prepare('INSERT INTO availability_rules(id,weekday,start_time,end_time) VALUES(?,?,?,?)')
      .bind(crypto.randomUUID(), d, '09:00', '17:00').run();
    await env.DB.prepare("UPDATE services SET active = CASE WHEN slug IN ('uraohjaus','opinto-ohjaus','erityinen-tuki','hieronta','urheiluhieronta') THEN 0 ELSE 1 END").run();
  });

  it('keeps new services disabled and aligns introductory booking duration', async () => {
    const rows = (await env.DB.prepare("SELECT slug, active FROM services WHERE slug IN ('uraohjaus','erityinen-tuki','hieronta','urheiluhieronta') ORDER BY slug").all()).results;
    expect(rows).toHaveLength(4);
    const career = (await env.DB.prepare("SELECT active FROM services WHERE slug = 'opinto-ohjaus'").first<number>('active'));
    const introDuration = (await env.DB.prepare("SELECT duration_minutes FROM services WHERE slug = 'tutustumiskeskustelu'").first<number>('duration_minutes'));
    expect(career).toBe(0);
    expect(introDuration).toBe(15);
  });

  it('lists only bookable services publicly', async () => {
    const res = await handleApi(request('/api/booking/services'), env);
    const services = ((await res.json()) as { services: { slug: string; duration: number }[] }).services;
    const slugs = services.map(s => s.slug);
    expect(slugs).toEqual(expect.arrayContaining(['fysioterapia', 'personal-training', 'tutustumiskeskustelu']));
    for (const s of ['uraohjaus', 'opinto-ohjaus', 'erityinen-tuki', 'hieronta', 'urheiluhieronta']) expect(slugs).not.toContain(s);
    expect(services.find(s => s.slug === 'tutustumiskeskustelu')?.duration).toBe(15);
  });

  it('refuses a coming service through every booking path even when switched on for booking', async () => {
    await setActive('hieronta', 1); // owner ticks "Ajanvarauksessa" too early
    expect([...await unreleasedServices(env.DB)]).toContain('hieronta');
    const list = await (await handleApi(request('/api/booking/services'), env)).json() as { services: { slug: string }[] };
    expect(list.services.map(s => s.slug)).not.toContain('hieronta');
    expect((await handleApi(request(`/api/booking/availability?service=hieronta&from=${day}&to=${day}`), env)).status).toBe(404);
    // Direct API call bypassing the UI: single booking (same function as POST /api/booking and admin booking).
    await expect(createD1Booking(env, { service: 'hieronta', date: day, time: '10:00', ...customer }, crypto.randomUUID(), 'web', now))
      .rejects.toMatchObject({ code: 'unknown_service', status: 404 });
    await expect(createD1Booking(env, { service: 'hieronta', date: day, time: '10:00', ...customer }, crypto.randomUUID(), 'admin', now))
      .rejects.toMatchObject({ code: 'unknown_service' });
    // Several times at once (public group booking path).
    const group = await handleApi(request('/api/booking/group/preview', 'POST', { service: 'hieronta', slots: [{ date: day, time: '10:00' }, { date: day, time: '12:00' }] }), env);
    expect(group.status).toBe(404);
    expect(await env.DB.prepare('SELECT count(*) AS n FROM bookings').first('n')).toBe(0);
  });

  it('still books available services normally', async () => {
    // The introductory discussion offers every method, so the choice is explicit.
    const methodId = await env.DB.prepare("SELECT id FROM meeting_methods WHERE name = 'Paikan päällä'").first<string>('id');
    const result = await createD1Booking(env, { service: 'tutustumiskeskustelu', date: day, time: '10:00', ...customer, meetingMethodId: methodId! }, crypto.randomUUID(), 'web', now);
    expect(result.booking.status).toBe('confirmed');
    expect((await handleApi(request(`/api/booking/availability?service=opinto-ohjaus&from=${day}&to=${day}`), env)).status).toBe(404);
  });

  it('opens booking only after status → Saatavilla is published AND booking is switched on', async () => {
    await publishItems('fysioterapia-ja-toimintakyky', items => {
      const massage = items.find(i => i.title === 'Hieronta')!;
      massage.status = 'available';
    });
    // Released on the site, but booking still off in Ajanvaraus → Palvelut.
    await expect(createD1Booking(env, { service: 'hieronta', date: day, time: '10:00', ...customer }, crypto.randomUUID(), 'web', now))
      .rejects.toMatchObject({ code: 'unknown_service' });
    await setActive('hieronta', 1);
    const result = await createD1Booking(env, { service: 'hieronta', date: day, time: '10:00', ...customer }, crypto.randomUUID(), 'web', now);
    expect(result.booking.status).toBe('confirmed');
  });

  it('a draft (unpublished) status change does not open booking', async () => {
    const current = await loadContent(env.DB, 'fysioterapia-ja-toimintakyky', true);
    const content = current.content as unknown as ServiceContent;
    content.items.find(i => i.title === 'Hieronta')!.status = 'available';
    await saveContent(env, 'fysioterapia-ja-toimintakyky', content, current.version, false);
    await setActive('hieronta', 1);
    await expect(createD1Booking(env, { service: 'hieronta', date: day, time: '10:00', ...customer }, crypto.randomUUID(), 'web', now))
      .rejects.toMatchObject({ code: 'unknown_service' });
  });

  it('hiding a service closes its booking immediately', async () => {
    await publishItems('fysioterapia-ja-toimintakyky', items => { items.find(i => i.booking === 'fysioterapia')!.status = 'hidden'; });
    expect((await handleApi(request(`/api/booking/availability?service=fysioterapia&from=${day}&to=${day}`), env)).status).toBe(404);
    await expect(createD1Booking(env, { service: 'fysioterapia', date: day, time: '10:00', ...customer }, crypto.randomUUID(), 'web', now))
      .rejects.toMatchObject({ code: 'unknown_service' });
  });
});
