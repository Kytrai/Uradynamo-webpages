import "server-only";
import { randomUUID } from "node:crypto";
import type postgres from "postgres";
import { env } from "@/lib/env";
import { getPageDefinition } from "./pages";
import { allStoredContent } from "./store";
import { collectVideoRefs } from "./video-ref";

/**
 * Video uploads (Supabase Storage bucket "media", public read).
 *   1. startVideoUpload: the server checks name/size/type, creates a 'pending'
 *      row and returns a one-time signed upload URL. The browser uploads the
 *      file straight to storage (no size limit of the hosting platform).
 *   2. completeVideoUpload: the server reads the stored object's real size and
 *      first bytes (magic numbers); a wrong type or size deletes the object.
 * Stored names are server-generated UUIDs: no user input reaches a path.
 */

export const VIDEO_LIMITS = { maxBytes: 50 * 1024 * 1024 };

const TYPES = {
  "video/mp4": "mp4",
  "video/webm": "webm",
  "video/quicktime": "mov",
} as const;
export type VideoMime = keyof typeof TYPES;
export const isVideoMime = (t: string): t is VideoMime => t in TYPES;

export class VideoError extends Error {
  constructor(
    public readonly code: "too_large" | "unsupported_type" | "invalid_video" | "storage_failed" | "in_use" | "not_configured" | "not_found" | "upload_missing",
  ) {
    super(code);
  }
}

export const videoErrorMessages: Record<VideoError["code"], string> = {
  too_large: "Video on liian suuri. Enimmäiskoko on 50 Mt. Pidemmät videot kannattaa ladata YouTubeen tai Vimeoon ja lisätä linkkinä.",
  unsupported_type: "Vain MP4-, WebM- ja MOV-videot ovat sallittuja.",
  invalid_video: "Tiedosto ei ole kelvollinen video.",
  storage_failed: "Videon tallennus epäonnistui. Yritä uudelleen.",
  in_use: "Videota käytetään sivustolla. Poista se ensin sivuilta.",
  not_configured: "Videopalvelu ei ole käytettävissä.",
  not_found: "Videota ei löytynyt.",
  upload_missing: "Videon lataus ei onnistunut. Yritä uudelleen.",
};

/** Detects the real container type from the first bytes of the file. */
export function sniffVideoType(buf: Uint8Array): VideoMime | null {
  const ascii = (from: number, to: number) => String.fromCharCode(...buf.subarray(from, to));
  if (buf.length >= 12 && ascii(4, 8) === "ftyp") {
    return ascii(8, 12) === "qt  " ? "video/quicktime" : "video/mp4";
  }
  if (buf.length >= 4 && buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3) {
    // EBML (Matroska family): only the WebM doctype is accepted.
    return ascii(0, Math.min(buf.length, 64)).includes("webm") ? "video/webm" : null;
  }
  return null;
}

/** MP4 and MOV share a container family; browsers play both from either label. */
const compatible = (claimed: VideoMime, actual: VideoMime) =>
  claimed === actual || (claimed !== "video/webm" && actual !== "video/webm");

function storageConfig() {
  if (!env.supabaseUrl || !env.supabaseServiceRoleKey) throw new VideoError("not_configured");
  return { url: env.supabaseUrl, key: env.supabaseServiceRoleKey };
}

export function videoPublicUrl(storagePath: string): string {
  return `${env.supabaseUrl}/storage/v1/object/public/media/${storagePath}`;
}

