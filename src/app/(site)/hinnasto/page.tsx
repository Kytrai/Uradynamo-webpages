import type { Metadata } from "next";
import { PricingView } from "@/components/views/PricingView";
import { loadPricing } from "@/lib/cms/source";
import { pageMetadata } from "@/lib/seo";

export const revalidate = 3600;

export async function generateMetadata(): Promise<Metadata> {
  const { pricing, img } = await loadPricing();
  return pageMetadata({ title: pricing.title, description: pricing.lead, path: "/hinnasto", seo: pricing.seo, img });
}

export default async function Page() {
  return <PricingView data={await loadPricing()} />;
}
