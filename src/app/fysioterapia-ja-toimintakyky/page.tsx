import { ServicePage } from "@/components/service/ServicePage";
import { getServiceArea } from "@/content/services";
import { pageMetadata } from "@/lib/seo";

const area = getServiceArea("fysioterapia-ja-toimintakyky");

export const metadata = pageMetadata({
  title: area.meta.title,
  description: area.meta.description,
  path: area.href,
});

export default function Page() {
  return <ServicePage area={area} />;
}
