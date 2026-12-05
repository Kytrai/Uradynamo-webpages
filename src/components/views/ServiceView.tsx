import Link from "next/link";
import { IntroOfferCard, PriceCard, PricingDisclaimer } from "@/components/pricing/PriceCards";
import { JsonLd } from "@/components/seo/JsonLd";
import { Arrow, ButtonLink } from "@/components/ui/ButtonLink";
import { CtaBand } from "@/components/ui/CtaBand";
import { GallerySection } from "@/components/ui/GallerySection";
import { Photo } from "@/components/ui/Photo";
import { RichText } from "@/components/ui/RichText";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { VideoSection } from "@/components/ui/VideoSection";
import { pricingForArea } from "@/lib/cms/pricing";
import type { loadService } from "@/lib/cms/source";
import { serviceSchema } from "@/lib/seo";
import { isAvailable, isListed, serviceAnchor } from "@/lib/services/status";

export function ServiceView({ data }: { data: Awaited<ReturnType<typeof loadService>> }) {
  const { area: route, content: area, others, bookable, pricing, labels, img, vid } = data;
  const items = area.items.filter(isListed);
  const prices = pricingForArea(pricing, route.slug);
  return (
    <>
      <section aria-labelledby="page-title">
        <div className="container-site pb-12 pt-10 sm:pt-16 lg:pb-16 lg:pt-24">
          <nav aria-label="Murupolku" className="mb-8 text-sm text-ink-soft">
            <ol className="flex flex-wrap items-center gap-2">
              <li>
                <Link href="/" className="hover:text-ink">
                  Etusivu
                </Link>
              </li>
              <li aria-hidden="true">/</li>
              <li>
                <Link href="/palvelut" className="hover:text-ink">
                  Palvelut
                </Link>
              </li>
              <li aria-hidden="true">/</li>
              <li aria-current="page" className="text-ink">
                {area.title}
              </li>
            </ol>
          </nav>
          <div className="grid gap-8 lg:grid-cols-12 lg:items-end">
            <div className="lg:col-span-8">
              <p className="eyebrow animate-rise">{area.title}</p>
              <h1 id="page-title" className="animate-rise mt-5 text-display [animation-delay:80ms]">
                {area.headline}
              </h1>
            </div>
            <div className="lg:col-span-4">
              <p className="animate-rise text-lead text-ink-soft [animation-delay:160ms]">{area.lead}</p>
              <ButtonLink href={route.cta.href} className="animate-rise mt-7 [animation-delay:240ms]">
                {area.cta.label}
              </ButtonLink>
            </div>
          </div>
        </div>
        <div className="container-site">
          <Photo
            image={img(area.image)}
            sizes="(min-width: 88rem) 82rem, 100vw"
            priority
            className="aspect-[4/3] rounded-[1.75rem] sm:aspect-[16/9] lg:aspect-[21/9]"
          />
        </div>
      </section>

      <section aria-labelledby="items-title" className="py-20 sm:py-28 lg:py-32">
        <div className="container-site grid gap-10 lg:grid-cols-12">
          <h2 id="items-title" className="text-headline lg:col-span-4">
            {area.itemsHeading}
          </h2>
          <ol className="border-t border-line lg:col-span-8">
            {items.map((item, i) => (
              <li
                key={`${item.title}-${i}`}
                id={serviceAnchor(item.title)}
                className="grid scroll-mt-28 gap-3 border-b border-line py-8 sm:grid-cols-12 sm:gap-x-6"
              >
                <span className="text-sm tabular-nums text-ink-soft sm:col-span-1 sm:pt-1.5">{String(i + 1).padStart(2, "0")}</span>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2 sm:col-span-11">
                  <h3 className="text-title">{item.title}</h3>
                  <StatusBadge item={item} />
                </div>
                <p className="max-w-2xl text-ink-soft sm:col-span-11 sm:col-start-2">{item.text}</p>
                {isAvailable(item) && item.booking && bookable.has(item.booking) && (
                  <Link
                    href={`/ajanvaraus?palvelu=${encodeURIComponent(item.booking)}`}
                    className="group inline-flex min-h-11 items-center gap-2 justify-self-start font-semibold text-pine sm:col-span-11 sm:col-start-2"
                  >
                    <span className="link-underline">{labels.book}</span>
                    <Arrow className="group-hover:translate-x-1" />
                    <span className="sr-only">: {item.title}</span>
                  </Link>
                )}
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section aria-labelledby="forwhom-title" className="pb-20 sm:pb-28 lg:pb-32">
        <div className="container-site grid gap-12 lg:grid-cols-12 lg:items-center lg:gap-16">
          <div className="order-2 lg:order-1 lg:col-span-6">
            <Photo
              image={img(area.detailImage)}
              sizes="(min-width: 1024px) 45vw, 100vw"
              className="aspect-[4/3] rounded-[1.5rem]"
            />
          </div>
          <div className="order-1 lg:order-2 lg:col-span-6">
            <h2 id="forwhom-title" className="text-title">
              {area.forWhomHeading}
            </h2>
            <ul className="mt-6 space-y-3">
              {area.forWhom.map((w) => (
                <li key={w} className="flex gap-4 text-lg">
                  <span aria-hidden="true" className="mt-3 h-px w-5 shrink-0 bg-rose" />
                  {w}
                </li>
              ))}
            </ul>
            <h2 className="mt-12 text-title">{area.approachHeading}</h2>
            <RichText html={area.approach} className="mt-5 max-w-xl text-lead text-ink-soft" />
          </div>
        </div>
      </section>

      {prices.length > 0 && (
        <section aria-labelledby="prices-title" className="pb-20 sm:pb-28 lg:pb-32">
          <div className="container-site">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
              <div>
                {pricing.serviceSection.eyebrow && <p className="eyebrow">{pricing.serviceSection.eyebrow}</p>}
                <h2 id="prices-title" className="mt-4 text-headline">
                  {pricing.serviceSection.heading}
                </h2>
              </div>
              {pricing.serviceSection.link && (
                <Link href="/hinnasto" className="group inline-flex min-h-11 items-center gap-2 font-semibold text-pine">
                  <span className="link-underline">{pricing.serviceSection.link}</span>
                  <Arrow className="group-hover:translate-x-1" />
                </Link>
              )}
            </div>
            <div className="mt-10 grid gap-6 md:grid-cols-2 lg:gap-8">
              {prices.map((group) => (
                <PriceCard key={group.id} group={group} />
              ))}
              <IntroOfferCard intro={pricing.intro} />
            </div>
            <PricingDisclaimer text={pricing.disclaimer} className="mt-8 max-w-3xl" />
          </div>
        </section>
      )}

      <GallerySection gallery={area.gallery} img={img} id="service-gallery" />
      <VideoSection videos={area.videos} img={img} vid={vid} id="service-videos" />

      <CtaBand
        primary={{ ...area.cta, href: route.cta.href }}
        secondary={
          area.secondaryCta.heading
            ? { ...area.secondaryCta, href: route.secondaryCta?.href ?? "/yhteystiedot" }
            : undefined
        }
      />

      <nav aria-labelledby="others-title" className="border-t border-line">
        <div className="container-site py-16 sm:py-20">
          <h2 id="others-title" className="eyebrow">
            {labels.others}
          </h2>
          <ul className="mt-6 grid gap-px overflow-hidden border-y border-line md:grid-cols-3 md:border-x md:border-y-0">
            {others.map((o) => (
              <li key={o.slug} className="border-b border-line last:border-b-0 md:border-b-0 md:border-r md:last:border-r-0">
                <Link href={o.href} className="group flex min-h-20 items-center justify-between gap-4 py-5 md:px-6">
                  <span className="font-display text-xl font-semibold text-pine">{o.title}</span>
                  <Arrow className="text-rose group-hover:translate-x-1" />
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </nav>

      <JsonLd data={serviceSchema(route.href, area)} />
    </>
  );
}
