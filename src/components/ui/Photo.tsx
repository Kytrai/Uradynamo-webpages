"use client";

import Image from "next/image";
import { useState } from "react";
import { BrandMark } from "@/components/brand/BrandMark";
import type { SiteImage } from "@/content/images";

type PhotoProps = {
  image: SiteImage;
  /** Responsive `sizes` hint, e.g. "(min-width: 1024px) 50vw, 100vw". */
  sizes: string;
  priority?: boolean;
  className?: string;
  imgClassName?: string;
};

/**
 * Photo that fills its (relatively positioned) frame. If the image cannot be
 * loaded, a branded placeholder (cream–rose with the logo mark) is shown
 * instead of a broken-image icon.
 */
export function Photo({ image, sizes, priority, className = "", imgClassName = "" }: PhotoProps) {
  const [failed, setFailed] = useState(false);
  return (
    <div className={`relative overflow-hidden bg-gradient-to-br from-paper-deep via-rose-soft to-paper-deep ${className}`}>
      <div aria-hidden="true" className="absolute inset-0 flex items-center justify-center">
        <BrandMark className="h-1/3 max-h-40 w-auto opacity-25" knockout="transparent" />
      </div>
      {!failed && image.src && (
        <Image
          src={image.src}
          alt={image.alt}
          fill
          sizes={sizes}
          preload={priority}
          // Only stock photos have resized variants (src/lib/image-loader.ts);
          // same-origin photos are served as they are.
          unoptimized={!image.src.startsWith("https://images.unsplash.com/")}
          onError={() => setFailed(true)}
          className={`object-cover ${imgClassName}`}
          style={{ objectPosition: image.position }}
        />
      )}
      {(failed || !image.src) && image.alt && <span className="sr-only">{image.alt}</span>}
    </div>
  );
}
