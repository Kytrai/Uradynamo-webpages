import { images, type SiteImage } from "./images";

export type ServiceItem = {
  title: string;
  text: string;
};

export type ServiceCta = {
  heading: string;
  text: string;
  label: string;
  href: string;
};

export type ServiceArea = {
  slug: string;
  href: string;
  title: string;
  /** One-line summary used on the home page and in navigation contexts. */
  summary: string;
  /** Short keywords shown on the home page area blocks. */
  keywords: string[];
  headline: string;
  lead: string;
  image: SiteImage;
  /** Secondary image on the service page. */
  detailImage: SiteImage;
  itemsHeading: string;
  items: ServiceItem[];
  /** Short "who is this for" list. */
  forWhom: string[];
  /** Short paragraph on how the work happens in practice. */
  approach: string;
  cta: ServiceCta;
  /** Optional second call to action (e.g. for organisations). */
  secondaryCta?: ServiceCta;
  meta: { title: string; description: string };
};

export const serviceAreas: ServiceArea[] = [
  {
    slug: "ura-ja-osaaminen",
    href: "/ura-ja-osaaminen",
    title: "Ura & osaaminen",
    summary: "Selkeyttä uravalintoihin, opintoihin ja oman osaamisen sanoittamiseen.",
    keywords: ["Uraohjaus", "Opinto-ohjaus", "Työnhaku", "Osaamisen tunnistaminen"],
    headline: "Yhdessä kohti sinun tulevaisuuttasi.",
    lead: "Tietoa, neuvontaa ja ohjausta. Kun seuraava askel ei ole itsestään selvä, hyvä keskustelu auttaa näkemään vaihtoehdot ja tekemään päätöksen, jonka takana voi seistä.",
    image: images.career,
    detailImage: images.workspace,
    itemsHeading: "Mitä teemme yhdessä",
    items: [
      {
        title: "Uraohjaus",
        text: "Pysähdytään nykytilanteeseen, vahvuuksiin ja toiveisiin. Rakennetaan realistinen suunnitelma seuraaviin askeliin.",
      },
      {
        title: "Opinto-ohjaus",
        text: "Alan valinta, jatko-opinnot, aikuiskoulutus ja hakeminen. Tuki myös silloin, kun opinnot ovat jumissa.",
      },
      {
        title: "Työnhaku",
        text: "CV, hakemus, LinkedIn-profiili ja haastatteluun valmistautuminen niin, että osaamisesi näkyy.",
      },
      {
        title: "Osaamisen tunnistaminen",
        text: "Työssä, opinnoissa ja elämässä kertynyt osaaminen näkyväksi ja sanoiksi, joita työnantaja ymmärtää.",
      },
    ],
    forWhom: [
      "Alan vaihtoa tai uutta suuntaa pohtiville",
      "Opiskelijoille ja opintoihin hakeville",
      "Työnhakijoille ja työelämään palaaville",
    ],
    approach:
      "Tapaamiset ovat luottamuksellisia keskusteluja paikan päällä tai etänä. Yksi tapaaminen voi riittää selkiyttämään tilanteen; pidempi prosessi sopii isompiin muutoksiin.",
    cta: {
      heading: "Aloitetaan keskustelulla.",
      text: "Varaa uraohjaus tai maksuton tutustumiskeskustelu.",
      label: "Varaa aika",
      href: "/ajanvaraus?palvelu=uraohjaus",
    },
    meta: {
      title: "Ura & osaaminen – uraohjaus ja opinto-ohjaus",
      description:
        "Uraohjausta, opinto-ohjausta, työnhaun tukea ja osaamisen tunnistamista. Henkilökohtaisesti paikan päällä tai etänä.",
    },
  },
  {
    slug: "opetus-ja-koulutus",
    href: "/opetus-ja-koulutus",
    title: "Opetus & koulutus",
    summary: "Koulutuksia, luentoja ja työpajoja organisaatioille ja oppilaitoksille.",
    keywords: ["Opetus", "Koulutukset", "Luennot", "Työpajat", "Koulutussuunnittelu"],
    headline: "Ajantasaista osaamista – käytännönläheisesti.",
    lead: "Yliopisto-opetuksen kokemus ja käytännön asiantuntijuus samassa paketissa. Suunnittelemme sisällön kuulijoiden todellisiin tarpeisiin.",
    image: images.teaching,
    detailImage: images.learning,
    itemsHeading: "Palvelut",
    items: [
      {
        title: "Opetus",
        text: "Opetustehtävät ja vierailevan asiantuntijan opetus oppilaitoksissa ja korkeakouluissa.",
      },
      {
        title: "Koulutukset",
        text: "Räätälöidyt koulutukset henkilöstölle: työhyvinvointi, toimintakyky, ohjaustyö ja osaamisen kehittäminen.",
      },
      {
        title: "Luennot",
        text: "Inspiroivat ja tutkittuun tietoon perustuvat puheenvuorot tapahtumiin ja henkilöstöpäiville.",
      },
      {
        title: "Työpajat",
        text: "Osallistavat työpajat, joissa ryhmä tekee, kokeilee ja vie opitun suoraan käytäntöön.",
      },
      {
        title: "Koulutussuunnittelu",
        text: "Opintojaksojen, koulutuskokonaisuuksien ja verkkokurssien suunnittelu ja pedagoginen sparraus.",
      },
    ],
    forWhom: [
      "Yritykset ja työyhteisöt",
      "Oppilaitokset ja korkeakoulut",
      "Järjestöt, kunnat ja hyvinvointialueet",
    ],
    approach:
      "Jokainen toteutus alkaa lyhyellä keskustelulla tavoitteista ja kohderyhmästä. Sen pohjalta saat ehdotuksen sisällöstä, laajuudesta ja hinnasta.",
    cta: {
      heading: "Koulutus organisaatiollenne?",
      text: "Kerro lyhyesti tarpeestanne, niin palaamme ehdotuksen kanssa.",
      label: "Ota yhteyttä",
      href: "/yhteystiedot?aihe=koulutus",
    },
    meta: {
      title: "Opetus & koulutus – koulutukset, luennot ja työpajat",
      description:
        "Räätälöityjä koulutuksia, luentoja ja työpajoja organisaatioille ja oppilaitoksille sekä koulutussuunnittelua.",
    },
  },
  {
    slug: "fysioterapia-ja-toimintakyky",
    href: "/fysioterapia-ja-toimintakyky",
    title: "Fysioterapia & toimintakyky",
    summary: "Yksilöllistä fysioterapiaa, kuntoutusta ja ohjausta arjen toimintakykyyn.",
    keywords: ["Fysioterapia", "Toimintakyky", "Kuntoutus", "Ohjaus"],
    headline: "Parempaa toimintakykyä arkeen.",
    lead: "Selvitämme yhdessä, mikä kehossa rajoittaa ja mikä auttaa. Tavoitteena on, että pärjäät jatkossa myös omin päin.",
    image: images.physio,
    detailImage: images.outdoors,
    itemsHeading: "Palvelut",
    items: [
      {
        title: "Fysioterapia",
        text: "Tutkiminen, arvio ja hoito tuki- ja liikuntaelinten vaivoihin, kipujen hallintaan ja palautumiseen. Selkeä suunnitelma ensimmäisestä käynnistä lähtien.",
      },
      {
        title: "Toimintakyky",
        text: "Toimintakyvyn arviointi ja tukeminen työssä ja arjessa, myös elämänmuutosten ja ikääntymisen näkökulmasta.",
      },
      {
        title: "Kuntoutus",
        text: "Nousujohteinen kuntoutus vamman, leikkauksen tai pitkittyneen kivun jälkeen.",
      },
      {
        title: "Henkilökohtainen ohjaus",
        text: "Kotiharjoitusohjelma ja ohjaus, joiden avulla edistyminen jatkuu tapaamisten välissä.",
      },
    ],
    forWhom: [
      "Tuki- ja liikuntaelinvaivoista kärsiville",
      "Leikkauksesta tai vammasta toipuville",
      "Työ- ja toimintakykyään vahvistaville",
    ],
    approach:
      "Ensimmäisellä käynnillä kartoitamme tilanteen ja tavoitteet. Saat konkreettiset harjoitteet ja suunnitelman siitä, miten edetään.",
    cta: {
      heading: "Varaa fysioterapia.",
      text: "Valitse sopiva aika verkossa. Vahvistus tulee sähköpostiisi.",
      label: "Varaa aika",
      href: "/ajanvaraus?palvelu=fysioterapia",
    },
    meta: {
      title: "Fysioterapia & toimintakyky – fysioterapia ja kuntoutus",
      description:
        "Yksilöllistä fysioterapiaa, toimintakyvyn arviointia, kuntoutusta ja henkilökohtaista harjoitusohjausta.",
    },
  },
  {
    slug: "liike-ja-hyvinvointi",
    href: "/liike-ja-hyvinvointi",
    title: "Liike & hyvinvointi",
    summary: "Liikuntaa ja valmennusta, joka sopii omaan elämään ja kestää aikaa.",
    keywords: ["Liikunta", "Hyvinvointivalmennus", "Ryhmätoiminta", "Yksilöllinen ohjaus"],
    headline: "Liikettä läpi elämän.",
    lead: "Voimaa, energiaa ja hyvää oloa. Rakennetaan tapa liikkua ja voida hyvin, joka sopii juuri sinun arkeesi.",
    image: images.movement,
    detailImage: images.outdoors,
    itemsHeading: "Palvelut",
    items: [
      {
        title: "Liikunta",
        text: "Ryhmäliikuntaa, kehonhuoltoa ja liikkumisen iloa – turvallisesti ohjattuna eri lähtötasoille.",
      },
      {
        title: "Hyvinvointivalmennus",
        text: "Kokonaisvaltainen valmennus: liike, palautuminen, uni ja arjen jaksaminen.",
      },
      {
        title: "Henkilökohtainen ohjaus",
        text: "Yksilövalmennus (personal training) omien tavoitteiden ja kehon mukaan.",
      },
      {
        title: "Ryhmätoiminta",
        text: "Pienryhmät ja ryhmäliikunta työyhteisöille, yhdistyksille ja kaveriporukoille.",
      },
    ],
    forWhom: [
      "Liikunnan aloittajille ja uudelleen aloittajille",
      "Tavoitteellisesti harjoitteleville",
      "Työyhteisöille ja ryhmille",
    ],
    approach:
      "Yksilövalmennus alkaa lähtötilanteen kartoituksella. Ryhmille suunnitellaan sisältö yhdessä tilaajan kanssa.",
    cta: {
      heading: "Aloita yksilövalmennus.",
      text: "Varaa ensimmäinen tapaaminen tai kysy ryhmätoiminnasta.",
      label: "Varaa aika",
      href: "/ajanvaraus?palvelu=personal-training",
    },
    secondaryCta: {
      heading: "Ryhmälle tai työyhteisölle?",
      text: "Kerro ryhmästä ja toiveista, niin suunnitellaan sopiva kokonaisuus.",
      label: "Kysy ryhmätoiminnasta",
      href: "/yhteystiedot?aihe=ryhma",
    },
    meta: {
      title: "Liike & hyvinvointi – yksilövalmennus ja ryhmäliikunta",
      description:
        "Liikuntaa, hyvinvointivalmennusta, yksilövalmennusta ja ryhmätoimintaa eri lähtötasoille.",
    },
  },
];

export function getServiceArea(slug: string): ServiceArea {
  const area = serviceAreas.find((a) => a.slug === slug);
  if (!area) throw new Error(`Unknown service area: ${slug}`);
  return area;
}
