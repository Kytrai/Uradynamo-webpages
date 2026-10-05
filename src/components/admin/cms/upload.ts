"use client";

export type UploadedMedia = {
  id: string;
  url: string;
  alt: string;
  originalName: string;
  width: number;
  height: number;
  sizeBytes: number;
  createdAt: string;
};

const MAX_DIMENSION = 2400;

/**
 * Downsizes and re-encodes the photo in the browser (keeps uploads well under
 * the server limit and drops camera metadata). The server validates again.
 */
async function prepare(file: File): Promise<Blob> {
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
    throw new Error("Vain JPEG-, PNG- ja WebP-kuvat ovat sallittuja.");
  }
  if (file.size > 40 * 1024 * 1024) throw new Error("Kuva on liian suuri (yli 40 Mt).");
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" }).catch(() => {
    throw new Error("Kuvaa ei voitu lukea.");
  });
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

export async function uploadImage(file: File, alt: string): Promise<UploadedMedia> {
  const blob = await prepare(file);
  const body = new FormData();
  body.append("file", blob, file.name.replace(/\.[^.]+$/, "") + ".jpg");
  body.append("alt", alt);
  const res = await fetch("/api/admin/media", { method: "POST", body });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message ?? "Kuvan tallennus epäonnistui.");
  return data.item as UploadedMedia;
}
