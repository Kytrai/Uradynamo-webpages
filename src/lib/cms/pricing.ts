import { pricing, priceGroups, type PriceGroup, type PriceRow } from "@/content/pricing";
import { serviceAreas } from "@/content/services";
import type { ContentOf, Fields } from "./fields";

/**
 * Hinnasto (/hinnasto) as an editable page. The texts and prices in
 * src/content/pricing.ts are the defaults until something is published.
 * The same content fills the price boxes on the service area pages.
 */

const priceRowFields = {
  type: "list",
  label: "Hintarivit",
  itemLabel: "Hintarivi",
  max: 30,
  fields: {
    label: { type: "text", label: "Palvelu tai kesto", max: 120 },
    price: { type: "text", label: "Hinta", help: "Esim. 65 € tai 135 € / pari", max: 40 },
  },
} as const satisfies Fields[string];

const paragraphsHelp = "Tyhjä rivi aloittaa uuden kappaleen.";

export const pricingFields = {
  title: { type: "text", label: "Sivun otsikko", max: 80 },
  lead: { type: "textarea", label: "Ingressi", max: 300, rows: 2 },
  overview: { type: "textarea", label: "Esittelyteksti", help: paragraphsHelp, max: 1500, rows: 4 },
  groups: {
    type: "list",
    label: "Hinnaston osiot",
    itemLabel: "Osio",
    help: "Osiot näkyvät hinnastossa tässä järjestyksessä. Jätä tarpeettomat kentät tyhjiksi.",
    max: 20,
    fields: {
      title: { type: "text", label: "Otsikko", max: 100 },
      subtitle: { type: "text", label: "Alaotsikko", max: 160 },
      intro: { type: "textarea", label: "Esittelyteksti", help: paragraphsHelp, max: 1500, rows: 3 },
      area: {
        type: "select",
        label: "Näytä myös palvelusivulla",
        help: "Osio näkyy hinnaston lisäksi valitun palvelualueen sivulla.",
        options: [{ value: "", label: "Vain hinnastossa" }, ...serviceAreas.map((a) => ({ value: a.slug, label: a.title }))],
        default: "",
      },
      columnLabel: { type: "text", label: "Hintataulukon vasemman sarakkeen otsikko", help: "Esim. Kesto tai Palvelu", max: 40 },
      priceLabel: { type: "text", label: "Hintasarakkeen otsikko", help: "Esim. Hinta", max: 40 },
      rows: priceRowFields,
      details: {
        type: "list",
        label: "Lisätiedot hintojen alla",
        itemLabel: "Lisätieto",
        max: 10,
        fields: {
          title: { type: "text", label: "Otsikko", max: 120 },
          text: { type: "textarea", label: "Teksti", max: 600, rows: 2 },
        },
      },
      listGroups: {
        type: "list",
        label: "Palvelulistat",
        itemLabel: "Palvelulista",
        help: "Luettelo palveluista ilman hintoja (esim. yrityspalvelut).",
        max: 8,
        fields: {
          title: { type: "text", label: "Otsikko", max: 120 },
          items: { type: "stringList", label: "Palvelut", itemLabel: "Palvelu", max: 20 },
        },
      },
      notes: { type: "stringList", label: "Huomautukset", itemLabel: "Huomautus", max: 10 },
      statusLabel: {
        type: "text",
        label: "Korostettu merkintä",
        help: "Esim. Tulossa kesällä 2027 tai Hinta sopimuksen mukaan. Tyhjä = ei merkintää.",
        max: 80,
      },
      statusText: { type: "textarea", label: "Merkinnän teksti", max: 400, rows: 2 },
      ctaLabel: { type: "text", label: "Linkin teksti", help: "Esim. Pyydä tarjous. Tyhjä = ei linkkiä.", max: 40 },
      ctaHref: { type: "text", label: "Linkin osoite", help: "Sivuston sisäinen polku (esim. /yhteystiedot) tai https://-osoite.", format: "link", max: 200 },
    },
  },
  intro: {
    type: "group",
    label: "Maksuton tutustumiskeskustelu (vihreä kortti)",
    help: "Näkyy hinnastossa ja palvelusivujen hintaosiossa.",
    fields: {
      title: { type: "text", label: "Otsikko", max: 100 },
      subtitle: { type: "text", label: "Alaotsikko", max: 120 },
      columnLabel: { type: "text", label: "Taulukon vasemman sarakkeen otsikko", max: 40 },
      priceLabel: { type: "text", label: "Hintasarakkeen otsikko", max: 40 },
      rows: priceRowFields,
      text: { type: "textarea", label: "Teksti", max: 600, rows: 3 },
      ctaLabel: { type: "text", label: "Painikkeen teksti", max: 40 },
      ctaHref: { type: "text", label: "Painikkeen linkki", format: "link", max: 200 },
    },
  },
  booking: {
    type: "group",
    label: "Ajanvaraus ja yhteydenotto -kortti",
    fields: {
      title: { type: "text", label: "Otsikko", max: 100 },
      subtitle: { type: "text", label: "Alaotsikko", max: 120 },
      text: { type: "textarea", label: "Teksti", help: paragraphsHelp, max: 1000, rows: 3 },
      bookingLabel: { type: "text", label: "Ajanvarauspainikkeen teksti", max: 40 },
      contactLabel: { type: "text", label: "Yhteydenottopainikkeen teksti", max: 40 },
    },
  },
  serviceSection: {
    type: "group",
    label: "Hintaosio palvelusivuilla",
    help: "Otsikot palvelusivujen hintaosiossa (osiot valitaan kohdasta Näytä myös palvelusivulla).",
    fields: {
      eyebrow: { type: "text", label: "Pieni yläotsikko", max: 60 },
      heading: { type: "text", label: "Otsikko", max: 80 },
      link: { type: "text", label: "Linkki koko hinnastoon", help: "Tyhjä = ei linkkiä.", max: 60 },
    },
  },
  disclaimer: {
    type: "textarea",
    label: "Huomautus hinnaston lopussa",
    help: "Esim. alustavan hinnaston huomautus. Tyhjä = ei huomautusta.",
    max: 400,
    rows: 2,
  },
  seo: {
    type: "group",
    label: "Hakukoneasetukset",
    help: "Miltä sivu näyttää Googlessa ja kun linkki jaetaan somessa. Tyhjä kenttä = oletus.",
    advanced: true,
    fields: {
      title: { type: "text", label: "Otsikko hakutuloksissa", max: 70 },
      description: { type: "textarea", label: "Kuvaus hakutuloksissa", max: 170, rows: 3 },
      ogImage: { type: "image", label: "Jakokuva (somessa näkyvä kuva)" },
    },
  },
} as const satisfies Fields;

