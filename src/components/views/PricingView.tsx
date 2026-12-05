import Link from "next/link";
import { BookingContactCard, IntroOfferCard, PriceCard, PricingDisclaimer } from "@/components/pricing/PriceCards";
import type { loadPricing } from "@/lib/cms/source";

/** The full price list (/hinnasto), from the published "Hinnasto" page in the admin panel. */
export function PricingView({ data }: { data: Awaited<ReturnType<typeof loadPricing>> }) {
  const { pricing } = data;
  return (
    <>
      <section aria-labelledby="page-title" className="bg-hero-glow border-b border-line">
        <div className="container-site pb-12 pt-10 sm:pt-16 lg:pb-16 lg:pt-24">
          <nav aria-label="Murupolku" className="mb-8 text-sm text-ink-soft">
            <ol className="flex flex-wrap items-center gap-2">
              <li>
                <Link href="/" className="hover:text-ink">
                  Etusivu
                </Link>
              </li>
              <li aria-hidden="true">/</li>
              <li aria-current="page" className="text-ink">
                {pricing.title}
              </li>
            </ol>
          </nav>
          <div className="grid gap-8 lg:grid-cols-12 lg:items-end">
            <div className="lg:col-span-7">
              <p className="eyebrow animate-rise">UraDynamo</p>
              <h1 id="page-title" className="animate-rise mt-5 text-display [animation-delay:80ms]">
                {pricing.title}
              </h1>
            </div>
            {pricing.lead && (
              <div className="lg:col-span-5">
                <p className="animate-rise text-lead text-ink-soft [animation-delay:160ms]">{pricing.lead}</p>
              </div>
            )}
          </div>
          {pricing.overview.length > 0 && (
            <div className="animate-rise mt-8 max-w-3xl space-y-4 text-ink-soft [animation-delay:240ms]">
              {pricing.overview.map((paragraph) => (
                <p key={paragraph}>{paragraph}</p>
              ))}
            </div>
          )}
        </div>
      </section>

      <section aria-label="Hinnat" className="py-16 sm:py-20 lg:py-24">
        <div className="container-site grid gap-6 md:grid-cols-2 lg:gap-8">
          {pricing.groups.map((group) => (
            <PriceCard key={group.id} group={group} headingLevel="h2" wide={Boolean(group.listGroups)} />
          ))}
          <IntroOfferCard intro={pricing.intro} headingLevel="h2" />
          <BookingContactCard booking={pricing.booking} />
          <PricingDisclaimer text={pricing.disclaimer} className="md:col-span-2" />
        </div>
      </section>
    </>
  );
}
