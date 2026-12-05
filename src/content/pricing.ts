/**
 * Preliminary price list (hinnasto). Shown in full on /hinnasto and, per
 * service area, on the area pages (`areas` lists the area slugs a group
 * belongs to).
 */

export type PriceRow = { label: string; price: string };

export type PriceGroup = {
  id: string;
  title: string;
  subtitle?: string;
  intro?: string;
  details?: { title: string; text: string }[];
  listGroups?: { title: string; items: string[] }[];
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
  title: "Palvelut ja hinnasto",
  lead: "Osaamista, hyvinvointia ja suuntaa tulevaisuuteen.",
  overview: [
    "UraDynamo tarjoaa yksilöllisiä hyvinvoinnin, toimintakyvyn, liikunnan ja valmennuksen palveluita sekä monipuolisia opetus-, koulutus- ja asiantuntijapalveluita.",
    "Palveluissa yhdistyvät vahva ammattitaito, pitkä kokemus ja kokonaisvaltainen, asiakaslähtöinen lähestymistapa.",
  ],
  disclaimer:
    "Hinnasto on alustava. Lopulliset hinnat, arvonlisäverokäsittely, palveluiden saatavuus ja varausehdot vahvistetaan ennen julkaisua.",
  intro: {
    title: "Maksuton tutustumiskeskustelu",
    subtitle: "15 minuuttia – 0 €",
    columns: ["Kesto", "Hinta"],
    rows: [{ label: "15 min", price: "0 €" }],
    text: "Etkö ole varma, mikä palvelu sopisi tilanteeseesi? Ota yhteyttä, niin keskustellaan tarpeistasi ja sopivista palveluvaihtoehdoista. Tutustumiskeskustelu ei sido palvelun ostamiseen.",
    cta: { label: "Ota yhteyttä", href: "/yhteystiedot" },
  },
  booking: {
    title: "Ajanvaraus ja yhteydenotto",
    subtitle: "Varaa aika tai ota yhteyttä!",
    paragraphs: [
      "Yksityisasiakkaiden palveluihin voit varata ajan ajanvarauksen kautta silloin, kun palvelussa on sähköinen ajanvaraus käytössä.",
      "Yritysten, yhteisöjen ja organisaatioiden palveluista voit pyytää tarjouksen ottamalla suoraan yhteyttä.",
    ],
    bookingCta: { label: "Varaa aika", href: "/ajanvaraus" },
    contactCta: { label: "Ota yhteyttä", href: "/yhteystiedot" },
  },
} as const;

