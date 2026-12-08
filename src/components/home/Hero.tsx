import { Crescent } from "@/components/brand/Crescent";
import { LogoSeal, Tagline } from "@/components/layout/Logo";
import { Photo } from "@/components/ui/Photo";
import { ButtonLink } from "@/components/ui/ButtonLink";
import type { SiteImage } from "@/content/images";
import type { HomeContent } from "@/lib/cms/pages";

export function Hero({ hero, image }: { hero: HomeContent["hero"]; image: SiteImage }) {
  return (
    <section aria-labelledby="hero-title" className="bg-hero-glow relative overflow-hidden border-b border-line">
      <div className="container-site grid gap-12 pb-14 pt-8 sm:gap-14 sm:pb-16 sm:pt-14 lg:grid-cols-12 lg:items-center lg:gap-12 lg:pb-24 lg:pt-16">
        <div className="lg:col-span-7">
          <h1 id="hero-title" className="animate-rise text-display">
            {hero.title}
            {hero.titleAccent && (
              <>
                {" "}
                <em className="font-medium italic text-rose-text">{hero.titleAccent}</em>
              </>
            )}
          </h1>
          {/* The brand motto, shown as the subtitle with rose-gold bullets. */}
          <p className="animate-rise mt-5 sm:mt-7 [animation-delay:80ms]">
            <Tagline motto={hero.eyebrow} className="text-[0.75rem] tracking-[0.2em] sm:text-[0.8125rem] sm:tracking-[0.24em]" />
          </p>
          <span aria-hidden="true" className="animate-rise mt-6 block h-px w-24 bg-rose-gold [animation-delay:120ms]" />
          <p className="animate-rise mt-6 max-w-xl text-lead text-ink-soft [animation-delay:160ms]">{hero.lead}</p>
          <div className="animate-rise mt-7 flex flex-col gap-3 sm:mt-9 sm:flex-row [animation-delay:240ms]">
            <ButtonLink href="/ajanvaraus" variant="primary">
              {hero.secondaryCta}
            </ButtonLink>
            <ButtonLink href="#palvelut" variant="secondary">
              {hero.primaryCta}
            </ButtonLink>
          </div>
          {hero.signature && (
            <p className="script animate-rise mt-6 text-[2rem] sm:mt-10 text-rose-text [animation-delay:320ms] sm:text-[2.25rem]">
              {hero.signature}
            </p>
          )}
        </div>
        <div className="lg:col-span-5">
          <div className="relative">
            <Crescent className="pointer-events-none absolute -right-10 -top-8 w-[78%] max-w-[26rem] sm:-right-14 lg:-right-16 lg:-top-12 lg:w-[88%]" />
            <Photo
              image={image}
              sizes="(min-width: 1024px) 40vw, 100vw"
              priority
              className="relative aspect-[3/2] rounded-t-[12rem] rounded-b-[1.75rem] sm:aspect-[16/11] lg:aspect-[4/5]"
            />
          </div>
          {/* Full round logo in its own space below the photo, so it never
              covers the image. */}
          <div className="animate-rise mt-5 flex justify-end [animation-delay:200ms] sm:mt-6">
            <LogoSeal decorative compact motto={hero.eyebrow} className="w-32 sm:w-36 lg:w-36 xl:w-40" />
          </div>
        </div>
      </div>
    </section>
  );
}
