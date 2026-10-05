import { ExpertTeaser } from "@/components/home/ExpertTeaser";
import { Hero } from "@/components/home/Hero";
import { Idea } from "@/components/home/Idea";
import { ServiceAreas } from "@/components/home/ServiceAreas";
import { CtaBand } from "@/components/ui/CtaBand";
import type { loadHome } from "@/lib/cms/source";

export function HomeView({ data }: { data: Awaited<ReturnType<typeof loadHome>> }) {
  const { home, about, areas, img } = data;
  return (
    <>
      <Hero hero={home.hero} image={img(home.hero.image)} areas={areas} />
      <ServiceAreas heading={home.areasHeading} areas={areas} img={img} />
      <Idea idea={home.idea} image={img(home.idea.image)} />
      <ExpertTeaser heading={home.expertHeading} expert={about.expert} img={img} />
      <CtaBand
        primary={{ ...home.bookingCta, href: "/ajanvaraus" }}
        secondary={{ ...home.contactCta, href: "/yhteystiedot" }}
      />
    </>
  );
}
