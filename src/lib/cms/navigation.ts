import { mainNav, serviceNav, type NavLink } from "@/content/site";
import type { ContentOf, Fields } from "./fields";

/**
 * Link names in the header menu and footer, edited under Asetukset. The link
 * targets are the site's fixed pages and stay in code; legal links stay in
 * code with the legal pages.
 */
export const navigationFields = {
  type: "group",
  label: "Valikot ja alatunniste",
  help: "Linkkien nimet ylävalikossa, mobiilivalikossa ja alatunnisteessa. Linkkien osoitteet ovat kiinteät. Tyhjä kenttä = oletusnimi.",
  fields: {
    services: { type: "text", label: "Palvelut-valikon nimi", max: 30 },
    allServices: { type: "text", label: "Linkki palveluiden yleissivulle", max: 40 },
    book: { type: "text", label: "Varaa aika -painike", max: 30 },
    uraJaOsaaminen: { type: "text", label: "Ura & osaaminen", max: 40 },
    opetusJaKoulutus: { type: "text", label: "Opetus & koulutus", max: 40 },
    fysioterapiaJaToimintakyky: { type: "text", label: "Fysioterapia & toimintakyky", max: 40 },
    liikeJaHyvinvointi: { type: "text", label: "Liike & hyvinvointi", max: 40 },
    uradynamo: { type: "text", label: "UraDynamo-sivu", max: 30 },
    hinnasto: { type: "text", label: "Hinnasto", max: 30 },
    ajanvaraus: { type: "text", label: "Ajanvaraus (alatunnisteessa)", max: 30 },
    yhteystiedot: { type: "text", label: "Yhteystiedot", max: 30 },
    footerServices: { type: "text", label: "Alatunniste: palveluiden otsikko", max: 30 },
    footerSite: { type: "text", label: "Alatunniste: sivuston linkkien otsikko", max: 30 },
    footerContact: { type: "text", label: "Alatunniste: yhteystietojen otsikko", max: 30 },
    footerContactLink: { type: "text", label: "Alatunniste: yhteydenottolinkki", max: 40 },
  },
} as const satisfies Fields[string];

export type NavigationContent = ContentOf<typeof navigationFields.fields>;

/** href → field: the fixed pages whose link names are editable. */
const linkFields = {
  "/ura-ja-osaaminen": "uraJaOsaaminen",
  "/opetus-ja-koulutus": "opetusJaKoulutus",
  "/fysioterapia-ja-toimintakyky": "fysioterapiaJaToimintakyky",
  "/liike-ja-hyvinvointi": "liikeJaHyvinvointi",
  "/uradynamo": "uradynamo",
  "/hinnasto": "hinnasto",
  "/ajanvaraus": "ajanvaraus",
  "/yhteystiedot": "yhteystiedot",
} as const satisfies Record<string, keyof NavigationContent>;

const labelOf = (href: string) =>
  [...serviceNav, ...mainNav].find((l) => l.href === href)!.label;

export const navigationDefaults: NavigationContent = {
  services: "Palvelut",
  allServices: "Kaikki palvelut",
  book: "Varaa aika",
  ...(Object.fromEntries(
    Object.entries(linkFields).map(([href, field]) => [field, labelOf(href)]),
  ) as Record<(typeof linkFields)[keyof typeof linkFields], string>),
  footerServices: "Palvelut",
  footerSite: "UraDynamo",
  footerContact: "Yhteys",
  footerContactLink: "Ota yhteyttä",
};

export type SiteNavigation = {
  serviceNav: NavLink[];
  mainNav: NavLink[];
  /** Header links after the services menu; booking is the header button instead. */
  headerNav: NavLink[];
  labels: {
    services: string;
    allServices: string;
    book: string;
    footerServices: string;
    footerSite: string;
    footerContact: string;
    footerContactLink: string;
  };
};

/** Menus with the edited names; an empty or missing name shows the default. */
export function siteNavigation(c: Partial<NavigationContent> | undefined): SiteNavigation {
  const name = (field: keyof NavigationContent) => c?.[field]?.trim() || navigationDefaults[field];
  const named = (links: NavLink[]) =>
    links.map((l) => ({
      href: l.href,
      label: l.href in linkFields ? name(linkFields[l.href as keyof typeof linkFields]) : l.label,
    }));
  const main = named(mainNav);
  return {
    serviceNav: named(serviceNav),
    mainNav: main,
    headerNav: main.filter((l) => l.href !== "/ajanvaraus"),
    labels: {
      services: name("services"),
      allServices: name("allServices"),
      book: name("book"),
      footerServices: name("footerServices"),
      footerSite: name("footerSite"),
      footerContact: name("footerContact"),
      footerContactLink: name("footerContactLink"),
    },
  };
}
