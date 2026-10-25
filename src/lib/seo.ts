import { CONTACT_EMAIL } from "@/lib/email-config";
import type { Metadata } from "next";
import { serviceAreas } from "@/content/services";
import { site } from "@/content/site";
import type { ImageResolver } from "./cms/public";
import type { ServiceContent, SettingsContent } from "./cms/pages";
import { getSiteUrl } from "./site-url";
import { isAvailable } from "./services/status";

type Seo = { title: string; description: string; ogImage: string };

/** Page metadata with canonical URL and Open Graph; CMS SEO fields override defaults. */
export function pageMetadata({
  title,
  description,
  path,
  seo,
  img,
}: {
  title?: string;
  description: string;
  path: string;
  seo?: Seo;
  img?: ImageResolver;
}): Metadata {
  const finalTitle = seo?.title || title;
  const finalDescription = seo?.description || description;
  const ogImage = seo?.ogImage && img ? img(seo.ogImage) : null;
  return {
    // Omit the key when empty: an explicit undefined would remove the default title.
    ...(finalTitle ? { title: finalTitle } : {}),
    description: finalDescription,
    alternates: { canonical: path },
    openGraph: {
      title: finalTitle ? `${finalTitle} | ${site.name}` : `${site.legalName} – ${site.tagline}`,
      description: finalDescription,
      url: path,
      siteName: site.name,
      locale: site.locale,
      type: "website",
      ...(ogImage?.src ? { images: [{ url: ogImage.src, width: ogImage.width, height: ogImage.height, alt: ogImage.alt }] } : {}),
    },
  };
}

export function organizationSchema(settings: SettingsContent) {
  const url = getSiteUrl();
  const { company } = settings;
  return {
    "@context": "https://schema.org",
    "@type": "ProfessionalService",
    "@id": `${url}/#organization`,
    name: site.legalName,
    alternateName: site.name,
    slogan: settings.brand.tagline,
    description: settings.brand.description,
    url,
    email: CONTACT_EMAIL,
    logo: `${url}/brand/uradynamo-mark.svg`,
    image: `${url}/opengraph-image`,
    areaServed: { "@type": "Country", name: site.areaServed },
    ...(company.businessId ? { vatID: `FI${company.businessId.replace("-", "")}` } : {}),
    ...(company.phone ? { telephone: company.phone } : {}),
    ...(company.street && company.city
      ? {
          address: {
            "@type": "PostalAddress",
            streetAddress: company.street,
            postalCode: company.postalCode,
            addressLocality: company.city,
            addressCountry: "FI",
          },
        }
      : {}),
    ...(settings.social.instagram ? { sameAs: [settings.social.instagram] } : {}),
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

export function serviceSchema(href: string, area: ServiceContent) {
  const url = getSiteUrl();
  return {
    "@context": "https://schema.org",
    "@type": "Service",
    name: area.title,
    description: area.seo.description || area.summary,
    url: `${url}${href}`,
    provider: { "@id": `${url}/#organization` },
    areaServed: { "@type": "Country", name: site.areaServed },
    hasOfferCatalog: {
      "@type": "OfferCatalog",
      name: area.title,
      // Only services that are actually offered: "coming" and hidden ones are
      // not announced to search engines as available services.
      itemListElement: area.items.filter(isAvailable).map((i) => ({
        "@type": "Offer",
        itemOffered: { "@type": "Service", name: i.title, description: i.text },
      })),
    },
  };
}
