/**
 * Booking texts. Booking rules (services, durations, buffers, opening hours,
 * blocks, notice period, booking window) live in the database and are edited
 * in the admin panel (/admin/kalenteri, /admin/palvelut).
 */

/** Canonical business time zone. Must match the database (see migrations). */
export const BOOKING_TIME_ZONE = "Europe/Helsinki";

export const bookingTexts = {
  meta: {
    title: "Ajanvaraus",
    description: "Varaa aika opinto-ohjaukseen, fysioterapiaan, yksilövalmennukseen tai maksuttomaan tutustumiskeskusteluun.",
  },
  heading: "Varaa aika",
  lead: "Valitse palvelu ja sinulle sopiva aika. Vahvistus tulee sähköpostiisi heti.",
  steps: ["Palvelu", "Päivä", "Aika", "Tiedot", "Tarkistus"],
  cancellation:
    "Jos haluat perua tai siirtää aikasi, ilmoita siitä viimeistään 24 tuntia ennen yhteydenottolomakkeella tai vastaamalla vahvistusviestiin.",
  organisationNote: "Koulutukset, luennot ja ryhmät sovitaan erikseen.",
  unavailable: "Ajanvaraus ei ole juuri nyt käytettävissä. Yritä hetken kuluttua uudelleen.",
  slotTaken: "Tämä aika varattiin juuri. Valitse toinen aika.",
  slotNotOpen: "Tämä aika ei ole enää vapaa. Valitse toinen aika.",
};
