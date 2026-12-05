import { about, expert } from "@/content/about";
import { home } from "@/content/home";
import { serviceAreas, type ServiceArea } from "@/content/services";
import { site } from "@/content/site";
import { BOOKING_LINKS, SERVICE_STATUSES } from "@/lib/services/status";
import type { ContentOf, Fields } from "./fields";
import { bookingPageDefaults, bookingPageFields } from "./booking-page";
import { emailDefaults, emailFields } from "./emails";
import { navigationDefaults, navigationFields } from "./navigation";
import { pricingDefaults, pricingFields } from "./pricing";

/**
 * Editable pages. The texts in src/content/* are the defaults: they are shown
 * until something is published from the admin panel, and they are the safety
 * net if stored content is ever invalid.
 */

const p = (...paragraphs: string[]) => paragraphs.map((t) => `<p>${t}</p>`).join("");

const seoFields = {
  type: "group",
  label: "Hakukoneasetukset",
  help: "Miltä sivu näyttää Googlessa ja kun linkki jaetaan somessa. Tyhjä kenttä = oletus.",
  advanced: true,
  fields: {
    title: { type: "text", label: "Otsikko hakutuloksissa", max: 70 },
    description: { type: "textarea", label: "Kuvaus hakutuloksissa", max: 170, rows: 3 },
    ogImage: { type: "image", label: "Jakokuva (somessa näkyvä kuva)" },
  },
} as const satisfies Fields[string];

const galleryFields = (where: string) =>
  ({
    type: "group",
    label: "Kuvagalleria",
    help: `Lisää halutessasi kuvia, jotka näytetään ${where}. Kun galleriassa ei ole kuvia, osio ei näy sivulla.`,
    fields: {
      heading: { type: "text", label: "Gallerian otsikko", max: 80 },
      images: { type: "gallery", label: "Kuvat", max: 24 },
    },
  }) as const satisfies Fields[string];

const emptyGallery = { heading: "Kuvia", images: [] as { image: string; caption: string }[] };

const videoFields = () =>
  ({
    type: "group",
    label: "Videot",
    help: "Lisää halutessasi videoita, jotka näytetään kuvagallerian jälkeen. Kun videoita ei ole, osio ei näy sivulla.",
    fields: {
      heading: { type: "text", label: "Video-osion otsikko", max: 80 },
      items: { type: "videos", label: "Videot", max: 6 },
    },
  }) as const satisfies Fields[string];

const emptyVideos = { heading: "Videot", items: [] as { video: string; title: string; poster: string }[] };

const ctaFields = (label: string) =>
  ({
    type: "group",
    label,
    fields: {
      heading: { type: "text", label: "Otsikko", max: 120 },
      text: { type: "textarea", label: "Teksti", max: 400, rows: 2 },
      label: { type: "text", label: "Painikkeen teksti", max: 40 },
    },
  }) as const satisfies Fields[string];

