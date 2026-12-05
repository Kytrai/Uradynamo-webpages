#!/usr/bin/env node
/**
 * Builds the responsive variants of the site's own photos.
 *
 *   node scripts/build-photos.mjs
 *
 * Reads the originals in assets/photos/ and writes, for each photo,
 * public/images/<name>-<width>.{avif,webp,jpg}. Widths come from the target
 * list below, but never exceed the original's width: a photo is never scaled
 * up, so a small original yields fewer, smaller variants (and its native width
 * as the largest one). Keep `widths` in src/content/images.ts in step with the
 * output this script prints.
 */
import { mkdir } from "node:fs/promises";
import sharp from "sharp";

const TARGET_WIDTHS = [640, 1080, 1600, 2400];
const QUALITY = { jpg: 82, webp: 80, avif: 60 };

/**
 * `trimRight`: pixels to cut from the right edge. The originals received on
 * 2026-12-05 were screenshots with a flat grey strip along the right edge.
 */
const PHOTOS = [
  { name: "studio-sivuvenytys", trimRight: 12 },
  { name: "studio-tasapaino", trimRight: 12 },
  { name: "studio-venytys", trimRight: 12 },
  { name: "johanna-muotokuva", trimRight: 0 },
  { name: "johanna-koysi", trimRight: 12 },
];

await mkdir("public/images", { recursive: true });

for (const { name, trimRight } of PHOTOS) {
  const source = `assets/photos/${name}.jpg`;
  const meta = await sharp(source).metadata();
  const width = meta.width - trimRight;
  const height = meta.height;
  const widths = [...TARGET_WIDTHS.filter((w) => w < width), width];

  for (const w of widths) {
    const base = sharp(source)
      .rotate()
      .extract({ left: 0, top: 0, width, height })
      .resize({ width: w, withoutEnlargement: true });
    const out = `public/images/${name}-${w}`;
    await base.clone().jpeg({ quality: QUALITY.jpg, mozjpeg: true, progressive: true }).toFile(`${out}.jpg`);
    await base.clone().webp({ quality: QUALITY.webp }).toFile(`${out}.webp`);
    await base.clone().avif({ quality: QUALITY.avif }).toFile(`${out}.avif`);
  }
  console.log(`${name}: ${width}×${height}, widths [${widths.join(", ")}]`);
}
