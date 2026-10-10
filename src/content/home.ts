import { images } from "./images";

export const home = {
  hero: {
    eyebrow: "Liikettä • osaamista • tulevaisuutta",
    title: "Osaamista, hyvinvointia ja suuntaa tulevaisuuteen.",
    lead: "Opinto-ohjausta, opetusta, fysioterapiaa ja hyvinvointivalmennusta saman asiantuntijan kautta.",
    image: images.hero,
    primaryCta: { label: "Tutustu palveluihin", href: "#palvelut" },
    secondaryCta: { label: "Varaa aika", href: "/ajanvaraus" },
  },
  areas: {
    heading: "Neljä tapaa viedä asioita eteenpäin.",
  },
  idea: {
    eyebrow: "UraDynamo-ajatus",
    heading: "Uusi suunta on mahdollinen.",
    text: [
      "Ura, oppiminen, keho ja jaksaminen vaikuttavat toisiinsa. Siksi parhaat ratkaisut syntyvät, kun niitä katsotaan yhdessä.",
      "UraDynamossa saat yhden asiantuntijan, joka ymmärtää sekä työelämää ja oppimista että terveyttä ja liikettä. Pienet askeleet vievät pitkälle.",
    ],
    image: images.conversation,
  },
  contactCta: {
    heading: "Kysyttävää tai idea yhteistyöstä?",
    text: "Kirjoita muutama rivi, niin palaamme asiaan pian.",
    label: "Ota yhteyttä",
    href: "/yhteystiedot",
  },
  bookingCta: {
    heading: "Valmis ottamaan ensimmäisen askeleen?",
    text: "Varaa aika verkossa. Jos et ole varma, mistä aloittaa, valitse maksuton tutustumiskeskustelu.",
    label: "Varaa aika",
    href: "/ajanvaraus",
  },
};
