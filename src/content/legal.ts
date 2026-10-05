/**
 * Settings used by the privacy notice (/tietosuoja) and booking terms
 * (/ajanvarausehdot). Review with the company before final launch.
 */
export const legal = {
  /** Date shown as "Päivitetty". Update whenever the texts change. */
  privacyUpdated: "5.10.2026",
  termsUpdated: "5.10.2026",
  /** Booking data retention after the appointment date. */
  bookingRetention: "24 kuukautta varatun ajan jälkeen",
  /** Contact message retention. */
  contactRetention: "enintään 24 kuukautta viimeisestä yhteydenpidosta",
  /** Supabase project region. Choose an EU region when creating the project. */
  databaseRegion: "EU (Supabase-projektin alue valitaan EU:sta)",
  /** Cancellation notice required, in hours. */
  cancellationHours: 24,
};