// ---------------------------------------------------------------------------
// Etusivu
// ---------------------------------------------------------------------------
export const homeFields = {
  hero: {
    type: "group",
    label: "Yläosa",
    fields: {
      eyebrow: {
        type: "text",
        label: "Iskulause otsikon alla",
        help: "Erota osat pisteellä (•), esim. Liikettä • osaamista • tulevaisuutta. Näkyy myös logossa.",
        max: 80,
      },
      title: { type: "text", label: "Pääotsikko", max: 120 },
      titleAccent: {
        type: "text",
        label: "Otsikon korostettu loppuosa",
        help: "Näkyy kursiivilla otsikon perässä. Voit jättää tyhjäksi.",
        max: 80,
      },
      lead: { type: "textarea", label: "Alaotsikko", max: 300, rows: 3 },
      primaryCta: { type: "text", label: "Painike: palvelut", max: 40 },
      secondaryCta: { type: "text", label: "Painike: ajanvaraus", max: 40 },
      signature: { type: "text", label: "Käsinkirjoitettu rivi", max: 80 },
      image: { type: "image", label: "Kuva" },
    },
  },
  areasHeading: {
    type: "text",
    label: "Palveluosion otsikko",
    help: "Palveluiden nimet, kuvaukset ja kuvat muokataan kunkin palvelun omalla sivulla.",
    max: 120,
  },
  areasEyebrow: { type: "text", label: "Palveluosion pieni yläotsikko", max: 60 },
  areasLink: { type: "text", label: "Palveluosion linkki kaikkiin palveluihin", help: "Tyhjä = ei linkkiä.", max: 80 },
  idea: {
    type: "group",
    label: "UraDynamo-ajatus (näkyy UraDynamo-sivulla)",
    fields: {
      eyebrow: { type: "text", label: "Pieni yläotsikko", max: 60 },
      heading: { type: "text", label: "Otsikko", max: 120 },
      body: { type: "richtext", label: "Teksti" },
      image: { type: "image", label: "Kuva" },
    },
  },
  expertHeading: {
    type: "text",
    label: "Asiantuntijaosion pieni otsikko",
    help: "Asiantuntijan nimi, lyhyt esittely, koulutusrivit ja etusivun kuva muokataan UraDynamo-sivulla.",
    max: 60,
  },
  expertLink: { type: "text", label: "Asiantuntijaosion linkki UraDynamo-sivulle", help: "Tyhjä = ei linkkiä.", max: 60 },
  gallery: galleryFields("asiantuntijaesittelyn jälkeen"),
  videos: videoFields(),
  bookingCta: ctaFields("Ajanvarauskehotus"),
  contactCta: ctaFields("Yhteydenottokehotus"),
  seo: seoFields,
} as const satisfies Fields;

export type HomeContent = ContentOf<typeof homeFields>;

const homeDefaults: HomeContent = {
  hero: {
    eyebrow: home.hero.eyebrow,
    title: "Osaamista, hyvinvointia ja",
    titleAccent: "suuntaa tulevaisuuteen.",
    lead: home.hero.lead,
    primaryCta: home.hero.primaryCta.label,
    secondaryCta: home.hero.secondaryCta.label,
    signature: site.signature,
    image: "builtin:hero",
  },
  areasHeading: home.areas.heading,
  areasEyebrow: "Palvelut",
  areasLink: "Kaikki palvelut yhdellä silmäyksellä",
  idea: {
    eyebrow: home.idea.eyebrow,
    heading: home.idea.heading,
    body: p(...home.idea.text),
    image: "builtin:conversation",
  },
  expertHeading: "Kuka olen?",
  expertLink: "Lue lisää UraDynamosta",
  gallery: emptyGallery,
  videos: emptyVideos,
  bookingCta: { heading: home.bookingCta.heading, text: home.bookingCta.text, label: home.bookingCta.label },
  contactCta: { heading: home.contactCta.heading, text: home.contactCta.text, label: home.contactCta.label },
  seo: { title: "", description: "", ogImage: "" },
};

