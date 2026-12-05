import Link from "next/link";
import { Arrow, ButtonLink } from "@/components/ui/ButtonLink";
import { Photo } from "@/components/ui/Photo";
import { StatusBadge } from "@/components/ui/StatusBadge";
import type { loadServiceDirectory } from "@/lib/cms/source";
import { isListed, serviceAnchor } from "@/lib/services/status";

/**
 * Every service on one page, grouped by service area: the shortest route from
 * "what do you offer?" to the right service page, and a crawlable index of all
 * services for search engines (each links to its own anchor).
 */
export function ServicesIndexView({ data }: { data: Awaited<ReturnType<typeof loadServiceDirectory>> }) {
  const { page, areas, img } = data;
  return (
    <>
      <section aria-labelledby="page-title" className="container-site pb-10 pt-10 sm:pb-14 sm:pt-16 lg:pt-24">
        <p className="eyebrow animate-rise">{page.eyebrow}</p>
        <h1 id="page-title" className="animate-rise mt-5 max-w-4xl text-display [animation-delay:80ms]">
          {page.heading}
        </h1>
        {page.lead && <p className="animate-rise mt-6 max-w-2xl text-lead text-ink-soft [animation-delay:160ms]">{page.lead}</p>}
      </section>

      <div className="container-site pb-16 sm:pb-24">
        <ul className="grid gap-x-10 gap-y-12 md:grid-cols-2 lg:gap-x-16">
          {areas.map(({ slug, href, content: area }) => (
            <li key={slug} className="border-t border-line pt-6">
              <section aria-labelledby={`area-${slug}`}>
                <div className="flex items-center gap-4">
                  <Photo
                    image={img(area.image)}
                    sizes="5rem"
                    className="aspect-[4/5] w-16 shrink-0 rounded-t-full rounded-b-xl sm:w-20"
                  />
                  <div className="min-w-0">
                    <h2 id={`area-${slug}`} className="text-title">
                      <Link href={href} className="hover:text-pine">
                        {area.title}
                      </Link>
                    </h2>
                    <p className="mt-1 text-[0.9375rem] text-ink-soft">{area.summary}</p>
                  </div>
                </div>
                <ul className="mt-5 border-t border-line">
                  {area.items.filter(isListed).map((item, i) => (
                    <li key={`${item.title}-${i}`} className="border-b border-line">
                      <Link
                        href={`${href}#${serviceAnchor(item.title)}`}
                        className="group flex min-h-12 flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2.5"
                      >
                        <span className="font-medium text-ink group-hover:text-pine">{item.title}</span>
                        <span className="flex items-center gap-3">
                          <StatusBadge item={item} />
                          <Arrow className="text-rose group-hover:translate-x-1" />
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
                <Link href={href} className="group mt-4 inline-flex min-h-11 items-center gap-2 font-semibold text-pine">
                  <span className="link-underline">Lue lisää: {area.title}</span>
                  <Arrow className="group-hover:translate-x-1" />
                </Link>
              </section>
            </li>
          ))}
        </ul>

        {page.helpBox.text && (
          <div className="mt-14 flex flex-col gap-3 rounded-[1.5rem] border border-line bg-card p-6 sm:flex-row sm:items-center sm:justify-between sm:p-8">
            <p className="text-lead">{page.helpBox.text}</p>
            <div className="flex flex-col gap-3 sm:flex-row">
              <ButtonLink href="/ajanvaraus?palvelu=tutustumiskeskustelu">{page.helpBox.bookingLabel || "Varaa tutustumiskeskustelu"}</ButtonLink>
              <ButtonLink href="/yhteystiedot" variant="secondary">
                {page.helpBox.contactLabel || "Ota yhteyttä"}
              </ButtonLink>
            </div>
          </div>
        )}
      </div>
    </>
  );
}
