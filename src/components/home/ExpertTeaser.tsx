import Link from "next/link";
import { Crescent } from "@/components/brand/Crescent";
import { Arrow } from "@/components/ui/ButtonLink";
import { Photo } from "@/components/ui/Photo";
import type { ImageResolver } from "@/lib/cms/public";
import type { AboutContent } from "@/lib/cms/pages";

/**
 * Short expert introduction for the home page: photo, name, one-paragraph
 * teaser and the credentials as one line. The full introduction is on
 * /uradynamo. On phones the photo sits beside the name instead of above it.
 */
export function ExpertTeaser({
  heading,
  expert,
  img,
}: {
  heading: string;
  expert: AboutContent["expert"];
  img: ImageResolver;
}) {
  const credentials = expert.credentials.map((c) => c.value).filter(Boolean);
  return (
    <section aria-labelledby="expert-title" className="overflow-hidden border-t border-line py-12 sm:py-20 lg:py-28">
      <div className="container-site grid grid-cols-[6.5rem_1fr] items-center gap-x-5 gap-y-6 sm:grid-cols-[10rem_1fr] sm:gap-x-10 lg:grid-cols-12 lg:gap-x-16 lg:gap-y-0">
        <div className="relative w-full lg:col-span-4 lg:row-span-2 lg:mx-auto lg:max-w-xs">
          <Crescent className="pointer-events-none absolute -left-6 -top-5 w-[85%] -scale-x-100 lg:-left-12 lg:-top-10" />
          <Photo
            image={img(expert.activeImage)}
            sizes="(min-width: 1024px) 20rem, 10rem"
            className="relative aspect-[4/5] rounded-t-[10rem] rounded-b-[1.25rem]"
          />
        </div>
        <div className="lg:col-span-8 lg:self-end">
          <p className="eyebrow">{heading}</p>
          <h2 id="expert-title" className="mt-3 text-headline sm:mt-5">
            {expert.name || "Yksi asiantuntija, laaja näkökulma."}
          </h2>
        </div>
        <div className="col-span-2 lg:col-span-8 lg:col-start-5 lg:self-start">
          <p className="max-w-xl text-lead text-ink-soft lg:mt-6">{expert.teaser}</p>
          {credentials.length > 0 && (
            <p className="mt-5 max-w-2xl border-l-2 border-rose pl-4 text-[0.9375rem] leading-relaxed text-ink">
              {credentials.join(" · ")}
            </p>
          )}
          {expert.quote && <p className="script mt-6 text-[1.75rem] text-pine sm:text-[2rem]">{expert.quote}</p>}
          <Link href="/uradynamo" className="group mt-4 inline-flex min-h-11 items-center gap-2 font-semibold text-pine">
            <span className="link-underline">Lue lisää UraDynamosta</span>
            <Arrow className="group-hover:translate-x-1" />
          </Link>
        </div>
      </div>
    </section>
  );
}