// ---------------------------------------------------------------------------
// Palvelusivut
// ---------------------------------------------------------------------------
export const serviceFields = {
  title: { type: "text", label: "Palvelun nimi", max: 60 },
  summary: { type: "textarea", label: "Lyhyt kuvaus etusivulle", max: 200, rows: 2 },
  keywords: { type: "stringList", label: "Avainsanat etusivulla", itemLabel: "Avainsana", max: 8 },
  headline: { type: "text", label: "Sivun pääotsikko", max: 120 },
  lead: { type: "textarea", label: "Ingressi", max: 500, rows: 3 },
  image: { type: "image", label: "Pääkuva" },
  itemsHeading: { type: "text", label: "Palvelulistan otsikko", max: 80 },
  items: {
    type: "list",
    label: "Palvelut",
    itemLabel: "Palvelu",
    max: 10,
    help: "Palvelun tila ratkaisee, näkyykö palvelu sivustolla ja voiko sen varata. Tulossa- ja piilotettuja palveluita ei voi varata, vaikka ajanvaraus olisi päällä.",
    fields: {
      title: { type: "text", label: "Nimi", max: 80 },
      text: { type: "textarea", label: "Kuvaus", max: 500, rows: 3 },
      status: {
        type: "select",
        label: "Tila",
        help: "Saatavilla = näkyy ja on varattavissa. Tulossa = näkyy merkinnällä \"Tulossa\", ei varattavissa. Piilotettu = ei näy sivustolla.",
        options: SERVICE_STATUSES,
        default: "available",
      },
      availableFrom: {
        type: "text",
        label: "Arvioitu aloitus (Tulossa-tilassa)",
        help: "Esim. \"kesällä 2027\" → merkintä \"Tulossa kesällä 2027\". Tyhjä = \"Tulossa pian\".",
        max: 40,
      },
      booking: {
        type: "select",
        label: "Ajanvaraus",
        help: "Saatavilla-tilassa palvelun kohdalla näkyy Varaa aika -linkki, kun valittu ajanvarauspalvelu on päällä kohdassa Ajanvaraus → Palvelut.",
        options: BOOKING_LINKS,
        default: "",
      },
    },
  },
  forWhomHeading: { type: "text", label: "Kohderyhmän otsikko", max: 80 },
  forWhom: { type: "stringList", label: "Kenelle palvelu sopii", itemLabel: "Kohderyhmä", max: 8 },
  approachHeading: { type: "text", label: "Toimintatavan otsikko", max: 80 },
  approach: { type: "richtext", label: "Miten työskentelemme" },
  detailImage: { type: "image", label: "Toinen kuva" },
  gallery: galleryFields("palvelun kuvauksen jälkeen"),
  videos: videoFields(),
  cta: ctaFields("Toimintakehotus"),
  secondaryCta: {
    type: "group",
    label: "Toinen toimintakehotus (yhteydenotto)",
    help: "Jätä otsikko tyhjäksi, jos et halua tätä osiota.",
    fields: {
      heading: { type: "text", label: "Otsikko", max: 120 },
      text: { type: "textarea", label: "Teksti", max: 400, rows: 2 },
      label: { type: "text", label: "Painikkeen teksti", max: 40 },
    },
  },
  seo: seoFields,
} as const satisfies Fields;

export type ServiceContent = ContentOf<typeof serviceFields>;

const builtinFor: Record<string, [string, string]> = {
  "ura-ja-osaaminen": ["builtin:career", "builtin:workspace"],
  "opetus-ja-koulutus": ["builtin:teaching", "builtin:learning"],
  "fysioterapia-ja-toimintakyky": ["builtin:physio", "builtin:outdoors"],
  "liike-ja-hyvinvointi": ["builtin:movement", "builtin:outdoors"],
};

function serviceDefaults(a: ServiceArea): ServiceContent {
  return {
    title: a.title,
    summary: a.summary,
    keywords: a.keywords,
    headline: a.headline,
    lead: a.lead,
    image: builtinFor[a.slug][0],
    itemsHeading: a.itemsHeading,
    items: a.items.map((i) => ({
      title: i.title,
      text: i.text,
      status: i.status ?? "available",
      availableFrom: i.availableFrom ?? "",
      booking: i.booking ?? "",
    })),
    forWhomHeading: "Kenelle",
    forWhom: a.forWhom,
    approachHeading: "Miten työskentelemme",
    approach: p(a.approach),
    detailImage: builtinFor[a.slug][1],
    gallery: structuredClone(emptyGallery),
    videos: structuredClone(emptyVideos),
    cta: { heading: a.cta.heading, text: a.cta.text, label: a.cta.label },
    secondaryCta: a.secondaryCta
      ? { heading: a.secondaryCta.heading, text: a.secondaryCta.text, label: a.secondaryCta.label }
      : { heading: "", text: "", label: "" },
    seo: { title: a.meta.title, description: a.meta.description, ogImage: "" },
  };
}

