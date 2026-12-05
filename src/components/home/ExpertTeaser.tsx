import Link from "next/link";
import { Crescent } from "@/components/brand/Crescent";
import { Arrow } from "@/components/ui/ButtonLink";
import { Photo } from "@/components/ui/Photo";
import type { ImageResolver } from "@/lib/cms/public";
import type { AboutContent } from "@/lib/cms/pages";

/**
 * Short expert introduction for the home page: photo, name, one-paragraph
 * teaser. The full credentials and introduction are on
 * /uradynamo. On phones the photo sits beside the name instead of above it.
 */
export function ExpertTeaser({
  heading,
  link,
  expert,
  img,
}: {
  heading: string;
  link: string;
  expert: AboutContent["expert"];
  img: ImageResolver;
}) {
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
          {expert.quote && <p className="script mt-6 text-[1.75rem] text-pine sm:text-[2rem]">{expert.quote}</p>}
          {link && (
            <Link href="/uradynamo" className="group mt-4 inline-flex min-h-11 items-center gap-2 font-semibold text-pine">
              <span className="link-underline">{link}</span>
              <Arrow className="group-hover:translate-x-1" />
            </Link>
          )}
        </div>
      </div>
    </section>
  );
}