export type PricingContent = ContentOf<typeof pricingFields>;

const joinParagraphs = (paragraphs: readonly string[]) => paragraphs.join("\n\n");
const rowsOf = (rows: readonly PriceRow[] = []) => rows.map((r) => ({ label: r.label, price: r.price }));

export const pricingDefaults: PricingContent = {
  title: pricing.title,
  lead: pricing.lead,
  overview: joinParagraphs(pricing.overview),
  groups: priceGroups.map((g) => ({
    title: g.title,
    subtitle: g.subtitle ?? "",
    intro: g.intro ?? "",
    area: (g.areas[0] ?? "") as PricingContent["groups"][number]["area"],
    columnLabel: g.columns?.[0] ?? "",
    priceLabel: g.columns?.[1] ?? "",
    rows: rowsOf(g.rows),
    details: (g.details ?? []).map((d) => ({ title: d.title, text: d.text })),
    listGroups: (g.listGroups ?? []).map((l) => ({ title: l.title, items: [...l.items] })),
    notes: [...(g.notes ?? [])],
    statusLabel: g.status?.label ?? "",
    statusText: g.status?.text ?? "",
    ctaLabel: g.cta?.label ?? "",
    ctaHref: g.cta?.href ?? "",
  })),
  intro: {
    title: pricing.intro.title,
    subtitle: pricing.intro.subtitle,
    columnLabel: pricing.intro.columns[0],
    priceLabel: pricing.intro.columns[1],
    rows: rowsOf(pricing.intro.rows),
    text: pricing.intro.text,
    ctaLabel: pricing.intro.cta.label,
    ctaHref: pricing.intro.cta.href,
  },
  booking: {
    title: pricing.booking.title,
    subtitle: pricing.booking.subtitle,
    text: joinParagraphs(pricing.booking.paragraphs),
    bookingLabel: pricing.booking.bookingCta.label,
    contactLabel: pricing.booking.contactCta.label,
  },
  serviceSection: { eyebrow: "Hinnasto", heading: "Hinnat", link: "Koko hinnasto" },
  disclaimer: pricing.disclaimer,
  seo: {
    title: "",
    description:
      "UraDynamon palvelut ja alustava hinnasto: hieronta, valmennus, kuntosaliohjelmat, fysioterapia, hyvinvointiohjaus ja yrityspalvelut.",
    ogImage: "",
  },
};