// ---------------------------------------------------------------------------
// Palvelut (kaikki palvelut yhdellä sivulla)
// ---------------------------------------------------------------------------
export const servicesIndexFields = {
  eyebrow: { type: "text", label: "Pieni yläotsikko", max: 60 },
  heading: {
    type: "text",
    label: "Otsikko",
    help: "Palveluiden nimet, kuvaukset ja tilat muokataan kunkin palvelualueen omalla sivulla.",
    max: 120,
  },
  lead: { type: "textarea", label: "Ingressi", max: 300, rows: 2 },
  helpBox: {
    type: "group",
    label: "Laatikko sivun lopussa",
    help: "Tyhjä teksti = laatikko ei näy.",
    fields: {
      text: { type: "text", label: "Teksti", max: 160 },
      bookingLabel: { type: "text", label: "Painike: tutustumiskeskustelun varaus", max: 40 },
      contactLabel: { type: "text", label: "Painike: yhteydenotto", max: 40 },
    },
  },
  servicePages: {
    type: "group",
    label: "Palvelusivujen yhteiset tekstit",
    help: "Näkyvät kaikilla neljällä palvelusivulla.",
    fields: {
      bookLabel: { type: "text", label: "Palvelun varauslinkki", help: "Näkyy varattavien palveluiden kohdalla.", max: 40 },
      othersHeading: { type: "text", label: "Muut palvelualueet -otsikko sivun lopussa", max: 60 },
    },
  },
  seo: seoFields,
} as const satisfies Fields;

export type ServicesIndexContent = ContentOf<typeof servicesIndexFields>;

const servicesIndexDefaults: ServicesIndexContent = {
  eyebrow: "Palvelut",
  heading: "Kaikki palvelut yhdellä silmäyksellä.",
  lead: "Valitse palvelu, niin pääset lukemaan lisää ja varaamaan ajan. Tulossa olevat palvelut on merkitty erikseen.",
  helpBox: { text: "Etkö ole varma, mistä aloittaa?", bookingLabel: "Varaa tutustumiskeskustelu", contactLabel: "Ota yhteyttä" },
  servicePages: { bookLabel: "Varaa aika", othersHeading: "Muut palvelut" },
  seo: {
    title: "Palvelut – ohjaus, koulutus, fysioterapia ja liikunta",
    description:
      "Kaikki UraDynamon palvelut: uraohjaus, koulutukset, fysioterapia, ryhmäohjaus, ryhmäliikunta ja yksilövalmennus. Varaa aika verkossa.",
    ogImage: "",
  },
};

// ---------------------------------------------------------------------------
// UraDynamo
// ---------------------------------------------------------------------------
export const aboutFields = {
  hero: {
    type: "group",
    label: "Yläosa",
    fields: {
      eyebrow: { type: "text", label: "Pieni yläotsikko", max: 60 },
      title: { type: "text", label: "Pääotsikko", max: 120 },
      lead: { type: "richtext", label: "Esittelyteksti" },
    },
  },
  expert: {
    type: "group",
    label: "Asiantuntija",
    fields: {
      name: { type: "text", label: "Nimi", max: 80 },
      role: { type: "text", label: "Rooli", max: 80 },
      teaser: { type: "textarea", label: "Lyhyt esittely (näkyy myös etusivulla)", max: 400, rows: 3 },
      quote: { type: "text", label: "Lainaus (käsinkirjoitettu)", max: 120 },
      image: { type: "image", label: "Kuva (UraDynamo-sivu)" },
      activeImage: { type: "image", label: "Kuva (etusivu)" },
      credentials: {
        type: "list",
        label: "Koulutus ja kokemus",
        itemLabel: "Rivi",
        max: 8,
        fields: {
          label: { type: "text", label: "Otsikko (esim. Koulutus)", max: 40 },
          value: { type: "text", label: "Sisältö", max: 160 },
        },
      },
    },
  },
  philosophy: {
    type: "group",
    label: "Toimintafilosofia",
    fields: {
      heading: { type: "text", label: "Otsikko", max: 80 },
      principles: {
        type: "list",
        label: "Periaatteet",
        itemLabel: "Periaate",
        max: 6,
        fields: {
          title: { type: "text", label: "Otsikko", max: 80 },
          text: { type: "textarea", label: "Teksti", max: 300, rows: 2 },
        },
      },
    },
  },
  benefit: {
    type: "group",
    label: "Miksi monialaisuus hyödyttää",
    fields: {
      heading: { type: "text", label: "Otsikko", max: 120 },
      points: { type: "stringList", label: "Hyödyt", itemLabel: "Hyöty", max: 8 },
    },
  },
  gallery: galleryFields("sivun lopussa ennen yhteydenottokehotusta"),
  videos: videoFields(),
  seo: seoFields,
} as const satisfies Fields;

