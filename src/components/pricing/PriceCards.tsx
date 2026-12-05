import Link from "next/link";
import { Arrow, ButtonLink } from "@/components/ui/ButtonLink";
import type { PriceGroup } from "@/content/pricing";
import type { BookingCard, IntroOffer } from "@/lib/cms/pricing";

/** One price group as a card: a styled price table, a status line or a CTA. */
export function PriceCard({
  group,
  headingLevel = "h3",
  wide = false,
}: {
  group: PriceGroup;
  headingLevel?: "h2" | "h3";
  /** Span both columns of a two-column grid; list groups then flow into columns. */
  wide?: boolean;
}) {
  const Heading = headingLevel;
  const headingId = `hinta-${group.id}`;
  return (
    <section
      aria-labelledby={headingId}
      id={group.id}
      className={`relative flex scroll-mt-28 flex-col overflow-hidden rounded-[1.75rem] border border-line bg-card p-6 shadow-[0_20px_44px_-34px_rgb(122_74_52/0.45)] min-[400px]:p-7 sm:p-9 ${wide ? "md:col-span-2" : ""}`}
    >
      <span aria-hidden="true" className="bg-rose-gold absolute inset-x-0 top-0 h-1" />
      <Heading id={headingId} className="text-title">
        {group.title}
      </Heading>
      {group.subtitle && <p className="mt-2 font-semibold text-pine">{group.subtitle}</p>}
      {group.intro?.split(/\n\n+/).map((paragraph) => (
        <p key={paragraph} className="mt-3 text-ink-soft">
          {paragraph}
        </p>
      ))}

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

      {group.details?.map((detail) => (
        <div key={detail.title} className="mt-5">
          <h3 className="font-semibold text-pine">{detail.title}</h3>
          <p className="mt-2 text-sm text-ink-soft">{detail.text}</p>
        </div>
      ))}

      {group.listGroups && (
        <div className={`mt-6 grid gap-5 ${wide ? "sm:grid-cols-2 lg:grid-cols-4" : ""}`}>
          {group.listGroups.map((listGroup) => (
            <section key={listGroup.title} aria-label={listGroup.title}>
              <h3 className="font-semibold text-pine">{listGroup.title}</h3>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-ink-soft">
                {listGroup.items.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </section>
          ))}
        </div>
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
export function IntroOfferCard({ intro, headingLevel = "h3" }: { intro: IntroOffer; headingLevel?: "h2" | "h3" }) {
  const Heading = headingLevel;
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
      {intro.subtitle && <p className="mt-2 font-semibold text-rose-light">{intro.subtitle}</p>}
      {intro.rows.length > 0 && (
        <table className="price-table intro-offer-table mt-6">
          <caption className="sr-only">{intro.title}: hinnat</caption>
          <thead>
            <tr>
              <th scope="col">{intro.columns[0]}</th>
              <th scope="col">{intro.columns[1]}</th>
            </tr>
          </thead>
          <tbody>
            {intro.rows.map((row) => (
              <tr key={row.label}>
                <th scope="row">{row.label}</th>
                <td>{row.price}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {intro.text && <p className="mt-5 text-paper/85">{intro.text}</p>}
      {intro.cta && (
        <ButtonLink href={intro.cta.href} variant="light" className="mt-7 self-start">
          {intro.cta.label}
        </ButtonLink>
      )}
    </section>
  );
}

export function BookingContactCard({ booking, headingLevel = "h2" }: { booking: BookingCard; headingLevel?: "h2" | "h3" }) {
  const Heading = headingLevel;
  return (
    <section
      aria-labelledby="hinta-ajanvaraus"
      id="ajanvaraus-yhteydenotto"
      className="relative flex scroll-mt-28 flex-col overflow-hidden rounded-[1.75rem] border border-line bg-card p-6 shadow-[0_20px_44px_-34px_rgb(122_74_52/0.45)] min-[400px]:p-7 sm:p-9"
    >
      <span aria-hidden="true" className="bg-rose-gold absolute inset-x-0 top-0 h-1" />
      <Heading id="hinta-ajanvaraus" className="text-title">
        {booking.title}
      </Heading>
      {booking.subtitle && <p className="mt-2 font-semibold text-pine">{booking.subtitle}</p>}
      {booking.paragraphs.map((paragraph) => (
        <p key={paragraph} className="mt-4 text-ink-soft">
          {paragraph}
        </p>
      ))}
      <div className="mt-7 flex flex-col gap-3 sm:flex-row">
        <ButtonLink href="/ajanvaraus">{booking.bookingLabel}</ButtonLink>
        <ButtonLink href="/yhteystiedot" variant="secondary">
          {booking.contactLabel}
        </ButtonLink>
      </div>
    </section>
  );
}

/** "Preliminary price list" notice. */
export function PricingDisclaimer({ text, className = "" }: { text: string; className?: string }) {
  if (!text) return null;
  return (
    <p className={`rounded-2xl border border-rose/40 bg-rose-soft/60 px-5 py-4 text-sm text-ink ${className}`}>
      <strong className="font-semibold">Huomio: </strong>
      {text}
    </p>
  );
}
