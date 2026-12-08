/**
 * Site-wide settings: company details, contact info, social links and navigation.
 *
 * Fields set to `null` are not yet known. They are hidden on the site until
 * filled in — see docs/CONTENT.md for the list of details still to confirm.
 */
export const site = {
  name: "UraDynamo",
  legalName: "UraDynamo Oy",
  tagline: "Osaamista, hyvinvointia ja suuntaa tulevaisuuteen.",
  /** Brand motto from the logo artwork. */
  motto: "Liikettä • osaamista • tulevaisuutta",
  /** Handwritten signature line used in the brand artwork. */
  signature: "Enemmän mahdollisuuksia sinulle.",
  shortDescription:
    "UraDynamo yhdistää ohjauksen, opetuksen, fysioterapian ja hyvinvointivalmennuksen. Autamme ihmisiä ja organisaatioita eteenpäin.",
  locale: "fi_FI",
  language: "fi",

  /** Y-tunnus, e.g. "1234567-8". Shown in the footer and privacy notice when set. */
  businessId: null as string | null,
  /** Postal/visiting address. Shown in the privacy notice and schema when set. */
  address: null as null | {
    street: string;
    postalCode: string;
    city: string;
  },
  /** Area where services are offered (used in structured data). */
  areaServed: "Suomi",

  contact: {
    /**
     * Public email address. Intentionally not shown on the site (the contact
     * form is the primary channel); set it here if that changes.
     */
    publicEmail: null as string | null,
    /** Public phone number, e.g. "+358 40 123 4567". Hidden when null. */
    publicPhone: null as string | null,
    /** Address for privacy (GDPR) requests. Falls back to the contact form. */
    privacyEmail: null as string | null,
  },

  social: {
    /** Full Instagram profile URL. Hidden when null. */
    instagram: "https://www.instagram.com/uradynamo/" as string | null,
  },
} as const;

export type NavLink = { href: string; label: string };

export const serviceNav: NavLink[] = [
  { href: "/ura-ja-osaaminen", label: "Ura & osaaminen" },
  { href: "/opetus-ja-koulutus", label: "Opetus & koulutus" },
  { href: "/fysioterapia-ja-toimintakyky", label: "Fysioterapia & toimintakyky" },
  { href: "/liike-ja-hyvinvointi", label: "Liike & hyvinvointi" },
];

export const mainNav: NavLink[] = [
  { href: "/uradynamo", label: "UraDynamo" },
  { href: "/hinnasto", label: "Hinnasto" },
  { href: "/ajanvaraus", label: "Ajanvaraus" },
  { href: "/yhteystiedot", label: "Yhteystiedot" },
];

/**
 * Header links after the services dropdown. Booking is deliberately absent:
 * the header's "Varaa aika" button is its single booking entry point.
 */
export const headerNav: NavLink[] = mainNav.filter((l) => l.href !== "/ajanvaraus");

export const legalNav: NavLink[] = [
  { href: "/tietosuoja", label: "Tietosuoja ja tietoturva" },
  { href: "/ajanvarausehdot", label: "Ajanvarausehdot" },
];