export type AboutContent = ContentOf<typeof aboutFields>;

const aboutDefaults: AboutContent = {
  hero: { eyebrow: about.hero.eyebrow, title: about.hero.title, lead: p(about.hero.lead, "UraDynamossa toimintani keskiössä ovat uraohjaus, tulevaisuuden mahdollisuuksien löytäminen ja yksilöllisen tuen tarjoaminen.") },
  expert: {
    name: expert.name ?? "",
    role: expert.role,
    teaser: expert.teaser,
    quote: expert.quote,
    image: "builtin:expert",
    activeImage: "builtin:expertActive",
    credentials: expert.credentials.map((c) => ({ label: c.label, value: c.value })),
  },
  philosophy: {
    heading: about.philosophy.heading,
    principles: about.philosophy.principles.map((x) => ({ title: x.title, text: x.text })),
  },
  benefit: { heading: about.benefit.heading, points: about.benefit.points },
  gallery: structuredClone(emptyGallery),
  videos: structuredClone(emptyVideos),
  seo: { title: about.meta.title, description: about.meta.description, ogImage: "" },
};

// ---------------------------------------------------------------------------
// Yhteystiedot
// ---------------------------------------------------------------------------
export const contactFields = {
  eyebrow: { type: "text", label: "Pieni yläotsikko", max: 60 },
  heading: { type: "text", label: "Otsikko", max: 120 },
  lead: { type: "richtext", label: "Esittelyteksti" },
  bookingLink: { type: "text", label: "Linkki ajanvaraukseen", max: 80 },
  formNote: { type: "textarea", label: "Lomakkeen ohjeteksti", max: 300, rows: 2 },
  successTitle: { type: "text", label: "Kiitosviestin otsikko", max: 80 },
  successText: { type: "textarea", label: "Kiitosviesti", max: 300, rows: 2 },
  privacyNote: { type: "textarea", label: "Tietosuojahuomautus lomakkeen alla", max: 300, rows: 2 },
  seo: seoFields,
} as const satisfies Fields;

export type ContactContent = ContentOf<typeof contactFields>;

const contactDefaults: ContactContent = {
  eyebrow: "Yhteystiedot",
  heading: "Kerro, miten voimme auttaa.",
  lead: p(
    "Vastaamme yleensä yhden–kahden arkipäivän kuluessa. Koulutuksista ja ryhmistä saat tarjouksen viestisi perusteella.",
  ),
  bookingLink: "Haluatko varata ajan suoraan?",
  formNote: "Tähdellä (*) merkityt kentät ovat pakollisia.",
  successTitle: "Kiitos viestistäsi!",
  successText: "Viesti on vastaanotettu. Palaamme sinulle mahdollisimman pian.",
  privacyNote:
    "Lähettämällä viestin hyväksyt, että tietojasi käsitellään yhteydenottoon vastaamiseksi tietosuojaselosteen mukaisesti.",
  seo: {
    title: "Yhteystiedot",
    description: "Ota yhteyttä UraDynamoon: kysymykset, koulutustarjouspyynnöt ja yhteistyö.",
    ogImage: "",
  },
};