export type IntroOffer = {
  title: string;
  subtitle: string;
  columns: [string, string];
  rows: PriceRow[];
  text: string;
  cta: { label: string; href: string } | null;
};
export type BookingCard = { title: string; subtitle: string; paragraphs: string[]; bookingLabel: string; contactLabel: string };

/** The price list as the public components render it. */
export type PricingData = {
  title: string;
  lead: string;
  overview: string[];
  groups: PriceGroup[];
  intro: IntroOffer;
  booking: BookingCard;
  serviceSection: { eyebrow: string; heading: string; link: string };
  disclaimer: string;
  seo: PricingContent["seo"];
};

export const paragraphs = (text: string) =>
  text
    .split(/\n\s*\n/)
    .map((t) => t.trim())
    .filter(Boolean);

/** URL-safe anchor from a title ("Hieronta ja urheiluhieronta" → "hieronta-ja-urheiluhieronta"). */
export function anchorOf(title: string) {
  return (
    title
      .toLowerCase()
      .replace(/[äå]/g, "a")
      .replace(/ö/g, "o")
      .normalize("NFKD")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || "osio"
  );
}

const columns = (left: string, right: string): [string, string] => [left || "Palvelu", right || "Hinta"];

export function toPricingData(c: PricingContent): PricingData {
  const used = new Set<string>();
  const groups: PriceGroup[] = c.groups
    .filter((g) => g.title)
    .map((g) => {
      let id = anchorOf(g.title);
      for (let n = 2; used.has(id); n++) id = `${anchorOf(g.title)}-${n}`;
      used.add(id);
      const rows = g.rows.filter((r) => r.label || r.price);
      const details = g.details.filter((d) => d.title || d.text);
      const listGroups = g.listGroups.filter((l) => l.title || l.items.length);
      const notes = g.notes.filter(Boolean);
      return {
        id,
        title: g.title,
        subtitle: g.subtitle || undefined,
        intro: g.intro || undefined,
        details: details.length ? details : undefined,
        listGroups: listGroups.length ? listGroups : undefined,
        columns: rows.length ? columns(g.columnLabel, g.priceLabel) : undefined,
        rows: rows.length ? rows : undefined,
        notes: notes.length ? notes : undefined,
        status: g.statusLabel ? { label: g.statusLabel, text: g.statusText } : undefined,
        cta: g.ctaLabel && g.ctaHref ? { label: g.ctaLabel, href: g.ctaHref } : undefined,
        areas: g.area ? [g.area] : [],
      };
    });
  return {
    title: c.title,
    lead: c.lead,
    overview: paragraphs(c.overview),
    groups,
    intro: {
      title: c.intro.title,
      subtitle: c.intro.subtitle,
      columns: columns(c.intro.columnLabel, c.intro.priceLabel),
      rows: c.intro.rows.filter((r) => r.label || r.price),
      text: c.intro.text,
      cta: c.intro.ctaLabel && c.intro.ctaHref ? { label: c.intro.ctaLabel, href: c.intro.ctaHref } : null,
    },
    booking: {
      title: c.booking.title,
      subtitle: c.booking.subtitle,
      paragraphs: paragraphs(c.booking.text),
      bookingLabel: c.booking.bookingLabel || "Varaa aika",
      contactLabel: c.booking.contactLabel || "Ota yhteyttä",
    },
    serviceSection: { eyebrow: c.serviceSection.eyebrow, heading: c.serviceSection.heading || "Hinnat", link: c.serviceSection.link },
    disclaimer: c.disclaimer,
    seo: c.seo,
  };
}

export const pricingForArea = (data: PricingData, slug: string) => data.groups.filter((g) => g.areas.includes(slug));
