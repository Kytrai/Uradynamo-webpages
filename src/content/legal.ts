/**
 * Settings used by the privacy notice (/tietosuoja) and booking terms
 * (/ajanvarausehdot). Review with the company before final launch.
 */
export const legal = {
  /** Date shown as "Päivitetty". Update whenever the texts change. */
  privacyUpdated: "28.10.2026",
  termsUpdated: "5.10.2026",
  /** Booking retention criterion; an exact period requires controller approval. */
  bookingRetention: "varauksen toteuttamisen sekä siihen liittyvien mahdollisten selvitys- ja lakisääteisten velvoitteiden edellyttämän ajan",
  /** Contact retention criterion; an exact period requires controller approval. */
  contactRetention: "yhteydenoton käsittelyn ja siihen liittyvän perustellun jatkoyhteydenpidon edellyttämän ajan",
  /** Cloudflare D1 database and R2 storage are created in the EU jurisdiction. */
  databaseRegion: "EU (Cloudflaren EU-lainkäyttöalue)",
  /** Cancellation notice required, in hours. */
  cancellationHours: 24,
};
