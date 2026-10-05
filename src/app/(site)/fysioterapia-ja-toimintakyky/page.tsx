import type { Metadata } from "next";
import { ServiceView } from "@/components/views/ServiceView";
import { loadService } from "@/lib/cms/source";
import { pageMetadata } from "@/lib/seo";

export const revalidate = 3600;

export async function generateMetadata(): Promise<Metadata> {
  const { content, area, img } = await loadService("fysioterapia-ja-toimintakyky");
  return pageMetadata({ title: content.title, description: content.summary, path: area.href, seo: content.seo, img });
}

export default async function Page() {
  return <ServiceView data={await loadService("fysioterapia-ja-toimintakyky")} />;
}
