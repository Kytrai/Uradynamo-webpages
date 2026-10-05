import { Photo } from "@/components/ui/Photo";
import type { ImageResolver } from "@/lib/cms/public";

type Gallery = { heading: string; images: { image: string; caption: string }[] };

/**
 * Editor-managed photo gallery. Hidden when empty. The first photo is featured
 * when there are three or more; captions are optional.
 */
export function GallerySection({ gallery, img, id }: { gallery: Gallery; img: ImageResolver; id: string }) {
  const items = gallery.images.filter((i) => i.image);
  if (!items.length) return null;
  const featured = items.length >= 3;
  return (
    <section aria-labelledby={gallery.heading ? `${id}-title` : undefined} aria-label={gallery.heading ? undefined : "Kuvagalleria"} className="py-16 sm:py-24">
      <div className="container-site">
        {gallery.heading && (
          <h2 id={`${id}-title`} className="mb-10 text-headline">
            {gallery.heading}
          </h2>
        )}
        <ul className={`grid gap-4 sm:gap-6 ${items.length === 1 ? "" : "sm:grid-cols-2"} ${items.length >= 3 ? "lg:grid-cols-3" : ""}`}>
          {items.map((item, i) => {
            const big = featured && i === 0;
            return (
              <li key={`${item.image}-${i}`} className={big ? "sm:col-span-2 lg:row-span-2" : ""}>
                <figure className="h-full">
                  <Photo
                    image={img(item.image)}
                    sizes={big ? "(min-width: 1024px) 60vw, 100vw" : items.length === 1 ? "100vw" : "(min-width: 1024px) 30vw, (min-width: 640px) 50vw, 100vw"}
                    className={`rounded-[1.25rem] ${big ? "aspect-[4/3] lg:h-[calc(100%-2rem)] lg:aspect-auto" : items.length === 1 ? "aspect-[21/9]" : "aspect-[4/3]"}`}
                  />
                  {item.caption && <figcaption className="mt-2.5 text-[0.95rem] text-ink-soft">{item.caption}</figcaption>}
                </figure>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
