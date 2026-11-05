/**
 * Preliminary price list (hinnasto). Shown in full on /hinnasto and, per
 * service area, on the area pages (`areas` lists the area slugs a group
 * belongs to).
 */

export type PriceRow = { label: string; price: string };

export type PriceGroup = {
  id: string;
  title: string;
  intro?: string;
  /** Column headings of the price table. */
  columns?: [string, string];
  rows?: PriceRow[];
  notes?: string[];
  /** Status line instead of a table, e.g. for a coming service. */
  status?: { label: string; text: string };
  /** Contact call to action instead of a table. */
  cta?: { label: string; href: string };
  /** Service area slugs (src/content/services.ts) that show this group. */
  areas: string[];
};

export const pricing = {
  title: "Hinnasto",
  lead: "Selkeät hinnat yksittäisille käynneille ja paketeille. Yrityksille ja organisaatioille laadimme tarjouksen tarpeen mukaan.",
  disclaimer:
    "Hinnasto on alustava. Lopulliset hinnat, arvonlisäverokäsittely, palveluiden saatavuus ja varausehdot vahvistetaan ennen julkaisemista kesällä 2027.",
  intro: {
    title: "Maksuton tutustumiskeskustelu",
    duration: "15 min",
    price: "0 €",
    text: "Etkö ole varma, mikä palvelu sopisi? Ota yhteyttä, niin keskustellaan. Ei sido ostamiseen.",
    cta: { label: "Ota yhteyttä", href: "/yhteystiedot" },
  },
} as const;

export const priceGroups: PriceGroup[] = [
  {
    id: "hieronta",
    title: "Hieronta ja urheiluhieronta",
    intro: "Klassista hierontaa ja urheiluhierontaa yksilöllisesti tarpeidesi mukaan.",
    columns: ["Kesto", "Hinta"],
    rows: [
      { label: "30 min", price: "39 €" },
      { label: "45 min", price: "49 €" },
      { label: "60 min", price: "59 €" },
      { label: "75 min", price: "69 €" },
      { label: "90 min", price: "85 €" },
      { label: "120 min", price: "109 €" },
    ],
    notes: ["Sama hinnasto koskee klassista hierontaa ja urheiluhierontaa."],
    areas: ["fysioterapia-ja-toimintakyky"],
  },
  {
    id: "personal-training",
    title: "Personal training ja yksilövalmennus",
    columns: ["Palvelu", "Hinta"],
    rows: [
      { label: "PT-yksilöohjaus 60 min", price: "85 €" },
      { label: "PT-aloituskäynti 90 min", price: "119 €" },
      { label: "PT 5 kerran paketti (5 × 60 min)", price: "395 €" },
      { label: "PT 10 kerran paketti (10 × 60 min)", price: "750 €" },
      { label: "PT-parivalmennus 60 min", price: "120 € / pari" },
    ],
    notes: [
      "PT-paketit sisältävät henkilökohtaiset ohjaustapaamiset. Kirjalliset harjoitusohjelmat ja laajempi seuranta eivät sisälly. Kuntosalin käyttö- tai jäsenmaksut eivät sisälly.",
    ],
    areas: ["liike-ja-hyvinvointi"],
  },
  {
    id: "kuntosaliohjelmat",
    title: "Yksilölliset kuntosaliohjelmat",
    columns: ["Palvelu", "Hinta"],
    rows: [
      { label: "Yksilöllinen kirjallinen kuntosaliohjelma", price: "95 €" },
      { label: "Kuntosaliohjelma ja henkilökohtainen opastus", price: "139 €" },
    ],
    areas: ["liike-ja-hyvinvointi"],
  },
  {
    id: "fysioterapia",
    title: "Fysioterapia ja toimintakyky",
    columns: ["Palvelu", "Hinta"],
    rows: [
      { label: "Fysioterapia 30 min", price: "55 €" },
      { label: "Fysioterapia 45 min", price: "69 €" },
      { label: "Fysioterapia 60 min", price: "79 €" },
      { label: "Fysioterapian ensikäynti 60 min", price: "85 €" },
    ],
    areas: ["fysioterapia-ja-toimintakyky"],
  },
  {
    id: "liikunta-ja-hyvinvointiohjaus",
    title: "Liikunta- ja hyvinvointiohjaus",
    columns: ["Palvelu", "Hinta"],
    rows: [
      { label: "Liikuntaneuvonta 45 min", price: "59 €" },
      { label: "Yksilöllinen hyvinvointiohjaus 60 min", price: "75 €" },
    ],
    areas: ["liike-ja-hyvinvointi"],
  },
  {
    id: "uraohjaus",
    title: "Uraohjaus ja osaamisen kehittäminen",
    status: {
      label: "Tulossa kesällä 2027!",
      text: "Tarkemmat sisällöt, hinnat ja ajanvaraus julkaistaan myöhemmin.",
    },
    areas: ["ura-ja-osaaminen"],
  },
  {
    id: "organisaatiot",
    title: "Palvelut yrityksille, yhteisöille ja organisaatioille",
    intro: "Työhyvinvointi, liikunta ja valmennus, opetus ja koulutus sekä ohjaus ja kehittäminen.",
    status: {
      label: "Hinta sopimuksen mukaan",
      text: "Ota yhteyttä ja pyydä tarjous.",
    },
    cta: { label: "Pyydä tarjous", href: "/yhteystiedot" },
    areas: ["opetus-ja-koulutus"],
  },
];

export function priceGroupsForArea(slug: string): PriceGroup[] {
  return priceGroups.filter((g) => g.areas.includes(slug));
}
