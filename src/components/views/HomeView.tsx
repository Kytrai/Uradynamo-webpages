import { ExpertTeaser } from "@/components/home/ExpertTeaser";
import { Hero } from "@/components/home/Hero";
import { Idea } from "@/components/home/Idea";
import { ServiceAreas } from "@/components/home/ServiceAreas";
import { CtaBand } from "@/components/ui/CtaBand";
import { GallerySection } from "@/components/ui/GallerySection";
import { VideoSection } from "@/components/ui/VideoSection";
import type { loadHome } from "@/lib/cms/source";

export function HomeView({ data }: { data: Awaited<ReturnType<typeof loadHome>> }) {
  const { home, about, areas, img, vid } = data;
  return (
    <>
      <Hero hero={home.hero} image={img(home.hero.image)} areas={areas} />
      <ServiceAreas heading={home.areasHeading} areas={areas} img={img} />
      <Idea idea={home.idea} image={img(home.idea.image)} />
      <ExpertTeaser heading={home.expertHeading} expert={about.expert} img={img} />
      <GallerySection gallery={home.gallery} img={img} id="home-gallery" />
      <VideoSection videos={home.videos} img={img} vid={vid} id="home-videos" />
      <CtaBand
        primary={{ ...home.bookingCta, href: "/ajanvaraus" }}
        secondary={{ ...home.contactCta, href: "/yhteystiedot" }}
      />
    </>
  );
}
