import "server-only";
import { cloudflareEnv } from "@/lib/cloudflare/context";
import { loadContent } from "@/lib/cloudflare/content";
import { serviceAreas } from "@/content/services";
import { getDb } from "@/lib/db";
import { getPageDefinition } from "./pages";
import { getPageState } from "./store";
import { getPublished, imageResolver, videoResolver, type ImageResolver } from "./public";
import type { AboutContent, ContactContent, HomeContent, ServiceContent, SettingsContent } from "./pages";

/**
 * Where page content comes from: the published version (public site) or, for
 * one page, the current draft (admin preview).
 */
export type ContentMode = { previewKey?: string };

async function load<T>(key: string, mode: ContentMode): Promise<T> {
  if (mode.previewKey === key) {
    const cf = cloudflareEnv();
    if (cf) return (await loadContent(cf.DB,key,true)).content as T;
    const sql = getDb();
    if (sql) return (await getPageState(sql, key)).draft as T;
  }
  return getPublished(key as never) as Promise<T>;
}

export type ServiceArea = { slug: string; href: string; content: ServiceContent };

/**
 * Site settings for the header/footer. Falls back to defaults if the database
 * is unreachable, so dynamic pages (booking, contact) still render and can
 * show their own clear status instead of an error page.
 */
export async function loadSettings(mode: ContentMode = {}): Promise<SettingsContent> {
  try {
    return await load<SettingsContent>("asetukset", mode);
  } catch {
    return structuredClone(getPageDefinition("asetukset")!.defaults) as SettingsContent;
  }
}

export async function loadHome(mode: ContentMode = {}) {
  const [home, about, ...services] = await Promise.all([
    load<HomeContent>("etusivu", mode),
    load<AboutContent>("uradynamo", mode),
    ...serviceAreas.map((a) => load<ServiceContent>(a.slug, mode)),
  ]);
  const areas: ServiceArea[] = serviceAreas.map((a, i) => ({ slug: a.slug, href: a.href, content: services[i] }));
  const [img, vid] = await Promise.all([imageResolver(home, about, services), videoResolver(home.videos)]);
  return { home, about, areas, img, vid };
}

export async function loadService(slug: string, mode: ContentMode = {}) {
  const contents = await Promise.all(serviceAreas.map((a) => load<ServiceContent>(a.slug, mode)));
  const index = serviceAreas.findIndex((a) => a.slug === slug);
  const content = contents[index];
  const others = serviceAreas
    .map((a, i) => ({ slug: a.slug, href: a.href, title: contents[i].title }))
    .filter((o) => o.slug !== slug);
  const [img, vid] = await Promise.all([imageResolver(content), videoResolver(content.videos)]);
  return { area: serviceAreas[index], content, others, img: img as ImageResolver, vid };
}

export async function loadAbout(mode: ContentMode = {}) {
  const [about, home] = await Promise.all([load<AboutContent>("uradynamo", mode), load<HomeContent>("etusivu", mode)]);
  const [img, vid] = await Promise.all([imageResolver(about), videoResolver(about.videos)]);
  return { about, home, img, vid };
}

/** The contact form keeps working during a database outage (it only sends email). */
export async function loadContact(mode: ContentMode = {}) {
  const [contact, settings] = await Promise.all([
    load<ContactContent>("yhteystiedot", mode).catch(
      () => structuredClone(getPageDefinition("yhteystiedot")!.defaults) as ContactContent,
    ),
    loadSettings(mode),
  ]);
  return { contact, settings };
}
