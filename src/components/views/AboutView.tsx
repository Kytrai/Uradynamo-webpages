import { Crescent } from "@/components/brand/Crescent";
import { Idea } from "@/components/home/Idea";
import { CtaBand } from "@/components/ui/CtaBand";
import { GallerySection } from "@/components/ui/GallerySection";
import { Photo } from "@/components/ui/Photo";
import { RichText } from "@/components/ui/RichText";
import { VideoSection } from "@/components/ui/VideoSection";
import type { loadAbout } from "@/lib/cms/source";

export function AboutView({ data }: { data: Awaited<ReturnType<typeof loadAbout>> }) {
  const { about, home, img, vid } = data;
  const { expert } = about;
  return (
    <>
      <section aria-labelledby="page-title" className="container-site overflow-hidden pb-16 pt-10 sm:pt-16 lg:pb-24 lg:pt-24">
        <div className="grid gap-12 lg:grid-cols-12 lg:gap-16">
          <div className="lg:col-span-7">
            <p className="eyebrow animate-rise">{about.hero.eyebrow}</p>
            <h1 id="page-title" className="animate-rise mt-5 text-display [animation-delay:80ms]">
              {about.hero.title}
            </h1>
            <RichText
              html={about.hero.lead}
              className="animate-rise mt-8 max-w-xl text-lead text-ink-soft [animation-delay:160ms]"
            />
          </div>
          <div className="lg:col-span-5">
            <div className="relative mx-auto max-w-md">
              <Crescent className="pointer-events-none absolute -right-12 -top-10 w-[85%]" />
              <Photo
                image={img(expert.image)}
                sizes="(min-width: 1024px) 28rem, 100vw"
                priority
                className="relative aspect-[4/5] rounded-t-[10rem] rounded-b-[1.75rem]"
              />
            </div>
          </div>
        </div>
      </section>

      <section aria-labelledby="expert-title" className="border-y border-line">
        <div className="container-site grid gap-10 py-16 sm:py-20 lg:grid-cols-12">
          <div className="lg:col-span-4">
            <h2 id="expert-title" className="text-title">
              {expert.name || "Asiantuntija"}
            </h2>
            <p className="mt-2 text-ink-soft">{expert.role}</p>
            {expert.quote && <p className="script mt-6 text-[2rem] text-rose-text">{expert.quote}</p>}
          </div>
          <dl className="grid gap-x-8 sm:grid-cols-2 lg:col-span-8">
            {expert.credentials.map((c, i) => (
              <div key={`${c.label}-${i}`} className="border-b border-line py-5 last:border-b-0 sm:[&:nth-last-child(2)]:border-b-0">
                <dt className="text-xs font-semibold uppercase tracking-[0.18em] text-rose-text">{c.label}</dt>
                <dd className="mt-1.5 text-lg">{c.value}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      <Idea idea={home.idea} image={img(home.idea.image)} />

      <section aria-labelledby="philosophy-title" className="py-20 sm:py-28 lg:py-32">
        <div className="container-site">
          <h2 id="philosophy-title" className="text-headline">
            {about.philosophy.heading}
          </h2>
          <ol className="mt-12 grid gap-10 md:grid-cols-3 md:gap-8">
            {about.philosophy.principles.map((p, i) => (
              <li key={`${p.title}-${i}`} className="border-t border-rose pt-6">
                <span className="text-sm tabular-nums text-ink-soft">0{i + 1}</span>
                <h3 className="mt-3 text-title">{p.title}</h3>
                <p className="mt-3 text-ink-soft">{p.text}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section aria-labelledby="benefit-title" className="bg-rose-soft">
        <div className="container-site grid gap-10 py-20 sm:py-28 lg:grid-cols-12 lg:gap-16">
          <h2 id="benefit-title" className="text-headline lg:col-span-5">
            {about.benefit.heading}
          </h2>
          <ul className="lg:col-span-7">
            {about.benefit.points.map((p, i) => (
              <li key={`${p}-${i}`} className="flex gap-5 border-b border-rose/30 py-5 text-lg first:pt-0 last:border-b-0">
                <span aria-hidden="true" className="mt-3.5 h-px w-6 shrink-0 bg-rose" />
                {p}
              </li>
            ))}
          </ul>
        </div>
      </section>

      <GallerySection gallery={about.gallery} img={img} id="about-gallery" />
      <VideoSection videos={about.videos} img={img} vid={vid} id="about-videos" />

      <div className="pt-20 sm:pt-28">
        <CtaBand
          primary={{ ...home.bookingCta, href: "/ajanvaraus" }}
          secondary={{ ...home.contactCta, href: "/yhteystiedot" }}
        />
      </div>
    </>
  );
}
