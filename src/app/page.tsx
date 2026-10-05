import { ExpertTeaser } from "@/components/home/ExpertTeaser";
import { Hero } from "@/components/home/Hero";
import { Idea } from "@/components/home/Idea";
import { ServiceAreas } from "@/components/home/ServiceAreas";
import { CtaBand } from "@/components/ui/CtaBand";
import { home } from "@/content/home";

export default function HomePage() {
  return (
    <>
      <Hero />
      <ServiceAreas />
      <Idea />
      <ExpertTeaser />
      <CtaBand primary={home.bookingCta} secondary={home.contactCta} />
    </>
  );
}
