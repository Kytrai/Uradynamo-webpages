"use client";

import Image from "next/image";
import { useState } from "react";
import { BrandMark } from "@/components/brand/BrandMark";
import type { SiteImage } from "@/content/images";
import { isResizable } from "@/lib/image-loader";

type PhotoProps = {
  image: SiteImage;
  /** Responsive `sizes` hint, e.g. "(min-width: 1024px) 50vw, 100vw". */
  sizes: string;
  priority?: boolean;
  className?: string;
  imgClassName?: string;
};

const srcSet = ({ base, widths }: NonNullable<SiteImage["responsive"]>, ext: string) =>
  widths.map((w) => `${base}-${w}.${ext} ${w}w`).join(", ");

/**
 * Photo that fills its (relatively positioned) frame with object-fit: cover,
 * so it is cropped, never stretched. If the image cannot be loaded, a branded
 * placeholder (cream–rose with the logo mark) is shown instead of a
 * broken-image icon.
 *
 * Own photos with responsive variants render as <picture> (AVIF, WebP, JPEG
 * fallback) with a width-based srcset; the browser picks the smallest file
 * that covers `sizes`. Other images go through next/image.
 */
export function Photo({ image, sizes, priority, className = "", imgClassName = "" }: PhotoProps) {
  const [failed, setFailed] = useState(false);
  const show = !failed && image.src;
  return (
    <div className={`relative overflow-hidden bg-gradient-to-br from-paper-deep via-rose-soft to-paper-deep ${className}`}>
      <div aria-hidden="true" className="absolute inset-0 flex items-center justify-center">
        <BrandMark className="h-1/3 max-h-40 w-auto opacity-25" knockout="transparent" />
      </div>
      {show && image.responsive && (
        <picture>
          <source type="image/avif" srcSet={srcSet(image.responsive, "avif")} sizes={sizes} />
          <source type="image/webp" srcSet={srcSet(image.responsive, "webp")} sizes={sizes} />
          <img
            src={image.src}
            srcSet={srcSet(image.responsive, "jpg")}
            sizes={sizes}
            alt={image.alt}
            width={image.width}
            height={image.height}
            // LCP image: fetch first and eagerly; everything else lazily.
            fetchPriority={priority ? "high" : undefined}
            loading={priority ? "eager" : "lazy"}
            decoding="async"
            onError={() => setFailed(true)}
            className={`absolute inset-0 h-full w-full object-cover ${imgClassName}`}
            style={{ objectPosition: image.position }}
          />
        </picture>
      )}
      {show && !image.responsive && (
        <Image
          src={image.src}
          alt={image.alt}
          fill
          sizes={sizes}
          unoptimized={!isResizable(image.src)}
          // LCP image: fetch first and eagerly (Next 16 recommends these over `preload`).
          fetchPriority={priority ? "high" : undefined}
          loading={priority ? "eager" : undefined}
          onError={() => setFailed(true)}
          className={`object-cover ${imgClassName}`}
          style={{ objectPosition: image.position }}
        />
      )}
      {(failed || !image.src) && image.alt && <span className="sr-only">{image.alt}</span>}
    </div>
  );
}
