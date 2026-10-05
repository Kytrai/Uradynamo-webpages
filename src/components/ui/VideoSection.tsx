import type { SiteImage } from "@/content/images";
import type { ImageResolver, VideoResolver } from "@/lib/cms/public";
import { videoEmbed } from "@/lib/cms/video-ref";
import { VideoEmbed } from "./VideoEmbed";

type Videos = { heading: string; items: { video: string; title: string; poster: string }[] };

/**
 * Editor-managed videos: uploaded files play in the browser's own player;
 * YouTube/Vimeo load only when played. Hidden when there are no playable videos.
 */
export function VideoSection({ videos, img, vid, id }: { videos: Videos; img: ImageResolver; vid: VideoResolver; id: string }) {
  const items = videos.items
    .map((item) => {
      const poster: SiteImage | null = item.poster ? img(item.poster) : null;
      const file = item.video.startsWith("video:") ? vid(item.video) : null;
      const embed = file ? null : videoEmbed(item.video);
      return { ...item, poster: poster?.src ? poster : null, file, embed };
    })
    .filter((i) => i.file || i.embed);
  if (!items.length) return null;
  return (
    <section aria-labelledby={videos.heading ? `${id}-title` : undefined} aria-label={videos.heading ? undefined : "Videot"} className="py-16 sm:py-24">
      <div className="container-site">
        {videos.heading && (
          <h2 id={`${id}-title`} className="mb-10 text-headline">
            {videos.heading}
          </h2>
        )}
        <ul className={`grid gap-8 ${items.length === 1 ? "max-w-4xl" : "sm:grid-cols-2"}`}>
          {items.map((item, i) => (
            <li key={`${item.video}-${i}`}>
              <figure>
                <div className="relative aspect-video overflow-hidden rounded-[1.25rem] bg-ink">
                  {item.file ? (
                    <video
                      controls
                      playsInline
                      preload="metadata"
                      poster={item.poster?.src}
                      title={item.title}
                      aria-label={item.title}
                      className="absolute inset-0 h-full w-full object-contain"
                    >
                      <source src={item.poster ? item.file.src : `${item.file.src}#t=0.1`} type={item.file.type} />
                      <a href={item.file.src}>Lataa video: {item.title}</a>
                    </video>
                  ) : (
                    <VideoEmbed embed={item.embed!} title={item.title} poster={item.poster} />
                  )}
                </div>
                <figcaption className="mt-3 text-[1.05rem] font-medium text-ink">{item.title}</figcaption>
              </figure>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
