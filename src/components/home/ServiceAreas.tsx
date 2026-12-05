import Link from "next/link";
import { Arrow } from "@/components/ui/ButtonLink";
import { Photo } from "@/components/ui/Photo";
import type { ImageResolver } from "@/lib/cms/public";
import type { ServiceArea } from "@/lib/cms/source";

/**
 * The four service areas as compact cards: on phones a short row per area
 * (thumbnail, name, one-line summary) so all four fit on about one screen;
 * from tablet up a grid of portrait cards. Details live on the area pages and
 * in the services directory (/palvelut).
 */
export function ServiceAreas({
  heading,
  eyebrow,
  link,
  areas,
  img,
}: {
  heading: string;
  eyebrow: string;
  link: string;
  areas: ServiceArea[];
  img: ImageResolver;
}) {
  return (
    <section id="palvelut" aria-labelledby="palvelut-title" className="scroll-mt-20 py-12 sm:py-20 lg:py-28">
      <div className="container-site">
        <div className="mb-6 grid gap-3 sm:mb-10 lg:mb-14 lg:grid-cols-12 lg:gap-6">
          <p className="eyebrow lg:col-span-3 lg:pt-3">{eyebrow}</p>
          <h2 id="palvelut-title" className="text-headline lg:col-span-9">
            {heading}
          </h2>
        </div>

        <ul className="grid border-t border-line md:grid-cols-2 md:gap-x-8 md:gap-y-12 md:border-t-0 lg:grid-cols-4 lg:gap-x-6">
          {areas.map(({ slug, href, content: area }, i) => (
            <li key={slug} className="border-b border-line md:border-b-0">
              <Link
                href={href}
                className="group grid grid-cols-[4.5rem_1fr_auto] items-center gap-4 py-4 md:block md:py-0"
              >
                <Photo
                  image={img(area.image)}
                  sizes="(min-width: 1024px) 22vw, (min-width: 768px) 46vw, 4.5rem"
                  className="aspect-square rounded-t-full rounded-b-2xl md:aspect-[5/4] md:rounded-[1.5rem] lg:aspect-[4/5]"
                  imgClassName="transition-transform duration-[1200ms] ease-out-soft group-hover:scale-[1.03]"
                />
                <div className="min-w-0 md:mt-5">
                  <p className="hidden text-sm tabular-nums text-ink-soft md:mb-1.5 md:block">0{i + 1}</p>
                  <h3 className="font-display text-[1.1875rem] font-semibold leading-tight text-pine md:text-title md:text-ink">
                    {area.title}
                  </h3>
                  <p className="mt-1 line-clamp-2 text-[0.9375rem] leading-snug text-ink-soft md:mt-2.5 md:line-clamp-none md:text-base">
                    {area.summary}
                  </p>
                  {area.keywords.length > 0 && (
                    <p className="mt-3 hidden text-[0.875rem] text-ink md:block">{area.keywords.join(" · ")}</p>
                  )}
                </div>
                <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-ink/20 transition-colors group-hover:border-pine group-hover:bg-pine group-hover:text-paper md:mt-4">
                  <Arrow className="group-hover:translate-x-0.5" />
                </span>
              </Link>
            </li>
          ))}
        </ul>

        {link && (
          <Link href="/palvelut" className="group mt-6 inline-flex min-h-11 items-center gap-2 font-semibold text-pine md:mt-10">
            <span className="link-underline">{link}</span>
            <Arrow className="group-hover:translate-x-1" />
          </Link>
        )}
      </div>
    </section>
  );
}
