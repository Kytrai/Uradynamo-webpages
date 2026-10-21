import "server-only";
import { cache } from "react";
import { connection } from "next/server";
import { cloudflareEnv } from "@/lib/cloudflare/context";
import { loadContent } from "@/lib/cloudflare/content";
import { query } from "@/lib/cloudflare/types";
import { mediaItem, type MediaRow } from "@/lib/cloudflare/media";
import { listVideos } from "@/lib/cloudflare/videos";
import { images, type SiteImage } from "@/content/images";
import { getPageDefinition } from "./pages";
import snapshot from '@/content/publication-snapshot.json';
import type { AboutContent, ContactContent, HomeContent, ServiceContent, ServicesIndexContent, SettingsContent } from "./pages";

/**
 * Published content for the public site, read from D1 through the Worker's
 * bindings at request time. Without bindings (only during `next build`) the
 * page definitions' defaults are used.
 */

type ContentByKey = {
  etusivu: HomeContent;
  "ura-ja-osaaminen": ServiceContent;
  "opetus-ja-koulutus": ServiceContent;
  "fysioterapia-ja-toimintakyky": ServiceContent;
  "liike-ja-hyvinvointi": ServiceContent;
  palvelut: ServicesIndexContent;
  uradynamo: AboutContent;
  yhteystiedot: ContactContent;
  asetukset: SettingsContent;
};

// Metadata, layout and page may request the same content during one render.
// React's request-scoped cache shares that D1 read and schema validation only
// within that render; the next request still sees newly published content.
export const getPublished = cache(async <K extends keyof ContentByKey>(key: K): Promise<ContentByKey[K]> => {
  if (process.env.URADYNAMO_STATIC_PUBLICATION === '1') {
    const entries=snapshot.entries as Record<string,unknown>;
    return structuredClone(entries[key] ?? getPageDefinition(key)!.defaults) as ContentByKey[K];
  }
  await connection();
  const cf = cloudflareEnv();
  if (cf) return (await loadContent(cf.DB, key)).content as ContentByKey[K];
  return structuredClone(getPageDefinition(key)!.defaults) as ContentByKey[K];
});

export type ImageResolver = (ref: string) => SiteImage;

const missing: SiteImage = { src: "", alt: "", width: 1600, height: 1200 };
const builtin = (ref: string) => (images as Record<string, SiteImage>)[ref.slice(8)] ?? missing;

/** Resolves image references ("builtin:<name>" or "media:<uuid>") to displayable images. */
export const imageResolver = cache(async (): Promise<ImageResolver> => {
  if (process.env.URADYNAMO_STATIC_PUBLICATION === '1') {
    const uploaded=new Map((snapshot.media as Array<{id:string;object_key:string;alt_text:string;width:number;height:number;focal_x:number;focal_y:number}>).map(row=>[row.id,row]));
    return ref=>{
      if(ref.startsWith('builtin:'))return builtin(ref);
      const row=uploaded.get(ref.slice(6));
      return row?{src:`/media/${row.object_key}`,alt:row.alt_text,width:row.width??1600,height:row.height??1200,position:`${row.focal_x??50}% ${row.focal_y??50}%`}:missing;
    };
  }
  const cf = cloudflareEnv();
  if (!cf) return (ref) => (ref.startsWith("builtin:") ? builtin(ref) : missing);
  const uploaded = new Map((await query<MediaRow>(cf.DB, "SELECT * FROM media")).map((row) => [row.id, mediaItem(row)]));
  return (ref) => {
    if (ref.startsWith("builtin:")) return builtin(ref);
    const item = uploaded.get(ref.slice(6));
    return item ? { src: item.url, alt: item.alt, width: item.width, height: item.height, position: `${item.focalX}% ${item.focalY}%` } : missing;
  };
});

export type ResolvedVideo = { src: string; type: "video/mp4" | "video/webm"; width: number | null; height: number | null };
export type VideoResolver = (ref: string) => ResolvedVideo | null;

/** Resolves uploaded videos ("video:<uuid>") to playable R2 files served by the Worker. */
export const videoResolver = cache(async (): Promise<VideoResolver> => {
  if (process.env.URADYNAMO_STATIC_PUBLICATION === '1') {
    const items=new Map((snapshot.videos as Array<{id:string;object_key:string;content_type:string;width:number|null;height:number|null}>).map(row=>[`video:${row.id}`,{src:`/media/${row.object_key}`,type:row.content_type==='video/webm'?'video/webm' as const:'video/mp4' as const,width:row.width,height:row.height}]));
    return ref=>items.get(ref) ?? null;
  }
  const cf = cloudflareEnv();
  if (!cf) return () => null;
  const items = new Map((await listVideos(cf.DB)).map((row) => [`video:${row.id}`, {
    src: `/media/${row.object_key}`,
    // QuickTime uploads are H.264 MP4-compatible; browsers play them as MP4.
    type: row.content_type === "video/webm" ? "video/webm" : "video/mp4",
    width: row.width,
    height: row.height,
  } as ResolvedVideo]));
  return (ref) => items.get(ref) ?? null;
});
