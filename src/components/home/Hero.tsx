import { Crescent } from "@/components/brand/Crescent";
import { Photo } from "@/components/ui/Photo";
import { ButtonLink } from "@/components/ui/ButtonLink";
import type { SiteImage } from "@/content/images";
import type { HomeContent } from "@/lib/cms/pages";

export function Hero({ hero, image }: { hero: HomeContent["hero"]; image: SiteImage }) {
  return (
    <section aria-labelledby="hero-title" className="relative overflow-hidden border-b border-line">
      <div className="container-site grid gap-9 pb-10 pt-8 sm:gap-12 sm:pb-14 sm:pt-14 lg:grid-cols-12 lg:items-center lg:gap-12 lg:pb-24 lg:pt-16">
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
          <p className="animate-rise mt-5 max-w-xl text-lead sm:mt-7 text-ink-soft [animation-delay:160ms]">{hero.lead}</p>
          <div className="animate-rise mt-7 flex flex-col gap-3 sm:mt-9 sm:flex-row [animation-delay:240ms]">
            <ButtonLink href="#palvelut" variant="primary">
              {hero.primaryCta}
            </ButtonLink>
            <ButtonLink href="/ajanvaraus" variant="secondary">
              {hero.secondaryCta}
            </ButtonLink>
          </div>
          {hero.signature && (
            <p className="script animate-rise mt-6 text-[2rem] sm:mt-10 text-rose-text [animation-delay:320ms] sm:text-[2.25rem]">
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
            className="relative aspect-[3/2] rounded-t-[12rem] rounded-b-[1.75rem] sm:aspect-[16/11] lg:aspect-[4/5]"
          />
        </div>
      </div>
    </section>
  );
}
