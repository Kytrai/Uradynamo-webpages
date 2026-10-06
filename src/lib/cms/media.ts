import "server-only";
import { randomUUID } from "node:crypto";
import type postgres from "postgres";
import type sharpType from "sharp";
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
  maxUploadBytes: 4 * 1024 * 1024, // the admin UI downsizes images before upload
  minDimension: 200,
  maxInputPixels: 50_000_000,
  maxStoredDimension: 2400,
};

export class MediaError extends Error {
  constructor(
    public readonly code: "too_large" | "unsupported_type" | "invalid_image" | "too_small" | "storage_failed" | "in_use" | "not_configured" | "not_found",
  ) {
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
  not_found: "Kuvaa ei löytynyt.",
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
  // The legacy Node image decoder is loaded only by its legacy upload path.
  // Public D1/R2 image resolution must not initialize a native module in Workers.
  const { default: sharp } = await import("sharp");
  if (input.byteLength > MEDIA_LIMITS.maxUploadBytes) throw new MediaError("too_large");
  const type = sniffImageType(input);
  if (!type) throw new MediaError("unsupported_type");

  let meta: Awaited<ReturnType<ReturnType<typeof sharpType>["metadata"]>>;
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
  focalX: number;
  focalY: number;
  createdAt: string;
};

/** Display name only (never used in storage paths): last path segment, safe characters. */
function cleanName(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? "";
  return base.replace(/[^\p{L}\p{N} ._()-]/gu, "").replace(/^\.+/, "").slice(0, 200);
}

type MediaRow = Omit<MediaItem, "url" | "createdAt"> & { storagePath: string; createdAt: Date };

const mediaColumns = (sql: postgres.Sql) => sql`
  id::text, storage_path as "storagePath", alt, original_name as "originalName",
  width, height, size_bytes as "sizeBytes", focal_x as "focalX", focal_y as "focalY", created_at as "createdAt"
`;

function toItem({ storagePath, createdAt, ...r }: MediaRow): MediaItem {
  return { ...r, url: mediaPublicUrl(storagePath), createdAt: createdAt.toISOString() };
}

export async function getMedia(sql: postgres.Sql, id: string): Promise<MediaItem | null> {
  const rows = await sql<MediaRow[]>`select ${mediaColumns(sql)} from public.media where id = ${id}::uuid`;
  return rows[0] ? toItem(rows[0]) : null;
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
    const [row] = await sql<MediaRow[]>`
      insert into public.media (id, storage_path, original_name, alt, mime_type, width, height, size_bytes, created_by)
      values (${id}, ${storagePath}, ${cleanName(file.name)}, ${alt.trim().slice(0, 300)}, ${processed.mime},
              ${processed.width}, ${processed.height}, ${processed.data.byteLength}, ${userId}::uuid)
      returning ${mediaColumns(sql)}
    `;
    return toItem(row);
  } catch (error) {
    await deleteObject(storagePath).catch(() => undefined);
    throw error;
  }
}

/**
 * Replaces the file of an existing image. The id stays the same, so every page
 * using the image shows the new file after publishing/refresh. The new file
 * gets a new storage name (no stale CDN cache); the old file is deleted.
 */
export async function replaceMediaFile(
  sql: postgres.Sql,
  id: string,
  file: { bytes: Uint8Array; name: string },
): Promise<MediaItem> {
  const existing = await sql<{ storagePath: string }[]>`select storage_path as "storagePath" from public.media where id = ${id}::uuid`;
  if (!existing[0]) throw new MediaError("not_found");
  const processed = await processImage(file.bytes);
  const storagePath = `${randomUUID()}.${processed.ext}`;
  await putObject(storagePath, processed.data, processed.mime);
  try {
    const [row] = await sql<MediaRow[]>`
      update public.media
         set storage_path = ${storagePath}, original_name = ${cleanName(file.name)}, mime_type = ${processed.mime},
             width = ${processed.width}, height = ${processed.height}, size_bytes = ${processed.data.byteLength},
             focal_x = 50, focal_y = 50
       where id = ${id}::uuid
      returning ${mediaColumns(sql)}
    `;
    await deleteObject(existing[0].storagePath).catch(() => undefined);
    return toItem(row);
  } catch (error) {
    await deleteObject(storagePath).catch(() => undefined);
    throw error;
  }
}

export async function listMedia(sql: postgres.Sql): Promise<MediaItem[]> {
  const rows = await sql<MediaRow[]>`select ${mediaColumns(sql)} from public.media order by created_at desc`;
  return rows.map(toItem);
}

export async function updateMediaDetails(
  sql: postgres.Sql,
  id: string,
  details: { alt?: string; focalX?: number; focalY?: number },
): Promise<void> {
  const clamp = (v: number) => Math.min(100, Math.max(0, Math.round(v)));
  await sql`
    update public.media
       set alt = coalesce(${details.alt === undefined ? null : details.alt.trim().slice(0, 300)}, alt),
           focal_x = coalesce(${details.focalX === undefined ? null : clamp(details.focalX)}::smallint, focal_x),
           focal_y = coalesce(${details.focalY === undefined ? null : clamp(details.focalY)}::smallint, focal_y)
     where id = ${id}::uuid
  `;
}

export async function updateMediaAlt(sql: postgres.Sql, id: string, alt: string): Promise<void> {
  await updateMediaDetails(sql, id, { alt });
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
    const rows = await sql<{ id: string; storagePath: string; alt: string; width: number; height: number; focalX: number; focalY: number }[]>`
      select id::text, storage_path as "storagePath", alt, width, height, focal_x as "focalX", focal_y as "focalY"
        from public.media where id = any(${mediaIds}::uuid[])
    `;
    for (const r of rows) {
      out.set(`media:${r.id}`, {
        src: mediaPublicUrl(r.storagePath),
        alt: r.alt,
        width: r.width,
        height: r.height,
        position: `${r.focalX}% ${r.focalY}%`,
      });
    }
  }
  return out;
}
