import { ExpertTeaser } from "@/components/home/ExpertTeaser";
import { Hero } from "@/components/home/Hero";
import { ServiceAreas } from "@/components/home/ServiceAreas";
import { CtaBand } from "@/components/ui/CtaBand";
import { GallerySection } from "@/components/ui/GallerySection";
import { VideoSection } from "@/components/ui/VideoSection";
import type { loadHome } from "@/lib/cms/source";

export function HomeView({ data }: { data: Awaited<ReturnType<typeof loadHome>> }) {
  // Short by design (mobile first): hero → four service areas → short expert
  // introduction → booking/contact. The longer "UraDynamo-ajatus" text lives
  // on /uradynamo and individual services on the area pages and /palvelut.
  const { home, about, areas, img, vid } = data;
  return (
    <>
      <Hero hero={home.hero} image={img(home.hero.image)} />
      <ServiceAreas heading={home.areasHeading} eyebrow={home.areasEyebrow} link={home.areasLink} areas={areas} img={img} />
      <ExpertTeaser heading={home.expertHeading} link={home.expertLink} expert={about.expert} img={img} />
      <GallerySection gallery={home.gallery} img={img} id="home-gallery" />
      <VideoSection videos={home.videos} img={img} vid={vid} id="home-videos" />
      <CtaBand
        primary={{ ...home.bookingCta, href: "/ajanvaraus" }}
        secondary={{ ...home.contactCta, href: "/yhteystiedot" }}
      />
    </>
  );
}
