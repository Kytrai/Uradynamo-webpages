"use client";

/**
 * next/image loader (next.config.ts → images.loaderFile). The site runs on a
 * Cloudflare Worker without the Next.js image optimiser, so:
 *   * Unsplash stock photos are resized by Unsplash itself to exactly the
 *     width each device needs (srcset), in WebP/AVIF via auto=format.
 *   * Same-origin photos (/images/*, uploaded /media/*) are served as they
 *     are: uploads are already scaled down in the browser before upload
 *     (max 2400 px, see components/admin/cms/upload.ts).
 * Swapping a stock photo for the client's own one therefore needs no change here.
 */
export default function imageLoader({ src, width, quality }: { src: string; width: number; quality?: number }): string {
  if (src.startsWith("https://images.unsplash.com/")) {
    const url = new URL(src);
    url.searchParams.set("w", String(width));
    url.searchParams.set("q", String(quality ?? 75));
    url.searchParams.set("auto", "format");
    return url.toString();
  }
  return src;
}
