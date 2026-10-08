"use client";
import { csrfToken } from "@/lib/cloudflare/client";

export type UploadedMedia = {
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

const ACCEPTED = ["image/jpeg", "image/png", "image/webp"];
export const ACCEPT_ATTR = ACCEPTED.join(",");
const MAX_DIMENSION = 2400;

/** Splits picked/dropped files into usable images and rejected names. */
export function splitImageFiles(files: Iterable<File>): { images: File[]; rejected: string[] } {
  const images: File[] = [];
  const rejected: string[] = [];
  for (const f of files) {
    if (ACCEPTED.includes(f.type)) images.push(f);
    else rejected.push(f.name);
  }
  return { images, rejected };
}

/**
 * Downsizes and re-encodes the photo in the browser (keeps uploads well under
 * the server limit and drops camera metadata). The server validates again.
 */
async function prepare(file: File): Promise<Blob> {
  if (!ACCEPTED.includes(file.type)) throw new Error("Vain JPEG-, PNG- ja WebP-kuvat ovat sallittuja.");
  if (file.size > 40 * 1024 * 1024) throw new Error("Kuva on liian suuri (yli 40 Mt).");
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" }).catch(() => {
    throw new Error("Kuvaa ei voitu lukea.");
  });
  if (Math.min(bitmap.width, bitmap.height) < 200) {
    bitmap.close();
    throw new Error("Kuva on liian pieni (vähintään 200 × 200 pikseliä).");
  }
  const scale = Math.min(1, MAX_DIMENSION / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.9));
  if (!blob) throw new Error("Kuvan käsittely epäonnistui.");
  return blob;
}

function send(url: string, body: FormData, onProgress?: (p: number) => void): Promise<UploadedMedia> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", url);
    xhr.setRequestHeader("X-CSRF-Token",csrfToken());
    xhr.responseType = "json";
    xhr.timeout = 120_000;
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress?.(Math.round((e.loaded / e.total) * 100));
    };
    xhr.onload = () => {
      const data = xhr.response ?? {};
      if (xhr.status >= 200 && xhr.status < 300 && data.item) resolve(data.item as UploadedMedia);
      else if (xhr.status === 401) reject(new Error("Istunto on vanhentunut. Kirjaudu uudelleen."));
      else reject(new Error(data.message ?? "Kuvan tallennus epäonnistui."));
    };
    xhr.onerror = () => reject(new Error("Yhteysvirhe. Tarkista verkkoyhteys ja yritä uudelleen."));
    xhr.ontimeout = () => reject(new Error("Lataus kesti liian kauan. Yritä uudelleen."));
    xhr.send(body);
  });
}

const jpgName = (name: string) => name.replace(/\.[^.]+$/, "") + ".jpg";

export async function uploadImage(file: File, alt = "", onProgress?: (p: number) => void): Promise<UploadedMedia> {
  const blob = await prepare(file);
  const body = new FormData();
  body.append("file", blob, jpgName(file.name));
  body.append("alt", alt);
  return send("/api/admin/media", body, onProgress);
}

export async function replaceImage(id: string, file: File, onProgress?: (p: number) => void): Promise<UploadedMedia> {
  const blob = await prepare(file);
  const body = new FormData();
  body.append("file", blob, jpgName(file.name));
  return send(`/api/admin/media/${id}/replace`, body, onProgress);
}

