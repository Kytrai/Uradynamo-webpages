/**
 * Booking rules and texts. Services and weekly opening hours live in the
 * database (Supabase: `services`, `availability_rules`,
 * `availability_exceptions`) so they can be changed without a deploy.
 */
export const bookingSettings = {
  /** All booking times are wall-clock times in this zone. */
  timeZone: "Europe/Helsinki",
  /** Start times are offered on this grid, in minutes (e.g. 09:00, 09:30…). */
  slotStepMinutes: 30,
  /** Earliest bookable start, in hours from now. */
  minNoticeHours: 12,
  /** How far ahead bookings are accepted, in days. */
  maxDaysAhead: 60,
  /** Status given to new bookings: "confirmed" or "pending". */
  defaultStatus: "confirmed" as "confirmed" | "pending",
};

export const bookingTexts = {
  meta: {
    title: "Ajanvaraus",
    description: "Varaa aika uraohjaukseen, fysioterapiaan, yksilövalmennukseen tai maksuttomaan tutustumiskeskusteluun.",
  },
  heading: "Varaa aika",
  lead: "Valitse palvelu ja sinulle sopiva aika. Vahvistus tulee sähköpostiisi heti.",
  steps: ["Palvelu", "Päivä", "Aika", "Tiedot", "Tarkistus"],
  cancellation:
    "Jos haluat perua tai siirtää aikasi, ilmoita siitä viimeistään 24 tuntia ennen yhteydenottolomakkeella tai vastaamalla vahvistusviestiin.",
  organisationNote: "Koulutukset, luennot ja ryhmät sovitaan erikseen.",
  unavailable:
    "Ajanvaraus ei ole juuri nyt käytettävissä. Ota yhteyttä yhteydenottolomakkeella, niin sovitaan aika.",
};
