"use client";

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
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(details),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message ?? "Tallennus epäonnistui.");
  return data.item as UploadedMedia;
}
