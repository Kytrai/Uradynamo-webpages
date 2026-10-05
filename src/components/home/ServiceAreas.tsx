import Link from "next/link";
import { Arrow } from "@/components/ui/ButtonLink";
import { Photo } from "@/components/ui/Photo";
import type { ImageResolver } from "@/lib/cms/public";
import type { ServiceArea } from "@/lib/cms/source";

export function ServiceAreas({ heading, areas, img }: { heading: string; areas: ServiceArea[]; img: ImageResolver }) {
  return (
    <section id="palvelut" aria-labelledby="palvelut-title" className="py-20 sm:py-28 lg:py-36">
      <div className="container-site">
        <div className="mb-12 grid gap-6 lg:mb-20 lg:grid-cols-12">
          <p className="eyebrow lg:col-span-3">Palvelut</p>
          <h2 id="palvelut-title" className="text-headline lg:col-span-9">
            {heading}
          </h2>
        </div>

        <ul className="grid gap-x-8 gap-y-16 md:grid-cols-2 lg:gap-x-12 lg:gap-y-24">
          {areas.map(({ slug, href, content: area }, i) => (
            <li key={slug} className={i % 2 === 1 ? "md:mt-24" : ""}>
              <Link href={href} className="group block">
                <Photo
                  image={img(area.image)}
                  sizes="(min-width: 768px) 46vw, 100vw"
                  className="aspect-[4/3] rounded-[1.5rem] lg:aspect-[5/4]"
                  imgClassName="transition-transform duration-[1200ms] ease-out-soft group-hover:scale-[1.03]"
                />
                <div className="mt-6 flex items-start justify-between gap-6">
                  <div>
                    <p className="mb-2 text-sm tabular-nums text-ink-soft">0{i + 1}</p>
                    <h3 className="text-title">{area.title}</h3>
                  </div>
                  <span className="mt-8 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-ink/20 transition-colors group-hover:border-pine group-hover:bg-pine group-hover:text-paper">
                    <Arrow className="group-hover:translate-x-0.5" />
                  </span>
                </div>
                <p className="mt-3 max-w-md text-ink-soft">{area.summary}</p>
                <p className="mt-4 text-[0.9375rem] text-ink">
                  {area.keywords.join(" · ")}
                </p>
                <span className="sr-only">Lue lisää: {area.title}</span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
