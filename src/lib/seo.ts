import type { Metadata } from "next";
import { serviceAreas } from "@/content/services";
import { site } from "@/content/site";
import { getSiteUrl } from "./site-url";

/** Per-page metadata with canonical URL and Open Graph defaults. */
export function pageMetadata({
  title,
  description,
  path,
}: {
  title?: string;
  description: string;
  path: string;
}): Metadata {
  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: {
      title: title ? `${title} | ${site.name}` : `${site.legalName} – ${site.tagline}`,
      description,
      url: path,
      siteName: site.name,
      locale: site.locale,
      type: "website",
    },
  };
}

export function organizationSchema() {
  const url = getSiteUrl();
  return {
    "@context": "https://schema.org",
    "@type": "ProfessionalService",
    "@id": `${url}/#organization`,
    name: site.legalName,
    alternateName: site.name,
    slogan: site.tagline,
    description: site.shortDescription,
    url,
    logo: `${url}/icon.svg`,
    image: `${url}/opengraph-image`,
    areaServed: { "@type": "Country", name: site.areaServed },
    ...(site.businessId ? { vatID: `FI${site.businessId.replace("-", "")}` } : {}),
    ...(site.address
      ? {
          address: {
            "@type": "PostalAddress",
            streetAddress: site.address.street,
            postalCode: site.address.postalCode,
            addressLocality: site.address.city,
            addressCountry: "FI",
          },
        }
      : {}),
    ...(site.social.instagram ? { sameAs: [site.social.instagram] } : {}),
    hasOfferCatalog: {
      "@type": "OfferCatalog",
      name: "Palvelut",
      itemListElement: serviceAreas.map((a) => ({
        "@type": "Offer",
        itemOffered: { "@type": "Service", name: a.title, url: `${url}${a.href}` },
      })),
    },
  };
}

export function serviceSchema(area: (typeof serviceAreas)[number]) {
  const url = getSiteUrl();
  return {
    "@context": "https://schema.org",
    "@type": "Service",
    name: area.title,
    description: area.meta.description,
    url: `${url}${area.href}`,
    provider: { "@id": `${url}/#organization` },
    areaServed: { "@type": "Country", name: site.areaServed },
    hasOfferCatalog: {
      "@type": "OfferCatalog",
      name: area.title,
      itemListElement: area.items.map((i) => ({
        "@type": "Offer",
        itemOffered: { "@type": "Service", name: i.title, description: i.text },
      })),
    },
  };
}
