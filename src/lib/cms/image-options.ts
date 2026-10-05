import "server-only";
import type postgres from "postgres";
import { images, type SiteImage } from "@/content/images";
import { listMedia } from "./media";

/** Images selectable in the editor: uploaded media first, then the built-in photos. */
export async function imageOptions(sql: postgres.Sql) {
  const media = await listMedia(sql);
  return [
    ...media.map((m) => ({
      ref: `media:${m.id}`,
      url: m.url,
      alt: m.alt,
      label: m.originalName || m.alt || "Kuva",
      focalX: m.focalX,
      focalY: m.focalY,
    })),
    ...Object.entries(images as Record<string, SiteImage>).map(([key, img]) => ({
      ref: `builtin:${key}`,
      url: img.src,
      alt: img.alt,
      label: `Oletuskuva: ${img.alt}`,
    })),
  ];
}
