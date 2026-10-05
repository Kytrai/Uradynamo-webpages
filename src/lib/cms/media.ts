import "server-only";
import { randomUUID } from "node:crypto";
import type postgres from "postgres";
import sharp from "sharp";
import { images, type SiteImage } from "@/content/images";
import { env } from "@/lib/env";
import { collectImageRefs } from "./fields";
import { getPageDefinition } from "./pages";
import { allStoredContent } from "./store";

/**
 * Image uploads (Supabase Storage bucket "media", public read, server write).
 *   * File type is detected from the file's bytes, not its name or the
 *     browser-reported type. Only JPEG, PNG and WebP are accepted.
 *   * Images are decoded and re-encoded with sharp: this proves the file is a
 *     real image, normalises orientation, limits size and strips all metadata
 *     (including GPS location).
 *   * Stored names are server-generated UUIDs: no user input reaches a path.
 */

export const MEDIA_LIMITS = {
  maxUploadBytes: 4 * 1024 * 1024, // below Vercel's 4.5 MB request limit; the admin UI downsizes first
  minDimension: 200,
  maxInputPixels: 50_000_000,
  maxStoredDimension: 2400,
};

export class MediaError extends Error {
  constructor(public readonly code: "too_large" | "unsupported_type" | "invalid_image" | "too_small" | "storage_failed" | "in_use" | "not_configured") {
    super(code);
  }
}

export const mediaErrorMessages: Record<MediaError["code"], string> = {
  too_large: "Kuva on liian suuri. Enimmäiskoko on 4 Mt.",
  unsupported_type: "Vain JPEG-, PNG- ja WebP-kuvat ovat sallittuja.",
  invalid_image: "Tiedosto ei ole kelvollinen kuva.",
  too_small: "Kuva on liian pieni (vähintään 200 × 200 pikseliä).",
  storage_failed: "Kuvan tallennus epäonnistui. Yritä uudelleen.",
  in_use: "Kuvaa käytetään sivustolla. Vaihda kuva ensin sivuilta.",
  not_configured: "Kuvapalvelu ei ole käytettävissä.",
};

/** Detects the real file type from magic bytes. */
export function sniffImageType(buf: Uint8Array): "image/jpeg" | "image/png" | "image/webp" | null {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "image/jpeg";
  if (
    buf.length >= 8 &&
    [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((b, i) => buf[i] === b)
  ) {
    return "image/png";
  }
  if (
    buf.length >= 12 &&
    String.fromCharCode(...buf.subarray(0, 4)) === "RIFF" &&
    String.fromCharCode(...buf.subarray(8, 12)) === "WEBP"
  ) {
    return "image/webp";
  }
  return null;
}

export type ProcessedImage = { data: Buffer; width: number; height: number; mime: "image/webp"; ext: "webp" };

export async function processImage(input: Uint8Array): Promise<ProcessedImage> {
  if (input.byteLength > MEDIA_LIMITS.maxUploadBytes) throw new MediaError("too_large");
  const type = sniffImageType(input);
  if (!type) throw new MediaError("unsupported_type");

  let meta: Awaited<ReturnType<ReturnType<typeof sharp>["metadata"]>>;
  try {
    meta = await sharp(input, { limitInputPixels: MEDIA_LIMITS.maxInputPixels, failOn: "error" }).metadata();
  } catch {
    throw new MediaError("invalid_image");
  }
  const expectedFormat = { "image/jpeg": "jpeg", "image/png": "png", "image/webp": "webp" }[type];
  if (meta.format !== expectedFormat || !meta.width || !meta.height) throw new MediaError("invalid_image");
  if (Math.min(meta.width, meta.height) < MEDIA_LIMITS.minDimension) throw new MediaError("too_small");

  try {
    const { data, info } = await sharp(input, { limitInputPixels: MEDIA_LIMITS.maxInputPixels, failOn: "error" })
      .rotate()
      .resize({
        width: MEDIA_LIMITS.maxStoredDimension,
        height: MEDIA_LIMITS.maxStoredDimension,
        fit: "inside",
        withoutEnlargement: true,
      })
      .webp({ quality: 84 })
      .toBuffer({ resolveWithObject: true });
    return { data, width: info.width, height: info.height, mime: "image/webp", ext: "webp" };
  } catch {
    throw new MediaError("invalid_image");
  }
}

function storageConfig() {
  if (!env.supabaseUrl || !env.supabaseServiceRoleKey) throw new MediaError("not_configured");
  return { url: env.supabaseUrl, key: env.supabaseServiceRoleKey };
}

export function mediaPublicUrl(storagePath: string): string {
  return `${env.supabaseUrl}/storage/v1/object/public/media/${storagePath}`;
}

async function putObject(path: string, data: Buffer, mime: string) {
  const c = storageConfig();
  const res = await fetch(`${c.url}/storage/v1/object/media/${path}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${c.key}`,
      apikey: c.key,
      "Content-Type": mime,
      "Cache-Control": "max-age=31536000",
      "x-upsert": "false",
    },
    body: new Uint8Array(data),
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) throw new MediaError("storage_failed");
}

