"use client";

import { useState } from "react";

/** Admin preview image that shows a calm placeholder if the file cannot be loaded. */
export function SafeImg({
  src,
  alt,
  className = "",
  style,
  loading,
}: {
  src: string;
  alt: string;
  className?: string;
  style?: React.CSSProperties;
  loading?: "lazy" | "eager";
}) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) {
    return (
      <span className={`flex items-center justify-center bg-paper-deep text-xs text-ink-soft ${className}`} role={alt ? "img" : undefined} aria-label={alt || undefined}>
        Esikatselu ei saatavilla
      </span>
    );
  }
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt={alt} className={className} style={style} loading={loading} onError={() => setFailed(true)} />;
}
