import Link from "next/link";
import { Arrow, ButtonLink } from "@/components/ui/ButtonLink";
import { pricing, type PriceGroup } from "@/content/pricing";

/** One price group as a card: a styled price table, a status line or a CTA. */
export function PriceCard({
  group,
  headingLevel = "h3",
}: {
  group: PriceGroup;
  headingLevel?: "h2" | "h3";
}) {
  const Heading = headingLevel;
  const headingId = `hinta-${group.id}`;
  return (
    <section
      aria-labelledby={headingId}
      id={group.id}
      className="relative flex scroll-mt-28 flex-col overflow-hidden rounded-[1.75rem] border border-line bg-card p-6 shadow-[0_20px_44px_-34px_rgb(122_74_52/0.45)] min-[400px]:p-7 sm:p-9"
    >
      <span aria-hidden="true" className="bg-rose-gold absolute inset-x-0 top-0 h-1" />
      <Heading id={headingId} className="text-title">
        {group.title}
      </Heading>
      {group.intro && <p className="mt-3 text-ink-soft">{group.intro}</p>}

      {group.rows && group.columns && (
        <table className="price-table mt-6">
          <caption className="sr-only">{group.title}: hinnat</caption>
          <thead>
            <tr>
              <th scope="col">{group.columns[0]}</th>
              <th scope="col">{group.columns[1]}</th>
            </tr>
          </thead>
          <tbody>
            {group.rows.map((row) => (
              <tr key={row.label}>
                <th scope="row">{row.label}</th>
                <td>{row.price}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {group.status && (
        <div className="mt-6 rounded-2xl bg-rose-soft px-5 py-4">
          <p className="font-display text-xl font-semibold text-pine">{group.status.label}</p>
          <p className="mt-1 text-ink-soft">{group.status.text}</p>
        </div>
      )}

      {group.notes?.map((note) => (
        <p key={note} className="mt-5 border-l-2 border-rose/60 pl-4 text-sm text-ink-soft">
          {note}
        </p>
      ))}

      {group.cta && (
        <Link
          href={group.cta.href}
          className="group mt-6 inline-flex min-h-11 items-center gap-2 self-start font-semibold text-pine"
        >
          <span className="link-underline">{group.cta.label}</span>
          <Arrow className="group-hover:translate-x-1" />
        </Link>
      )}
    </section>
  );
}

/** Free introductory conversation, highlighted in deep green. */
export function IntroOfferCard({ headingLevel = "h3" }: { headingLevel?: "h2" | "h3" }) {
  const Heading = headingLevel;
  const { intro } = pricing;
  return (
    <section
      aria-labelledby="hinta-tutustuminen"
      id="tutustumiskeskustelu"
      className="relative flex scroll-mt-28 flex-col overflow-hidden rounded-[1.75rem] bg-pine p-6 text-paper min-[400px]:p-7 sm:p-9"
    >
      <span aria-hidden="true" className="bg-rose-gold absolute inset-x-0 top-0 h-1" />
      <Heading id="hinta-tutustuminen" className="text-title text-paper">
        {intro.title}
      </Heading>
      <p className="mt-5 flex items-baseline gap-3">
        <span className="font-display text-[2.75rem] font-semibold leading-none text-rose-light [font-variant-numeric:lining-nums]">{intro.price}</span>
        <span className="text-paper/80">{intro.duration}</span>
      </p>
      <p className="mt-5 text-paper/85">{intro.text}</p>
      <ButtonLink href={intro.cta.href} variant="light" className="mt-7 self-start">
        {intro.cta.label}
      </ButtonLink>
    </section>
  );
}

/** "Preliminary price list" notice. */
export function PricingDisclaimer({ className = "" }: { className?: string }) {
  return (
    <p className={`rounded-2xl border border-rose/40 bg-rose-soft/60 px-5 py-4 text-sm text-ink ${className}`}>
      <strong className="font-semibold">Huomio: </strong>
      {pricing.disclaimer}
    </p>
  );
}