async function deleteObject(path: string) {
  const c = storageConfig();
  await fetch(`${c.url}/storage/v1/object/media/${path}`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${c.key}`, apikey: c.key },
    signal: AbortSignal.timeout(30_000),
  });
}

export type MediaItem = {
  id: string;
  url: string;
  alt: string;
  originalName: string;
  width: number;
  height: number;
  sizeBytes: number;
  createdAt: string;
};

/** Display name only (never used in storage paths): last path segment, safe characters. */
function cleanName(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? "";
  return base.replace(/[^\p{L}\p{N} ._()-]/gu, "").replace(/^\.+/, "").slice(0, 200);
}

export async function uploadMedia(
  sql: postgres.Sql,
  file: { bytes: Uint8Array; name: string },
  alt: string,
  userId: string,
): Promise<MediaItem> {
  const processed = await processImage(file.bytes);
  const id = randomUUID();
  const storagePath = `${id}.${processed.ext}`;
  await putObject(storagePath, processed.data, processed.mime);
  try {
    const [row] = await sql<{ createdAt: Date }[]>`
      insert into public.media (id, storage_path, original_name, alt, mime_type, width, height, size_bytes, created_by)
      values (${id}, ${storagePath}, ${cleanName(file.name)}, ${alt.trim().slice(0, 300)}, ${processed.mime},
              ${processed.width}, ${processed.height}, ${processed.data.byteLength}, ${userId}::uuid)
      returning created_at as "createdAt"
    `;
    return {
      id,
      url: mediaPublicUrl(storagePath),
      alt: alt.trim(),
      originalName: cleanName(file.name),
      width: processed.width,
      height: processed.height,
      sizeBytes: processed.data.byteLength,
      createdAt: row.createdAt.toISOString(),
    };
  } catch (error) {
    await deleteObject(storagePath).catch(() => undefined);
    throw error;
  }
}

export async function listMedia(sql: postgres.Sql): Promise<MediaItem[]> {
  const rows = await sql<(Omit<MediaItem, "url" | "createdAt"> & { storagePath: string; createdAt: Date })[]>`
    select id::text, storage_path as "storagePath", alt, original_name as "originalName",
           width, height, size_bytes as "sizeBytes", created_at as "createdAt"
      from public.media order by created_at desc
  `;
  return rows.map(({ storagePath, createdAt, ...r }) => ({
    ...r,
    url: mediaPublicUrl(storagePath),
    createdAt: createdAt.toISOString(),
  }));
}

export async function updateMediaAlt(sql: postgres.Sql, id: string, alt: string): Promise<void> {
  await sql`update public.media set alt = ${alt.trim().slice(0, 300)} where id = ${id}::uuid`;
}

/** Page labels where an image is used, in the draft or the published version. */
export async function mediaUsage(sql: postgres.Sql): Promise<Map<string, string[]>> {
  const usage = new Map<string, string[]>();
  for (const row of await allStoredContent(sql)) {
    const label = getPageDefinition(row.key)?.label ?? row.key;
    const refs = new Set([...collectImageRefs(row.draft), ...collectImageRefs(row.published)]);
    for (const ref of refs) {
      if (!ref.startsWith("media:")) continue;
      const id = ref.slice(6);
      usage.set(id, [...(usage.get(id) ?? []), label]);
    }
  }
  return usage;
}

export async function deleteMedia(sql: postgres.Sql, id: string): Promise<void> {
  if ((await mediaUsage(sql)).has(id)) throw new MediaError("in_use");
  const rows = await sql<{ storagePath: string }[]>`
    delete from public.media where id = ${id}::uuid returning storage_path as "storagePath"
  `;
  if (rows[0]) await deleteObject(rows[0].storagePath).catch(() => undefined);
}

/** Resolves image references in content to displayable images. */
export async function resolveImages(sql: postgres.Sql | null, refs: Iterable<string>): Promise<Map<string, SiteImage>> {
  const out = new Map<string, SiteImage>();
  const mediaIds: string[] = [];
  for (const ref of refs) {
    if (ref.startsWith("builtin:")) {
      const img = (images as Record<string, SiteImage>)[ref.slice(8)];
      if (img) out.set(ref, img);
    } else if (ref.startsWith("media:")) {
      mediaIds.push(ref.slice(6));
    }
  }
  if (mediaIds.length && sql) {
    const rows = await sql<{ id: string; storagePath: string; alt: string; width: number; height: number }[]>`
      select id::text, storage_path as "storagePath", alt, width, height
        from public.media where id = any(${mediaIds}::uuid[])
    `;
    for (const r of rows) {
      out.set(`media:${r.id}`, { src: mediaPublicUrl(r.storagePath), alt: r.alt, width: r.width, height: r.height });
    }
  }
  return out;
}
