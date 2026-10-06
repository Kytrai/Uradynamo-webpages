# uradynamo.fi

UraDynamo Oy:n verkkosivusto: *Osaamista, hyvinvointia ja suuntaa tulevaisuuteen.*

Cloudflare-migraation tilanne, nykyiset resurssit ja varmennetut kehityskomennot:
[CLOUDFLARE-MIGRATION.md](docs/CLOUDFLARE-MIGRATION.md). Tuotantoon siirtyminen odottaa
R2:n käyttöönottoa ja sähköpostipalvelun asetuksia. Alla olevat Supabase-ohjeet
säilytetään vanhan toteutuksen varmistusta ja hallittua poistamista varten.

Next.js 16 (App Router, TypeScript) · Tailwind CSS 4 · Supabase (Postgres, Auth, Storage) · Resend · Cloudflare Workers.

- **Ajanvaraus**: tuotantotasoinen, tietokantavetoinen ja testattu (docs/BOOKING.md)
- **Ylläpito /admin**: sisällönhallinta (luonnos/julkaisu, esikatselu, versiot, kuvat, kuvagalleriat ja videot) ja kalenterin hallinta (docs/ADMIN.md)

## Sivut

| Polku | Sisältö |
| --- | --- |
| `/` | etusivu: hero, neljä palvelualuetta, ajatus, asiantuntija, CTA:t |
| `/ura-ja-osaaminen`, `/opetus-ja-koulutus`, `/fysioterapia-ja-toimintakyky`, `/liike-ja-hyvinvointi` | palvelusivut |
| `/uradynamo` | asiantuntija- ja yritysesittely |
| `/ajanvaraus` | oma ajanvaraus (palvelu → päivä → aika → tiedot → tarkistus → vahvistus) |
| `/yhteystiedot` | yhteydenottolomake |
| `/tietosuoja`, `/ajanvarausehdot` | juridiset sivut |
| `/admin` | ylläpito (vain kirjautuneet ylläpitäjät) |

## Rakenne

```
src/content/      oletussisältö (CMS:n lähtötilanne) ja kuvat (docs/CONTENT.md)
src/lib/cms/      sisältömalli, luonnos/julkaisu, media, sanitointi
src/lib/booking/  ajanvaraus: repository, atominen luonti, outbox
src/lib/admin/    Supabase Auth -kirjautuminen ja admin-oikeuden tarkistus
src/app/          sivut, API-reitit (api/booking, api/contact), sitemap, robots, OG-kuva
src/components/   UI (brand/, layout/, home/, service/, booking/, contact/, ui/)
src/lib/          ajanvarauslogiikka, tietokanta, sähköposti, validointi, rate limit
supabase/         migraatiot (taulut, constraintit, triggerit, RLS, Storage) ja seed-data
tests/            unit- ja integraatiotestit (Vitest), E2E (Playwright)
docs/             DEPLOYMENT.md (Supabase, Resend, Cloudflare), CONTENT.md
```

## Kehitys

```bash
npm install
npx supabase start             # paikallinen Supabase (Docker): Postgres, Auth, Storage, API
npx supabase status -o env     # avaimet → .env.local (ks. .env.example), EMAIL_TRANSPORT=log
ADMIN_EMAIL=… ADMIN_PASSWORD=… npm run admin:create   # (lisää myös SUPABASE_*/DATABASE_URL)
npm run dev
```

## Laatutarkistukset

```bash
npm run typecheck
npm run lint
npm test                     # yksikkötestit
npm run test:integration     # oikea Supabase: TEST_DATABASE_URL, TEST_SUPABASE_URL, TEST_SUPABASE_ANON_KEY, TEST_SUPABASE_SERVICE_ROLE_KEY
npm run build
npm run test:e2e             # selain (desktop + mobiili), paikallinen Supabase + Resend-mock
npm run verify:production    # tuotantovarmistus (ks. docs/BOOKING.md)
```

## Tietoturva lyhyesti

- Salaisuudet vain palvelimella (`src/lib/env.ts` on `server-only`), ei `NEXT_PUBLIC_`-avaimia.
- Kaikki syötteet validoidaan palvelimella (Zod). Lomakkeissa on honeypot,
  minimitäyttöaika, same-origin-tarkistus ja IP-pohjainen rate limit (tiivisteenä, säilytys enintään 24 h).
- Supabasessa RLS on päällä kaikissa tauluissa; julkinen API näkee vain aktiiviset palvelut eikä voi
  kutsua sisäisiä funktioita (testattu oikeaa Supabase-APIa vastaan).
- Tuplavaraus on estetty tietokannan exclusion constraintilla ja kalenterilukolla (race-condition-turvallinen).
- Ylläpito: Supabase Auth + palvelinpuolinen admin-roolin tarkistus jokaisessa sivussa, actionissa ja
  API-kutsussa; ei julkista rekisteröitymistä; rich text sanitoidaan; kuvat validoidaan ja uudelleenkoodataan; videoiden tiedostotyyppi tarkistetaan
  sisällöstä, ja upotukset on rajattu YouTubeen ja Vimeoon.
- Ei seurantaevästeitä, joten evästebanneria ei tarvita.
