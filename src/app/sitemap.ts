import type { MetadataRoute } from "next";
import { serviceAreas } from "@/content/services";
import { getSiteUrl } from "@/lib/site-url";

export default function sitemap(): MetadataRoute.Sitemap {
  const url = getSiteUrl();
  const pages: { path: string; priority: number }[] = [
    { path: "", priority: 1 },
    { path: "/palvelut", priority: 0.9 },
    ...serviceAreas.map((a) => ({ path: a.href, priority: 0.9 })),
    { path: "/hinnasto", priority: 0.8 },
    { path: "/uradynamo", priority: 0.7 },
    { path: "/ajanvaraus", priority: 0.8 },
    { path: "/yhteystiedot", priority: 0.7 },
    { path: "/tietosuoja", priority: 0.2 },
    { path: "/ajanvarausehdot", priority: 0.2 },
  ];
  return pages.map((p) => ({
    url: `${url}${p.path}`,
    changeFrequency: "monthly",
    priority: p.priority,
  }));
}
