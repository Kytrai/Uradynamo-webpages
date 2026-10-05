import Link from "next/link";
import { Crescent } from "@/components/brand/Crescent";
import { Photo } from "@/components/ui/Photo";
import { Arrow, ButtonLink } from "@/components/ui/ButtonLink";
import type { SiteImage } from "@/content/images";
import type { HomeContent } from "@/lib/cms/pages";
import type { ServiceArea } from "@/lib/cms/source";

export function Hero({ hero, image, areas }: { hero: HomeContent["hero"]; image: SiteImage; areas: ServiceArea[] }) {
  return (
    <section aria-labelledby="hero-title" className="relative overflow-hidden">
      <div className="container-site grid gap-12 pb-14 pt-10 sm:pt-14 lg:grid-cols-12 lg:items-center lg:gap-12 lg:pb-24 lg:pt-16">
        <div className="lg:col-span-7">
          <p className="eyebrow animate-rise">{hero.eyebrow}</p>
          <h1 id="hero-title" className="animate-rise mt-6 text-display [animation-delay:80ms]">
            {hero.title}
            {hero.titleAccent && (
              <>
                {" "}
                <em className="font-medium italic text-rose-text">{hero.titleAccent}</em>
              </>
            )}
          </h1>
          <p className="animate-rise mt-7 max-w-xl text-lead text-ink-soft [animation-delay:160ms]">{hero.lead}</p>
          <div className="animate-rise mt-9 flex flex-col gap-3 sm:flex-row [animation-delay:240ms]">
            <ButtonLink href="#palvelut" variant="primary">
              {hero.primaryCta}
            </ButtonLink>
            <ButtonLink href="/ajanvaraus" variant="secondary">
              {hero.secondaryCta}
            </ButtonLink>
          </div>
          {hero.signature && (
            <p className="script animate-rise mt-10 text-[2rem] text-rose-text [animation-delay:320ms] sm:text-[2.25rem]">
              {hero.signature}
            </p>
          )}
        </div>
        <div className="relative lg:col-span-5">
          <Crescent className="pointer-events-none absolute -right-10 -top-8 w-[78%] max-w-[26rem] sm:-right-14 lg:-right-16 lg:-top-12 lg:w-[88%]" />
          <Photo
            image={image}
            sizes="(min-width: 1024px) 40vw, 100vw"
            priority
            className="relative aspect-[4/3] rounded-t-[12rem] rounded-b-[1.75rem] sm:aspect-[16/11] lg:aspect-[4/5]"
          />
        </div>
      </div>

      <div className="border-y border-line">
        <ul className="container-site grid grid-cols-2 lg:grid-cols-4">
          {areas.map((area, i) => (
            <li
              key={area.slug}
              className={`border-line ${i % 2 === 1 ? "border-l" : ""} ${i >= 2 ? "border-t lg:border-t-0" : ""} ${i === 2 ? "lg:border-l" : ""}`}
            >
              <Link
                href={area.href}
                className="group flex min-h-16 items-center justify-between gap-3 py-4 font-display text-[1.0625rem] font-semibold text-pine sm:px-4 sm:text-lg lg:min-h-20"
              >
                <span className={i % 2 === 1 ? "pl-4 sm:pl-0" : ""}>{area.content.title}</span>
                <Arrow className="hidden text-rose group-hover:translate-x-1 sm:block" />
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
