"use client";

import { useState } from "react";
import type { SiteImage } from "@/content/images";
import type { VideoEmbed as Embed } from "@/lib/cms/video-ref";
import { Photo } from "./Photo";

/**
 * YouTube/Vimeo video that loads nothing from the provider until the visitor
 * presses play (no third-party requests or cookies before that).
 */
export function VideoEmbed({ embed, title, poster }: { embed: Embed; title: string; poster: SiteImage | null }) {
  const [playing, setPlaying] = useState(false);
  if (playing) {
    return (
      <iframe
        src={embed.embedUrl}
        title={title}
        allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
        allowFullScreen
        referrerPolicy="strict-origin-when-cross-origin"
        className="absolute inset-0 h-full w-full border-0"
      />
    );
  }
  return (
    <button
      type="button"
      onClick={() => setPlaying(true)}
      className="group absolute inset-0 block h-full w-full text-left"
      aria-label={`Toista video: ${title} (${embed.providerName})`}
    >
      {poster ? (
        <Photo image={{ ...poster, alt: "" }} sizes="(min-width: 1024px) 50vw, 100vw" className="absolute inset-0 h-full w-full" />
      ) : (
        <span aria-hidden="true" className="absolute inset-0 bg-gradient-to-br from-pine via-pine-deep to-ink" />
      )}
      <span aria-hidden="true" className="absolute inset-0 bg-ink/20 transition-colors group-hover:bg-ink/30" />
      <span aria-hidden="true" className="absolute inset-0 flex items-center justify-center">
        <span className="flex h-16 w-16 items-center justify-center rounded-full bg-paper/95 shadow-lg transition-transform group-hover:scale-105 sm:h-20 sm:w-20">
          <svg viewBox="0 0 24 24" className="ml-1 h-7 w-7 fill-pine sm:h-8 sm:w-8">
            <path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5Z" />
          </svg>
        </span>
      </span>
      <span aria-hidden="true" className="absolute bottom-3 left-3 rounded-full bg-ink/70 px-3 py-1 text-xs text-paper">
        {embed.providerName} – toisto avaa palvelun
      </span>
    </button>
  );
}
