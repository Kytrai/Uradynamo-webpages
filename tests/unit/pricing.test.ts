import { describe, expect, it } from "vitest";
import { priceGroups, pricing } from "@/content/pricing";

describe("published pricing content", () => {
  it("keeps all nine sections in the requested order", () => {
    expect([
      ...priceGroups.map((group) => group.title),
      pricing.intro.title,
      pricing.booking.title,
    ]).toEqual([
      "Hieronta ja urheiluhieronta",
      "Personal training ja yksilövalmennus",
      "Yksilölliset kuntosaliohjelmat",
      "Fysioterapia ja toimintakyky",
      "Liikunta- ja hyvinvointiohjaus",
      "Uraohjaus ja osaamisen kehittäminen",
      "Palvelut yrityksille, yhteisöille ja organisaatioille",
      "Maksuton tutustumiskeskustelu",
      "Ajanvaraus ja yhteydenotto",
    ]);
  });

  it("uses only the supplied prices and keeps service rows grouped in order", () => {
    expect(priceGroups.slice(0, 5).map((group) => group.rows?.map(({ label, price }) => [label, price]))).toEqual([
      [["30 min", "42 €"], ["45 min", "53 €"], ["60 min", "65 €"], ["75 min", "79 €"], ["90 min", "95 €"], ["120 min", "125 €"]],
      [["PT-yksilöohjaus 60 min", "95 €"], ["PT-aloituskäynti 90 min", "135 €"], ["PT 5 × 60 min", "460 €"], ["PT 10 × 60 min", "900 €"], ["PT-parivalmennus 60 min", "135 € / pari"]],
      [["Yksilöllinen kirjallinen kuntosaliohjelma", "109 €"], ["Kuntosaliohjelma ja henkilökohtainen opastus", "159 €"]],
      [["Fysioterapia 30 min", "59 €"], ["Fysioterapia 45 min", "75 €"], ["Fysioterapia 60 min", "89 €"], ["Fysioterapian ensikäynti 60 min", "95 €"]],
      [["Liikuntaneuvonta 45 min", "69 €"], ["Yksilöllinen hyvinvointiohjaus 60 min", "89 €"]],
    ]);
    expect(pricing.intro.rows).toEqual([{ label: "15 min", price: "0 €" }]);
  });

  it("shows future career guidance without prices or a booking link", () => {
    const career = priceGroups.find((group) => group.id === "uraohjaus");
    expect(career).toMatchObject({
      subtitle: "Yksilöllistä tukea urasuunnitteluun ja osaamisen kehittämiseen.",
      status: { label: "Tulossa kesällä 2027" },
    });
    expect(career?.rows).toBeUndefined();
    expect(career?.cta).toBeUndefined();
  });

  it("shows the four corporate service groups and quote action without price rows", () => {
    const corporate = priceGroups.find((group) => group.id === "organisaatiot");
    expect(corporate?.listGroups?.map((group) => group.title)).toEqual([
      "Työhyvinvointi ja toimintakyky",
      "Liikunta ja valmennus",
      "Opetus ja koulutus",
      "Ohjaus ja kehittäminen",
    ]);
    expect(corporate?.rows).toBeUndefined();
    expect(corporate?.cta).toEqual({ label: "Pyydä tarjous", href: "/yhteystiedot" });
  });

  it("uses the required publication disclaimer", () => {
    expect(pricing.disclaimer).toBe(
      "Hinnasto on alustava. Lopulliset hinnat, arvonlisäverokäsittely, palveluiden saatavuus ja varausehdot vahvistetaan ennen julkaisua.",
    );
  });
});
