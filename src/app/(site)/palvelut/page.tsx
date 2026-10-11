import type { Metadata } from "next";
import { ServicesIndexView } from "@/components/views/ServicesIndexView";
import { loadServiceDirectory } from "@/lib/cms/source";
import { pageMetadata } from "@/lib/seo";

export const revalidate = 3600;

export async function generateMetadata(): Promise<Metadata> {
  const { page, img } = await loadServiceDirectory();
  return pageMetadata({ title: "Palvelut", description: page.lead, path: "/palvelut", seo: page.seo, img });
}

export default async function Page() {
  return <ServicesIndexView data={await loadServiceDirectory()} />;
}