// ---------------------------------------------------------------------------
// Asetukset (sivuston perustiedot + some)
// ---------------------------------------------------------------------------
export const settingsFields = {
  brand: {
    type: "group",
    label: "Sivuston perustiedot",
    fields: {
      tagline: { type: "text", label: "Iskulause", max: 120 },
      motto: { type: "text", label: "Motto (logon alla)", max: 80 },
      signature: { type: "text", label: "Käsinkirjoitettu rivi (alatunniste)", max: 80 },
      description: { type: "textarea", label: "Sivuston kuvaus hakukoneille", max: 200, rows: 2 },
    },
  },
  company: {
    type: "group",
    label: "Yritystiedot",
    help: "Näkyvät alatunnisteessa ja tietosuojaselosteessa, kun ne on täytetty.",
    fields: {
      businessId: { type: "text", label: "Y-tunnus", max: 12 },
      street: { type: "text", label: "Katuosoite", max: 100 },
      postalCode: { type: "text", label: "Postinumero", max: 10 },
      city: { type: "text", label: "Postitoimipaikka", max: 60 },
      phone: { type: "text", label: "Julkinen puhelinnumero", format: "phone", max: 30 },
      privacyEmail: {
        type: "text",
        label: "Sähköposti tietosuoja-asioille",
        help: "Jos tyhjä, tietosuojapyynnöt ohjataan yhteydenottolomakkeelle.",
        format: "email",
        max: 254,
      },
    },
  },
  social: {
    type: "group",
    label: "Some-linkit",
    fields: {
      instagram: { type: "text", label: "Instagram-osoite", format: "url", max: 200 },
    },
  },
  navigation: navigationFields,
} as const satisfies Fields;

export type SettingsContent = ContentOf<typeof settingsFields>;

const settingsDefaults: SettingsContent = {
  brand: {
    tagline: site.tagline,
    motto: site.motto,
    signature: site.signature,
    description: site.shortDescription,
  },
  company: {
    businessId: site.businessId ?? "",
    street: site.address?.street ?? "",
    postalCode: site.address?.postalCode ?? "",
    city: site.address?.city ?? "",
    phone: site.contact.publicPhone ?? "",
    privacyEmail: site.contact.privacyEmail ?? "",
  },
  social: { instagram: site.social.instagram ?? "" },
  navigation: navigationDefaults,
};

// ---------------------------------------------------------------------------
// Registry
// ---------------------------------------------------------------------------
export type PageDefinition = {
  key: string;
  /** Name shown in the admin panel. */
  label: string;
  /** Public path, for "Näytä sivu" and cache invalidation. */
  path: string;
  group: "content" | "settings";
  fields: Fields;
  defaults: Record<string, unknown>;
};

export const pageDefinitions: PageDefinition[] = [
  { key: "etusivu", label: "Etusivu", path: "/", group: "content", fields: homeFields, defaults: homeDefaults },
  ...serviceAreas.map((a) => ({
    key: a.slug,
    label: a.title,
    path: a.href,
    group: "content" as const,
    fields: serviceFields,
    defaults: serviceDefaults(a) as unknown as Record<string, unknown>,
  })),
  {
    key: "palvelut",
    label: "Kaikki palvelut",
    path: "/palvelut",
    group: "content",
    fields: servicesIndexFields,
    defaults: servicesIndexDefaults,
  },
  {
    key: "hinnasto",
    label: "Hinnasto",
    path: "/hinnasto",
    group: "content",
    fields: pricingFields,
    defaults: pricingDefaults as unknown as Record<string, unknown>,
  },
  {
    key: "ajanvaraus",
    label: "Ajanvaraus",
    path: "/ajanvaraus",
    group: "content",
    fields: bookingPageFields,
    defaults: bookingPageDefaults as unknown as Record<string, unknown>,
  },
  { key: "uradynamo", label: "UraDynamo", path: "/uradynamo", group: "content", fields: aboutFields, defaults: aboutDefaults },
  {
    key: "yhteystiedot",
    label: "Yhteystiedot",
    path: "/yhteystiedot",
    group: "content",
    fields: contactFields,
    defaults: contactDefaults,
  },
  {
    key: "asetukset",
    label: "Sivuston perustiedot ja some",
    path: "/",
    group: "settings",
    fields: settingsFields,
    defaults: settingsDefaults,
  },
  {
    key: "sahkopostit",
    label: "Asiakkaan sähköpostit",
    path: "/ajanvaraus",
    group: "settings",
    fields: emailFields,
    defaults: emailDefaults as unknown as Record<string, unknown>,
  },
];

export const serviceKeys = serviceAreas.map((a) => a.slug);

export function getPageDefinition(key: string): PageDefinition | null {
  return pageDefinitions.find((d) => d.key === key) ?? null;
}
