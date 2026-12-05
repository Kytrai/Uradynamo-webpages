import { bookingTexts } from "@/content/booking";
import type { ContentOf, Fields } from "./fields";

/**
 * Ajanvaraus (/ajanvaraus) texts as an editable page. Booking rules
 * (services, durations, opening hours) are edited under Ajanvaraus in the
 * admin panel; the cancellation rule stays in code with the booking terms.
 */
export const bookingPageFields = {
  eyebrow: { type: "text", label: "Pieni yläotsikko", max: 60 },
  heading: { type: "text", label: "Otsikko", max: 120 },
  lead: {
    type: "textarea",
    label: "Ingressi",
    help: "Näkyy, kun ajanvaraus on käytössä.",
    max: 300,
    rows: 2,
  },
  steps: {
    type: "group",
    label: "Vaiheiden nimet",
    help: "Näkyvät edistymispalkissa varauksen aikana.",
    fields: {
      service: { type: "text", label: "1. vaihe (palvelun valinta)", max: 30 },
      date: { type: "text", label: "2. vaihe (päivä)", max: 30 },
      time: { type: "text", label: "3. vaihe (aika)", max: 30 },
      details: { type: "text", label: "4. vaihe (yhteystiedot)", max: 30 },
      review: { type: "text", label: "5. vaihe (tarkistus)", max: 30 },
    },
  },
  organisationNote: {
    type: "text",
    label: "Huomautus palvelulistan alla",
    help: "Esim. koulutuksista ja ryhmistä. Perään tulee linkki yhteydenottoon.",
    max: 200,
  },
  organisationLink: { type: "text", label: "Huomautuksen linkin teksti", max: 40 },
  messages: {
    type: "group",
    label: "Ilmoitukset",
    fields: {
      unavailable: {
        type: "textarea",
        label: "Kun ajanvaraus ei ole käytettävissä",
        max: 300,
        rows: 2,
      },
      unavailableButton: { type: "text", label: "Painike silloin", max: 40 },
      slotTaken: { type: "text", label: "Kun joku ehti varata saman ajan", max: 200 },
      slotNotOpen: { type: "text", label: "Kun aika ei ole enää vapaa", max: 200 },
    },
  },
  seo: {
    type: "group",
    label: "Hakukoneasetukset",
    help: "Miltä sivu näyttää Googlessa ja kun linkki jaetaan somessa. Tyhjä kenttä = oletus.",
    advanced: true,
    fields: {
      title: { type: "text", label: "Otsikko hakutuloksissa", max: 70 },
      description: { type: "textarea", label: "Kuvaus hakutuloksissa", max: 170, rows: 3 },
      ogImage: { type: "image", label: "Jakokuva (somessa näkyvä kuva)" },
    },
  },
} as const satisfies Fields;

export type BookingPageContent = ContentOf<typeof bookingPageFields>;

const [service, date, time, details, review] = bookingTexts.steps;

export const bookingPageDefaults: BookingPageContent = {
  eyebrow: "Ajanvaraus",
  heading: bookingTexts.heading,
  lead: bookingTexts.lead,
  steps: { service, date, time, details, review },
  organisationNote: bookingTexts.organisationNote,
  organisationLink: "Ota yhteyttä",
  messages: {
    unavailable: bookingTexts.unavailable,
    unavailableButton: "Ota yhteyttä",
    slotTaken: bookingTexts.slotTaken,
    slotNotOpen: bookingTexts.slotNotOpen,
  },
  seo: { title: bookingTexts.meta.title, description: bookingTexts.meta.description, ogImage: "" },
};

/** Texts the client-side booking flow needs. Empty fields fall back to the defaults. */
export type BookingFlowTexts = {
  steps: string[];
  organisationNote: string;
  organisationLink: string;
  unavailable: string;
  slotTaken: string;
  slotNotOpen: string;
  cancellation: string;
};

const or = (value: string, fallback: string) => value || fallback;

export function bookingFlowTexts(c: BookingPageContent): BookingFlowTexts {
  const d = bookingPageDefaults;
  return {
    steps: (["service", "date", "time", "details", "review"] as const).map((k) => or(c.steps[k], d.steps[k])),
    organisationNote: c.organisationNote,
    organisationLink: or(c.organisationLink, d.organisationLink),
    unavailable: or(c.messages.unavailable, d.messages.unavailable),
    slotTaken: or(c.messages.slotTaken, d.messages.slotTaken),
    slotNotOpen: or(c.messages.slotNotOpen, d.messages.slotNotOpen),
    cancellation: bookingTexts.cancellation,
  };
}
