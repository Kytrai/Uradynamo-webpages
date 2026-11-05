import Link from "next/link";
import { IntroOfferCard, PriceCard, PricingDisclaimer } from "@/components/pricing/PriceCards";
import { CtaBand } from "@/components/ui/CtaBand";
import { priceGroups, pricing } from "@/content/pricing";
import { pageMetadata } from "@/lib/seo";

export const metadata = pageMetadata({
  title: pricing.title,
  description:
    "UraDynamon alustava hinnasto: hieronta ja urheiluhieronta, personal training, kuntosaliohjelmat, fysioterapia sekä liikunta- ja hyvinvointiohjaus.",
  path: "/hinnasto",
});

export default function PricingPage() {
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
              <p className="eyebrow animate-rise">Palvelut ja hinnat</p>
              <h1 id="page-title" className="animate-rise mt-5 text-display [animation-delay:80ms]">
                {pricing.title}
              </h1>
            </div>
            <div className="lg:col-span-5">
              <p className="animate-rise text-lead text-ink-soft [animation-delay:160ms]">{pricing.lead}</p>
            </div>
          </div>
          <PricingDisclaimer className="animate-rise mt-10 max-w-3xl [animation-delay:240ms]" />
        </div>
      </section>

      <section aria-label="Hinnat" className="py-16 sm:py-20 lg:py-24">
        <div className="container-site grid gap-6 md:grid-cols-2 lg:gap-8">
          {priceGroups.map((group) => (
            <PriceCard key={group.id} group={group} headingLevel="h2" />
          ))}
          <IntroOfferCard headingLevel="h2" />
        </div>
      </section>

      <CtaBand
        id="hinnasto-cta"
        primary={{
          heading: "Valmis ottamaan ensimmäisen askeleen?",
          text: "Varaa aika verkossa. Jos et ole varma, mistä aloittaa, valitse maksuton tutustumiskeskustelu.",
          label: "Varaa aika",
          href: "/ajanvaraus",
        }}
        secondary={{
          heading: "Yritys tai organisaatio?",
          text: "Kerro tarpeestanne, niin laadimme tarjouksen.",
          label: "Pyydä tarjous",
          href: "/yhteystiedot",
        }}
      />
    </>
  );
}