async function deleteObject(path: string) {
  const c = storageConfig();
  await fetch(`${c.url}/storage/v1/object/media/${path}`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${c.key}`, apikey: c.key },
    signal: AbortSignal.timeout(30_000),
  });
}

export type VideoItem = {
  id: string;
  url: string;
  mimeType: VideoMime;
  originalName: string;
  sizeBytes: number;
  width: number | null;
  height: number | null;
  durationSeconds: number | null;
  createdAt: string;
};

type VideoRow = Omit<VideoItem, "url" | "createdAt" | "durationSeconds"> & {
  storagePath: string;
  createdAt: Date;
  durationSeconds: string | null;
};

const columns = (sql: postgres.Sql) => sql`
  id::text, storage_path as "storagePath", mime_type as "mimeType", original_name as "originalName",
  size_bytes as "sizeBytes", width, height, duration_seconds as "durationSeconds", created_at as "createdAt"
`;

function toItem({ storagePath, createdAt, durationSeconds, ...r }: VideoRow): VideoItem {
  return {
    ...r,
    url: videoPublicUrl(storagePath),
    durationSeconds: durationSeconds === null ? null : Number(durationSeconds),
    createdAt: createdAt.toISOString(),
  };
}

const cleanName = (name: string) =>
  (name.split(/[\\/]/).pop() ?? "").replace(/[^\p{L}\p{N} ._()-]/gu, "").replace(/^\.+/, "").slice(0, 200);

export async function startVideoUpload(
  sql: postgres.Sql,
  file: { name: string; size: number; type: string },
  userId: string,
): Promise<{ id: string; uploadUrl: string; contentType: VideoMime }> {
  if (!isVideoMime(file.type)) throw new VideoError("unsupported_type");
  if (!(file.size > 0) || file.size > VIDEO_LIMITS.maxBytes) throw new VideoError("too_large");
  const c = storageConfig();
  const id = randomUUID();
  const storagePath = `${id}.${TYPES[file.type]}`;
  const res = await fetch(`${c.url}/storage/v1/object/upload/sign/media/${storagePath}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${c.key}`, apikey: c.key, "Content-Type": "application/json" },
    body: "{}",
    signal: AbortSignal.timeout(15_000),
  });
  const data = (await res.json().catch(() => null)) as { url?: string } | null;
  if (!res.ok || !data?.url?.startsWith("/object/upload/sign/")) throw new VideoError("storage_failed");
  await sql`
    insert into public.videos (id, storage_path, original_name, mime_type, created_by)
    values (${id}, ${storagePath}, ${cleanName(file.name)}, ${file.type}, ${userId}::uuid)
  `;
  return { id, uploadUrl: `${c.url}/storage/v1${data.url}`, contentType: file.type };
}

/** Reads the first bytes and the total size of a stored object. */
async function probeObject(path: string): Promise<{ head: Uint8Array; size: number } | null> {
  const c = storageConfig();
  const res = await fetch(`${c.url}/storage/v1/object/media/${path}`, {
    headers: { Authorization: `Bearer ${c.key}`, apikey: c.key, Range: "bytes=0-63" },
    signal: AbortSignal.timeout(15_000),
  });
  if (res.status === 404 || res.status === 400) return null;
  if (!res.ok) throw new VideoError("storage_failed");
  const head = new Uint8Array(await res.arrayBuffer()).subarray(0, 64);
  const range = res.headers.get("content-range");
  const size = range ? Number(range.split("/")[1]) : Number(res.headers.get("content-length") ?? head.length);
  return { head, size };
}

export async function completeVideoUpload(
  sql: postgres.Sql,
  id: string,
  meta: { width?: number; height?: number; durationSeconds?: number },
): Promise<VideoItem> {
  const rows = await sql<{ storagePath: string; mimeType: VideoMime; status: string }[]>`
    select storage_path as "storagePath", mime_type as "mimeType", status from public.videos where id = ${id}::uuid
  `;
  const row = rows[0];
  if (!row) throw new VideoError("not_found");
  if (row.status === "ready") return (await getVideo(sql, id))!;

  const probe = await probeObject(row.storagePath);
  if (!probe) throw new VideoError("upload_missing");
  const actual = sniffVideoType(probe.head);
  const problem: VideoError["code"] | null = !actual
    ? "invalid_video"
    : !compatible(row.mimeType, actual)
      ? "unsupported_type"
      : !(probe.size > 0) || probe.size > VIDEO_LIMITS.maxBytes
        ? "too_large"
        : null;
  if (problem) {
    await deleteObject(row.storagePath).catch(() => undefined);
    await sql`delete from public.videos where id = ${id}::uuid and status = 'pending'`;
    throw new VideoError(problem);
  }
  const dim = (v?: number) => (v && Number.isFinite(v) && v >= 1 && v <= 10000 ? Math.round(v) : null);
  const dur = meta.durationSeconds && Number.isFinite(meta.durationSeconds) && meta.durationSeconds >= 0 && meta.durationSeconds < 1e6
    ? Math.round(meta.durationSeconds * 100) / 100
    : null;
  const [updated] = await sql<VideoRow[]>`
    update public.videos
       set status = 'ready', size_bytes = ${probe.size}, width = ${dim(meta.width)}, height = ${dim(meta.height)},
           duration_seconds = ${dur}
     where id = ${id}::uuid
    returning ${columns(sql)}
  `;
  return toItem(updated);
}

export async function getVideo(sql: postgres.Sql, id: string): Promise<VideoItem | null> {
  const rows = await sql<VideoRow[]>`select ${columns(sql)} from public.videos where id = ${id}::uuid and status = 'ready'`;
  return rows[0] ? toItem(rows[0]) : null;
}

export async function listVideos(sql: postgres.Sql): Promise<VideoItem[]> {
  const rows = await sql<VideoRow[]>`select ${columns(sql)} from public.videos where status = 'ready' order by created_at desc`;
  return rows.map(toItem);
}

/** Page labels where each uploaded video is used (draft or published). */
export async function videoUsage(sql: postgres.Sql): Promise<Map<string, string[]>> {
  const usage = new Map<string, string[]>();
  for (const row of await allStoredContent(sql)) {
    const label = getPageDefinition(row.key)?.label ?? row.key;
    const refs = new Set([...collectVideoRefs(row.draft), ...collectVideoRefs(row.published)]);
    for (const ref of refs) {
      if (!ref.startsWith("video:")) continue;
      const id = ref.slice(6);
      usage.set(id, [...(usage.get(id) ?? []), label]);
    }
  }
  return usage;
}

export async function deleteVideo(sql: postgres.Sql, id: string): Promise<void> {
  if ((await videoUsage(sql)).has(id)) throw new VideoError("in_use");
  const rows = await sql<{ storagePath: string }[]>`
    delete from public.videos where id = ${id}::uuid returning storage_path as "storagePath"
  `;
  if (!rows[0]) throw new VideoError("not_found");
  await deleteObject(rows[0].storagePath).catch(() => undefined);
}

/** Removes uploads that were started but never completed (older than a day). */
export async function cleanupPendingVideos(sql: postgres.Sql): Promise<number> {
  const rows = await sql<{ storagePath: string }[]>`
    delete from public.videos where status = 'pending' and created_at < now() - interval '1 day'
    returning storage_path as "storagePath"
  `;
  for (const r of rows) await deleteObject(r.storagePath).catch(() => undefined);
  return rows.length;
}

export type ResolvedVideo = { src: string; type: VideoMime; width: number | null; height: number | null };

/** Uploaded video references ("video:<uuid>") to playable files. */
export async function resolveVideos(sql: postgres.Sql | null, refs: Iterable<string>): Promise<Map<string, ResolvedVideo>> {
  const ids = [...refs].filter((r) => r.startsWith("video:")).map((r) => r.slice(6));
  const out = new Map<string, ResolvedVideo>();
  if (!ids.length || !sql) return out;
  const rows = await sql<{ id: string; storagePath: string; mimeType: VideoMime; width: number | null; height: number | null }[]>`
    select id::text, storage_path as "storagePath", mime_type as "mimeType", width, height
      from public.videos where id = any(${ids}::uuid[]) and status = 'ready'
  `;
  for (const r of rows) {
    // MOV files are served as MP4: browsers that can decode the codec play both.
    out.set(`video:${r.id}`, { src: videoPublicUrl(r.storagePath), type: r.mimeType === "video/quicktime" ? "video/mp4" : r.mimeType, width: r.width, height: r.height });
  }
  return out;
}
