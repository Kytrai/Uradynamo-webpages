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
    { label: "Opetus", value: "Yliopisto-opettaja, terveystieteiden opettaja" },
    { label: "Ohjaus", value: "Opinto- ja työelämäohjauksen kokemus" },
    { label: "Liike", value: "Liikunnan ammattilainen ja yrittäjä yli 20 vuotta" },
  ],
  teaser:
    "Yhdistän terveyden, osaamisen ja hyvinvoinnin – jotta sinä voit edetä kohti omia tavoitteitasi.",
  quote: "Ihmisen kokonaisuus on minun intohimoni.",
};

export const about = {
  meta: {
    title: "UraDynamo – asiantuntija ja toimintatapa",
    description:
      "Johanna Ojala, UraDynamo Oy: terveystieteiden maisteri, fysioterapeutti, yliopisto-opettaja ja liikunnan ammattilainen.",
  },
  hero: {
    eyebrow: "Kuka olen?",
    title: "Monialaista osaamista yhden ihmisen kautta.",
    lead: "UraDynamo syntyi ajatuksesta, että ihmistä kannattaa auttaa kokonaisuutena. Työ, opiskelu, terveys ja liike eivät ole erillisiä lokeroita.",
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
