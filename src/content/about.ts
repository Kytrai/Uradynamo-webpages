import { images } from "./images";

/**
 * Expert and company introduction (/uradynamo and the home page teaser).
 * Keep it short: credentials and philosophy, not a life story.
 */
export const expert = {
  /** The expert's name. Shown when set; the page reads naturally without it. */
  name: "Johanna Ojala" as string | null,
  role: "Perustaja, UraDynamo Oy",
  image: images.expert,
  activeImage: images.expertActive,
  credentials: [
    { label: "Koulutus", value: "Terveystieteiden maisteri (TtM), fysioterapeutti" },
    { label: "Opetus", value: "Terveystieteiden opettaja, kokemusta yliopisto-opetuksesta" },
    { label: "Ohjaus", value: "Opinto- ja työelämäohjauksen kokemus" },
    { label: "Liike", value: "Liikunnan ammattilainen, kokemusta yksilö- ja ryhmäohjauksesta" },
    { label: "Yrittäjyys", value: "Yli 20 vuoden kokemus yrittäjyydestä" },
  ],
  teaser:
    "Terveystieteiden opettaja (TtM) ja fysioterapeutti, jolla on monipuolinen kokemus opetuksesta, ohjauksesta ja yrittäjyydestä.",
  quote: "Ihmisen kokonaisuus on minun intohimoni.",
};

export const about = {
  meta: {
    title: "UraDynamo – asiantuntija ja toimintatapa",
    description:
      "Johanna Ojala on terveystieteiden maisteri (TtM), terveystieteiden opettaja ja fysioterapeutti. Kokemusta opetuksesta, ohjauksesta ja yli 20 vuotta yrittäjyydestä.",
  },
  hero: {
    eyebrow: "Kuka olen?",
    title: "Monialaista osaamista yhden ihmisen kautta.",
    lead: "Olen terveystieteiden maisteri (TtM), terveystieteiden opettaja ja fysioterapeutti. Minulla on kokemusta yliopisto-opetuksesta sekä opinto- ja työelämäohjauksesta. Olen työskennellyt liikunnan ammattilaisena yksilö- ja ryhmäohjauksen parissa, ja yrittäjäkokemusta minulle on kertynyt yli 20 vuotta.",
  },
  philosophy: {
    heading: "Toimintafilosofia",
    principles: [
      {
        title: "Kuuntelu ensin",
        text: "Ratkaisut rakennetaan sinun tilanteestasi, ei valmiista kaavasta.",
      },
      {
        title: "Tutkittu tieto",
        text: "Työ perustuu ajantasaiseen tutkimukseen ja käytännössä toimiviksi todettuihin menetelmiin.",
      },
      {
        title: "Omatoimisuus tavoitteena",
        text: "Hyvä ohjaus tekee itsensä tarpeettomaksi: saat välineet jatkaa itse.",
      },
    ],
  },
  benefit: {
    heading: "Miksi monialaisuus hyödyttää sinua?",
    points: [
      "Uraa pohtiessa huomioidaan myös jaksaminen ja terveys.",
      "Fysioterapiassa ymmärretään työn ja opiskelun vaatimukset.",
      "Organisaatio saa kouluttajan, joka tuntee sekä pedagogiikan että hyvinvoinnin.",
      "Yksi yhteyshenkilö useamman sijaan.",
    ],
  },
};
