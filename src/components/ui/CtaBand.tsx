import { ButtonLink } from "./ButtonLink";

type Cta = { heading: string; text: string; label: string; href: string };

/** Closing call-to-action band: a primary action and an optional secondary one. */
export function CtaBand({ primary, secondary, id = "cta" }: { primary: Cta; secondary?: Cta; id?: string }) {
  return (
    <section aria-labelledby={`${id}-title`} className="container-site pb-20 sm:pb-28">
      <div className="relative grid overflow-hidden rounded-[2rem] bg-pine text-paper lg:grid-cols-12">
        <div className="p-6 min-[400px]:p-8 sm:p-12 lg:col-span-7 lg:p-16">
          <h2 id={`${id}-title`} className="text-headline text-paper">
            {primary.heading}
          </h2>
          <p className="mt-5 max-w-lg text-lead text-paper/80">{primary.text}</p>
          <ButtonLink href={primary.href} variant="light" className="mt-9">
            {primary.label}
          </ButtonLink>
        </div>
        {secondary && (
          <div className="border-t border-paper/15 p-6 min-[400px]:p-8 sm:p-12 lg:col-span-5 lg:border-l lg:border-t-0 lg:p-16">
            <h3 className="text-title text-paper">{secondary.heading}</h3>
            <p className="mt-4 text-paper/80">{secondary.text}</p>
            <ButtonLink href={secondary.href} variant="ghost-light" className="mt-8">
              {secondary.label}
            </ButtonLink>
          </div>
        )}
      </div>
    </section>
  );
}
