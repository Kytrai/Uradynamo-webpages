"use client";

/**
 * next/image loader (images.loaderFile). Unsplash resizes on request, so stock
 * photos get a real srcset and phones download a phone-sized file instead of
 * the 2400px original. Same-origin images (/images/*, R2 /media/*) cannot be
 * resized: Photo marks them `unoptimized`, so they never reach this loader;
 * returning src unchanged is only a fallback.
 */
export const isResizable = (src: string) => src.startsWith("https://images.unsplash.com/");

export default function imageLoader({ src, width, quality }: { src: string; width: number; quality?: number }) {
  if (!isResizable(src)) return src;
  const url = new URL(src);
  url.searchParams.set("w", String(width));
  url.searchParams.set("q", String(quality ?? 75));
  url.searchParams.set("auto", "format");
  return url.toString();
}
