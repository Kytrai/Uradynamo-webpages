import Link from "next/link";
import { Crescent } from "@/components/brand/Crescent";
import { Arrow } from "@/components/ui/ButtonLink";
import { Photo } from "@/components/ui/Photo";
import type { ImageResolver } from "@/lib/cms/public";
import type { AboutContent } from "@/lib/cms/pages";

export function ExpertTeaser({
  heading,
  expert,
  img,
}: {
  heading: string;
  expert: AboutContent["expert"];
  img: ImageResolver;
}) {
  return (
    <section aria-labelledby="expert-title" className="overflow-hidden py-20 sm:py-28 lg:py-36">
      <div className="container-site grid gap-12 lg:grid-cols-12 lg:items-center lg:gap-16">
        <div className="relative mx-auto w-full max-w-sm lg:col-span-5 lg:max-w-md">
          <Crescent className="pointer-events-none absolute -left-12 -top-10 w-[85%] -scale-x-100" />
          <Photo
            image={img(expert.activeImage)}
            sizes="(min-width: 1024px) 28rem, 24rem"
            className="relative aspect-[4/5] rounded-t-[10rem] rounded-b-[1.5rem]"
          />
        </div>
        <div className="lg:col-span-7">
          <p className="eyebrow">{heading}</p>
          <h2 id="expert-title" className="mt-5 text-headline">
            {expert.name || "Yksi asiantuntija, laaja näkökulma."}
          </h2>
          <p className="mt-6 max-w-xl text-lead text-ink-soft">{expert.teaser}</p>
          <dl className="mt-10 grid border-t border-line sm:grid-cols-2">
            {expert.credentials.map((c) => (
              <div key={c.label} className="border-b border-line py-5 sm:odd:pr-6 sm:even:border-l sm:even:pl-6">
                <dt className="text-xs font-semibold uppercase tracking-[0.18em] text-rose-text">{c.label}</dt>
                <dd className="mt-1.5 text-[1.0625rem] text-ink">{c.value}</dd>
              </div>
            ))}
          </dl>
          {expert.quote && <p className="script mt-8 text-[2rem] text-pine">{expert.quote}</p>}
          <Link href="/uradynamo" className="group mt-6 inline-flex min-h-11 items-center gap-2 font-semibold text-pine">
            <span className="link-underline">Lue lisää UraDynamosta</span>
            <Arrow className="group-hover:translate-x-1" />
          </Link>
        </div>
      </div>
    </section>
  );
}
