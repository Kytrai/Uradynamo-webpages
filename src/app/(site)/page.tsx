import type { Metadata } from "next";
import { HomeView } from "@/components/views/HomeView";
import { loadHome, loadSettings } from "@/lib/cms/source";
import { pageMetadata } from "@/lib/seo";

// Regenerated on publish (revalidatePath); hourly as a safety net.
export const revalidate = 3600;

export async function generateMetadata(): Promise<Metadata> {
  const [{ home, img }, settings] = await Promise.all([loadHome(), loadSettings()]);
  return pageMetadata({ description: settings.brand.description, path: "/", seo: home.seo, img });
}

export default async function HomePage() {
  return <HomeView data={await loadHome()} />;
}