export const priceGroups: PriceGroup[] = [
  {
    id: "hieronta",
    title: "Hieronta ja urheiluhieronta",
    subtitle: "Lihashuoltoa, palautumista ja hyvinvointia.",
    intro: "Klassista hierontaa ja urheiluhierontaa yksilöllisesti tarpeidesi mukaan. Hieronnalla voidaan lievittää lihasjännitystä, tukea palautumista ja edistää rentoutumista.",
    columns: ["Kesto", "Hinta"],
    rows: [
      { label: "30 min", price: "42 €" },
      { label: "45 min", price: "53 €" },
      { label: "60 min", price: "65 €" },
      { label: "75 min", price: "79 €" },
      { label: "90 min", price: "95 €" },
      { label: "120 min", price: "125 €" },
    ],
    notes: ["Sama hinnasto koskee klassista hierontaa ja urheiluhierontaa."],
    areas: ["fysioterapia-ja-toimintakyky"],
  },
  {
    id: "personal-training",
    title: "Personal training ja yksilövalmennus",
    subtitle: "Tavoitteellista harjoittelua – yksilöllisesti ja ammattitaidolla.",
    intro: "Henkilökohtaista valmennusta, jossa huomioidaan tavoitteesi, lähtötasosi ja yksilölliset tarpeesi. Valmennuksessa yhdistyvät liikunnanohjauksen, harjoittelun ja fysioterapian asiantuntemus.",
    columns: ["Palvelu", "Hinta"],
    rows: [
      { label: "PT-yksilöohjaus 60 min", price: "95 €" },
      { label: "PT-aloituskäynti 90 min", price: "135 €" },
      { label: "PT 5 × 60 min", price: "460 €" },
      { label: "PT 10 × 60 min", price: "900 €" },
      { label: "PT-parivalmennus 60 min", price: "135 € / pari" },
    ],
    details: [
      {
        title: "PT 5 kerran paketti – 460 €",
        text: "Viisi henkilökohtaista ohjaustapaamista harjoittelun käynnistämiseen, liiketekniikoiden kehittämiseen tai tavoitteelliseen etenemiseen.",
      },
      {
        title: "PT 10 kerran paketti – 900 €",
        text: "Kymmenen henkilökohtaista ohjaustapaamista pitkäjänteiseen harjoitteluun, harjoittelun kehittämiseen ja tavoitteiden saavuttamisen tukemiseen.",
      },
    ],
    notes: [
      "PT-paketit sisältävät henkilökohtaiset ohjaustapaamiset. Kirjalliset harjoitusohjelmat ja laajempi tapaamisten välinen seuranta eivät sisälly pakettihintoihin.",
      "Mahdolliset kuntosalin käyttö- tai jäsenmaksut eivät sisälly hintoihin.",
    ],
    areas: ["liike-ja-hyvinvointi"],
  },
  {
    id: "kuntosaliohjelmat",
    title: "Yksilölliset kuntosaliohjelmat",
    subtitle: "Suunnitelmallista harjoittelua omien tavoitteidesi mukaan.",
    intro: "Harjoitusohjelma laaditaan yksilöllisesti tavoitteidesi, lähtötasosi ja harjoittelumahdollisuuksiesi perusteella.",
    columns: ["Palvelu", "Hinta"],
    rows: [
      { label: "Yksilöllinen kirjallinen kuntosaliohjelma", price: "109 €" },
      { label: "Kuntosaliohjelma ja henkilökohtainen opastus", price: "159 €" },
    ],
    notes: [
      "Kirjallinen kuntosaliohjelma sisältää yksilöllisen harjoitussuunnitelman. Opastuksen sisältävässä palvelussa käydään lisäksi läpi harjoitteet ja suoritustekniikat.",
      "Harjoitusohjelman päivittäminen ja mahdolliset lisäohjaukset sovitaan erikseen.",
    ],
    areas: ["liike-ja-hyvinvointi"],
  },
  {
    id: "fysioterapia",
    title: "Fysioterapia ja toimintakyky",
    subtitle: "Yksilöllistä fysioterapiaa ja tukea toimintakyvyn edistämiseen.",
    intro: "Fysioterapian tavoitteena on edistää liikkumista, toimintakykyä ja hyvinvointia. Palvelu suunnitellaan asiakkaan tilanteen, tarpeiden ja tavoitteiden mukaan.",
    columns: ["Palvelu", "Hinta"],
    rows: [
      { label: "Fysioterapia 30 min", price: "59 €" },
      { label: "Fysioterapia 45 min", price: "75 €" },
      { label: "Fysioterapia 60 min", price: "89 €" },
      { label: "Fysioterapian ensikäynti 60 min", price: "95 €" },
    ],
    areas: ["fysioterapia-ja-toimintakyky"],
  },
  {
    id: "liikunta-ja-hyvinvointiohjaus",
    title: "Liikunta- ja hyvinvointiohjaus",
    subtitle: "Tukea hyvinvointiin ja aktiiviseen elämäntapaan.",
    intro: "Yksilöllistä ohjausta liikunnallisen elämäntavan rakentamiseen, hyvinvoinnin edistämiseen ja omien tavoitteiden saavuttamiseen.",
    columns: ["Palvelu", "Hinta"],
    rows: [
      { label: "Liikuntaneuvonta 45 min", price: "69 €" },
      { label: "Yksilöllinen hyvinvointiohjaus 60 min", price: "89 €" },
    ],
    areas: ["liike-ja-hyvinvointi"],
  },
  {
    id: "uraohjaus",
    title: "Uraohjaus ja osaamisen kehittäminen",
    subtitle: "Yksilöllistä tukea urasuunnitteluun ja osaamisen kehittämiseen.",
    intro: "UraDynamon uraohjauspalvelut tarjoavat yksilöllistä tukea urasuunnitteluun, osaamisen tunnistamiseen, koulutus- ja uravalintoihin sekä työelämän erilaisiin muutostilanteisiin.\n\nOhjauksessa korostuvat itsetuntemus, voimavaralähtöisyys, yksilöllisyys ja omannäköisen tulevaisuuden rakentaminen.",
    status: {
      label: "Tulossa kesällä 2027",
      text: "Palveluiden tarkemmat sisällöt, hinnat ja ajanvaraus julkaistaan myöhemmin.",
    },
    areas: ["ura-ja-osaaminen"],
  },
  {
    id: "organisaatiot",
    title: "Palvelut yrityksille, yhteisöille ja organisaatioille",
    subtitle: "Monipuolisia asiantuntijapalveluita – juuri teidän tarpeisiinne.",
    intro: "UraDynamo tarjoaa räätälöityjä palveluita yrityksille, työyhteisöille, oppilaitoksille, korkeakouluille, kunnille, järjestöille ja muille organisaatioille.",
    listGroups: [
      {
        title: "Työhyvinvointi ja toimintakyky",
        items: [
          "Työhyvinvointi- ja virkistyspäivät",
          "Työyhteisöjen liikunta- ja hyvinvointipalvelut",
          "Toimintakyvyn ja hyvinvoinnin tukeminen",
          "Hyvinvointiluennot ja työpajat",
        ],
      },
      {
        title: "Liikunta ja valmennus",
        items: [
          "Ryhmäliikuntatunnit",
          "Liikunnalliset työpajat",
          "Työyhteisöjen liikuntavalmennukset",
          "Räätälöidyt liikunta- ja hyvinvointikokonaisuudet",
        ],
      },
      {
        title: "Opetus ja koulutus",
        items: [
          "Opetuspalvelut",
          "Asiantuntijaluennot",
          "Koulutukset ja työpajat",
          "Koulutussuunnittelu",
          "Pedagoginen kehittäminen",
          "Oppimisen ja erityisen tuen asiantuntijapalvelut",
        ],
      },
      {
        title: "Ohjaus ja kehittäminen",
        items: [
          "Ohjaus- ja kehittämispalvelut",
          "Hanke- ja asiantuntijatyö",
          "Organisaatioiden osaamisen kehittäminen",
          "Ura- ja osaamisohjauksen palvelut niiden käynnistyessä",
        ],
      },
    ],
    status: {
      label: "Hinta sopimuksen mukaan",
      text: "Ota yhteyttä ja pyydä tarjous! Jokainen palvelukokonaisuus suunnitellaan asiakkaan tarpeiden, tavoitteiden ja toteutuksen laajuuden mukaan.",
    },
    cta: { label: "Pyydä tarjous", href: "/yhteystiedot" },
    areas: ["opetus-ja-koulutus"],
  },
];

export function priceGroupsForArea(slug: string): PriceGroup[] {
  return priceGroups.filter((g) => g.areas.includes(slug));
}