export async function saveMediaDetails(
  id: string,
  details: { alt?: string; focalX?: number; focalY?: number },
): Promise<UploadedMedia> {
  const res = await fetch(`/api/admin/media/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", "X-CSRF-Token": csrfToken() },
    body: JSON.stringify(details),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message ?? "Tallennus epäonnistui.");
  return data.item as UploadedMedia;
}

// ---------------------------------------------------------------------------
// Videos: uploaded straight from the browser to storage with a one-time URL
// issued by the server, then verified by the server.
// ---------------------------------------------------------------------------

export type UploadedVideo = {
  id: string;
  url: string;
  mimeType: string;
  originalName: string;
  sizeBytes: number;
  width: number | null;
  height: number | null;
  durationSeconds: number | null;
  createdAt: string;
};

export const MAX_VIDEO_BYTES = 50 * 1024 * 1024;
export const VIDEO_ACCEPT_ATTR = "video/mp4,video/webm,video/quicktime,.mp4,.m4v,.webm,.mov";

/** Video type from the browser-reported type, or the file extension (some systems report none). */
export function videoType(file: File): "video/mp4" | "video/webm" | "video/quicktime" | null {
  if (file.type === "video/mp4" || file.type === "video/webm" || file.type === "video/quicktime") return file.type;
  const ext = file.name.toLowerCase().split(".").pop();
  if (ext === "mp4" || ext === "m4v") return "video/mp4";
  if (ext === "webm") return "video/webm";
  if (ext === "mov") return "video/quicktime";
  return null;
}

export function splitVideoFiles(files: Iterable<File>): { accepted: File[]; rejected: string[] } {
  const accepted: File[] = [];
  const rejected: string[] = [];
  for (const f of files) {
    if (videoType(f)) accepted.push(f);
    else rejected.push(f.name);
  }
  return { accepted, rejected };
}

/** Reads size and duration in the browser (best effort; the file may use a codec this browser cannot play). */
function readVideoMeta(file: File): Promise<{ width?: number; height?: number; durationSeconds?: number }> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const v = document.createElement("video");
    const done = (meta: { width?: number; height?: number; durationSeconds?: number }) => {
      clearTimeout(timer);
      URL.revokeObjectURL(url);
      resolve(meta);
    };
    const timer = setTimeout(() => done({}), 5000);
    v.preload = "metadata";
    v.muted = true;
    v.onloadedmetadata = () =>
      done({
        width: v.videoWidth || undefined,
        height: v.videoHeight || undefined,
        durationSeconds: Number.isFinite(v.duration) ? v.duration : undefined,
      });
    v.onerror = () => done({});
    v.src = url;
  });
}

function putFile(url: string, file: File, type: string, onProgress?: (p: number) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    xhr.setRequestHeader("X-CSRF-Token",csrfToken());
    xhr.setRequestHeader("Content-Type", type);
    xhr.setRequestHeader("x-upsert", "false");
    xhr.timeout = 30 * 60_000;
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress?.(Math.min(99, Math.round((e.loaded / e.total) * 100)));
    };
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error("Videon lataus epäonnistui. Yritä uudelleen.")));
    xhr.onerror = () => reject(new Error("Yhteysvirhe. Tarkista verkkoyhteys ja yritä uudelleen."));
    xhr.ontimeout = () => reject(new Error("Lataus kesti liian kauan. Yritä uudelleen."));
    xhr.send(file);
  });
}

async function postJson<T>(url: string, body: unknown, fallback: string): Promise<T> {
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json", "X-CSRF-Token": csrfToken() }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401) throw new Error("Istunto on vanhentunut. Kirjaudu uudelleen.");
  if (!res.ok) throw new Error(data.message ?? fallback);
  return data as T;
}

export async function uploadVideo(file: File, onProgress?: (p: number) => void): Promise<UploadedVideo> {
  const type = videoType(file);
  if (!type) throw new Error("Vain MP4-, WebM- ja MOV-videot ovat sallittuja.");
  if (file.size > MAX_VIDEO_BYTES) {
    throw new Error("Video on liian suuri (yli 50 Mt). Lataa pidempi video YouTubeen tai Vimeoon ja lisää se linkkinä.");
  }
  const [meta, start] = await Promise.all([
    readVideoMeta(file),
    postJson<{ id: string; uploadUrl: string; contentType: string }>(
      "/api/admin/videos",
      { name: file.name, size: file.size, type },
      "Videon lataus epäonnistui.",
    ),
  ]);
  await putFile(start.uploadUrl, file, start.contentType, onProgress);
  const { item } = await postJson<{ item: UploadedVideo }>(`/api/admin/videos/${start.id}/complete`, meta, "Videon tarkistus epäonnistui.");
  onProgress?.(100);
  return item;
}

export async function deleteVideo(id: string): Promise<void> {
  const res = await fetch(`/api/admin/videos/${id}`, { method: "DELETE",headers:{"X-CSRF-Token":csrfToken()} });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message ?? "Poisto epäonnistui.");
}
