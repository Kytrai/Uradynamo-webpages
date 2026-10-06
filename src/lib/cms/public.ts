import "server-only";
import { connection } from "next/server";
import { cloudflareEnv } from "@/lib/cloudflare/context";
import { loadContent } from "@/lib/cloudflare/content";
import { query } from "@/lib/cloudflare/types";
import { mediaItem, type MediaRow } from "@/lib/cloudflare/media";
import { images } from "@/content/images";
import { listVideos as d1Videos } from "@/lib/cloudflare/videos";
import type { SiteImage } from "@/content/images";
import { getDb } from "@/lib/db";
import { errorInfo, logEvent } from "@/lib/log";
import { collectImageRefs, contentSchema, withDefaults } from "./fields";
import { resolveImages } from "./media";
import { collectVideoRefs } from "./video-ref";
import { resolveVideos, type ResolvedVideo } from "./videos";
import {
  getPageDefinition,
  type AboutContent,
  type ContactContent,
  type HomeContent,
  type ServiceContent,
  type SettingsContent,
} from "./pages";

/**
 * Published content for the public site.
 *
 * Public pages are statically generated and regenerated when content is
 * published (revalidatePath in the publish action). If the database is down
 * while a page regenerates, the error propagates and Next.js keeps serving the
 * last good version of the page. During the build, defaults are used instead.
 * (Booking never uses this path: it always reads live data.)
 */

type ContentByKey = {
  etusivu: HomeContent;
  "ura-ja-osaaminen": ServiceContent;
  "opetus-ja-koulutus": ServiceContent;
  "fysioterapia-ja-toimintakyky": ServiceContent;
  "liike-ja-hyvinvointi": ServiceContent;
  uradynamo: AboutContent;
  yhteystiedot: ContactContent;
  asetukset: SettingsContent;
};

const isBuild = () => process.env.NEXT_PHASE === "phase-production-build";

const identity = (html: string) => html;

export async function getPublished<K extends keyof ContentByKey>(key: K): Promise<ContentByKey[K]> {
  await connection();
  const cf = cloudflareEnv();
  if (cf) return (await loadContent(cf.DB,key)).content as ContentByKey[K];
  const def = getPageDefinition(key)!;
  const defaults = structuredClone(def.defaults) as ContentByKey[K];
  const sql = getDb();
  if (!sql) return defaults;
  let stored: unknown;
  try {
    const rows = await sql<{ published: unknown }[]>`select published from public.pages where key = ${key}`;
    stored = rows[0]?.published;
  } catch (error) {
    logEvent("error", "cms.read_failed", { key, ...errorInfo(error) });
    if (isBuild()) return defaults;
    throw error; // keep serving the previously generated page
  }
  if (!stored) return defaults;
  const merged = withDefaults(defaults, stored);
  // Rich text was sanitised on save and is sanitised again when rendered.
  const valid = contentSchema(def.fields, identity).safeParse(merged);
  if (!valid.success) {
    logEvent("error", "cms.invalid_published_content", { key });
    return defaults;
  }
  return merged;
}

export type ImageResolver = (ref: string) => SiteImage;

const missing: SiteImage = { src: "", alt: "", width: 1600, height: 1200 };

/** Resolves every image reference in the given contents to a displayable image. */
export async function imageResolver(...contents: unknown[]): Promise<ImageResolver> {
  const refs = new Set<string>();
  for (const c of contents) collectImageRefs(c, refs);
  const cf = cloudflareEnv();
  if (cf) {
    const uploaded = new Map((await query<MediaRow>(cf.DB,"SELECT * FROM media")).map(row => [row.id,mediaItem(row)]));
    return ref => {
      if (ref.startsWith("builtin:")) return (images as Record<string,SiteImage>)[ref.slice(8)] ?? missing;
      const item = uploaded.get(ref.slice(6));
      return item ? {src:item.url,alt:item.alt,width:item.width,height:item.height,position:`${item.focalX}% ${item.focalY}%`} : missing;
    };
  }
  let map = new Map<string, SiteImage>();
  try {
    map = await resolveImages(getDb(), refs);
  } catch (error) {
    logEvent("error", "cms.media_read_failed", errorInfo(error));
    if (!isBuild()) throw error;
    map = await resolveImages(null, refs);
  }
  return (ref: string) => map.get(ref) ?? missing;
}

export type VideoResolver = (ref: string) => ResolvedVideo | null;

/** Resolves uploaded videos ("video:<uuid>") in the given contents to playable files. */
export async function videoResolver(...contents: unknown[]): Promise<VideoResolver> {
  const refs = new Set<string>();
  for (const c of contents) collectVideoRefs(c, refs);
  const cf = cloudflareEnv();
  if (cf) {
    const items = new Map((await d1Videos(cf.DB)).map(row => [`video:${row.id}`,{src:`/media/${row.object_key}`,type:row.content_type === "video/quicktime" ? "video/mp4" : row.content_type,width:row.width,height:row.height} as ResolvedVideo]));
    return ref => items.get(ref) ?? null;
  }
  let map = new Map<string, ResolvedVideo>();
  try {
    map = await resolveVideos(getDb(), refs);
  } catch (error) {
    logEvent("error", "cms.video_read_failed", errorInfo(error));
    if (!isBuild()) throw error;
  }
  return (ref: string) => map.get(ref) ?? null;
}
