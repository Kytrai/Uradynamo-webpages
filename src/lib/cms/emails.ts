import type { ContentOf, Fields } from "./fields";

/**
 * Texts of the emails the customer receives, edited under Asetukset. The
 * booking details (service, time, contact details), the cancellation rule
 * (from the booking terms) and the owner's notifications stay in code.
 * A message is written when the booking or cancellation happens, so an edit
 * applies to messages sent after publishing.
 */
const placeholders = "Paikkamerkit: {nimi} = asiakkaan nimi";

export const emailFields = {
  confirmation: {
    type: "group",
    label: "Varausvahvistus",
    help: "Lähtee asiakkaalle heti varauksen jälkeen. Viestissä ovat aina myös varauksen tiedot, peruutusohje ja linkki yhteydenottolomakkeeseen.",
    fields: {
      subject: {
        type: "text",
        label: "Aiheen alku",
        help: "Perään tulee palvelu ja aika, esim. \": Fysioterapia maanantai 7.1.2030 klo 9.00\".",
        max: 60,
      },
      title: { type: "text", label: "Otsikko", max: 100 },
      intro: { type: "textarea", label: "Tervehdys (yksi aika)", help: `${placeholders}.`, max: 300, rows: 2 },
      groupIntro: {
        type: "textarea",
        label: "Tervehdys (useampi aika kerralla)",
        help: `${placeholders}, {aikoja} = varattujen aikojen määrä.`,
        max: 300,
        rows: 2,
      },
      closing: { type: "text", label: "Lopputervehdys", max: 120 },
    },
  },
  cancellation: {
    type: "group",
    label: "Peruutusilmoitus",
    help: "Lähtee asiakkaalle, kun varaus perutaan ylläpidossa. Viestissä ovat aina myös palvelu, aika ja mahdollinen lisätieto.",
    fields: {
      subject: { type: "text", label: "Aiheen alku", help: "Perään tulee palvelu ja aika.", max: 60 },
      title: { type: "text", label: "Otsikko", max: 100 },
      intro: { type: "textarea", label: "Tervehdys", help: `${placeholders}.`, max: 300, rows: 2 },
      closing: {
        type: "textarea",
        label: "Lopetus",
        help: "Paikkamerkit: {ajanvaraus} = ajanvaraussivun osoite, {yhteystiedot} = yhteydenottosivun osoite.",
        max: 400,
        rows: 3,
      },
    },
  },
} as const satisfies Fields;

export type EmailContent = ContentOf<typeof emailFields>;

export const emailDefaults: EmailContent = {
  confirmation: {
    subject: "Varausvahvistus",
    title: "Ajanvarauksesi on vahvistettu",
    intro: "Hei {nimi}, kiitos varauksesta! Tässä varauksesi tiedot.",
    groupIntro: "Hei {nimi}, kiitos varauksesta! Varasit {aikoja} aikaa. Tässä kaikkien aikojen tiedot.",
    closing: "Tervetuloa!",
  },
  cancellation: {
    subject: "Varaus peruttu",
    title: "Varauksesi on peruttu",
    intro: "Hei {nimi}, alla oleva varaus on peruttu.",
    closing: "Voit varata uuden ajan osoitteessa {ajanvaraus} tai ottaa yhteyttä: {yhteystiedot}",
  },
};

/** Empty or missing texts use the defaults; required texts can never go blank. */
export function emailTexts(c: { confirmation?: Partial<EmailContent["confirmation"]>; cancellation?: Partial<EmailContent["cancellation"]> } | undefined): EmailContent {
  const pick = <G extends keyof EmailContent>(group: G): EmailContent[G] => {
    const d = emailDefaults[group] as Record<string, string>;
    const v = (c?.[group] ?? {}) as Record<string, string | undefined>;
    return Object.fromEntries(Object.keys(d).map((k) => [k, v[k]?.trim() || d[k]])) as EmailContent[G];
  };
  return { confirmation: pick("confirmation"), cancellation: pick("cancellation") };
}

/** Replaces {name} placeholders; unknown ones are left as typed. */
export function fill(text: string, values: Record<string, string>): string {
  return text.replace(/\{([a-zäö]+)\}/g, (m, k: string) => values[k] ?? m);
}
