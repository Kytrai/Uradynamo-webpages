import type { Metadata } from "next";
import { AboutView } from "@/components/views/AboutView";
import { loadAbout } from "@/lib/cms/source";
import { pageMetadata } from "@/lib/seo";

export const revalidate = 3600;

export async function generateMetadata(): Promise<Metadata> {
  const { about, img } = await loadAbout();
  return pageMetadata({ title: "UraDynamo", description: about.expert.teaser, path: "/uradynamo", seo: about.seo, img });
}

export default async function AboutPage() {
  return <AboutView data={await loadAbout()} />;
}
