import { Photo } from "@/components/ui/Photo";
import { RichText } from "@/components/ui/RichText";
import type { SiteImage } from "@/content/images";
import type { HomeContent } from "@/lib/cms/pages";

export function Idea({ idea, image }: { idea: HomeContent["idea"]; image: SiteImage }) {
  return (
    <section aria-labelledby="idea-title" className="bg-pine text-paper">
      <div className="container-site grid gap-12 py-20 sm:py-28 lg:grid-cols-12 lg:items-center lg:gap-16 lg:py-32">
        <div className="lg:col-span-6">
          <p className="eyebrow text-rose-light">{idea.eyebrow}</p>
          <h2 id="idea-title" className="mt-5 text-headline text-paper">
            {idea.heading}
          </h2>
          <RichText html={idea.body} className="mt-8 max-w-xl text-lead text-paper/85 [&_a]:text-paper" />
        </div>
        <div className="lg:col-span-6">
          <Photo
            image={image}
            sizes="(min-width: 1024px) 45vw, 100vw"
            className="aspect-[4/3] rounded-[1.5rem]"
          />
        </div>
      </div>
    </section>
  );
}
