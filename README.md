# uradynamo.fi

UraDynamo Oy:n verkkosivusto: *Osaamista, hyvinvointia ja suuntaa tulevaisuuteen.*

Next.js 16 (App Router, TypeScript) · Tailwind CSS 4 · Supabase Postgres · Resend · Vercel.

## Sivut

| Polku | Sisältö |
| --- | --- |
| `/` | etusivu: hero, neljä palvelualuetta, ajatus, asiantuntija, CTA:t |
| `/ura-ja-osaaminen`, `/opetus-ja-koulutus`, `/fysioterapia-ja-toimintakyky`, `/liike-ja-hyvinvointi` | palvelusivut |
| `/uradynamo` | asiantuntija- ja yritysesittely |
| `/ajanvaraus` | oma ajanvaraus (palvelu → päivä → aika → tiedot → tarkistus → vahvistus) |
| `/yhteystiedot` | yhteydenottolomake |
| `/tietosuoja`, `/ajanvarausehdot` | juridiset sivut |

## Rakenne

```
src/content/      kaikki tekstit, yhteystiedot ja kuvat (docs/CONTENT.md)
src/app/          sivut, API-reitit (api/booking, api/contact), sitemap, robots, OG-kuva
src/components/   UI (brand/, layout/, home/, service/, booking/, contact/, ui/)
src/lib/          ajanvarauslogiikka, tietokanta, sähköposti, validointi, rate limit
supabase/         migraatiot (taulut, constraintit, RLS) ja seed-data
tests/            unit- ja integraatiotestit (Vitest), E2E (Playwright)
docs/             DEPLOYMENT.md (Supabase, Resend, Vercel, Cloudflare), CONTENT.md
```

## Kehitys

```bash
cp .env.example .env.local     # täytä DATABASE_URL; EMAIL_TRANSPORT=log kehityksessä
npm install
npm run db:migrate -- --seed   # luo taulut ja perusdatan
npm run dev
```

## Laatutarkistukset

```bash
npm run typecheck
npm run lint
npm test                                   # unit; integraatiotestit kun TEST_DATABASE_URL on asetettu
TEST_DATABASE_URL=postgres://... npm test  # + tietokanta: tuplavaraus, RLS, rate limit
npm run build
npm run test:e2e                           # käynnistää next startin (aja build ensin)
```

## Tietoturva lyhyesti

- Salaisuudet vain palvelimella (`src/lib/env.ts` on `server-only`), ei `NEXT_PUBLIC_`-avaimia.
- Kaikki syötteet validoidaan palvelimella (Zod). Lomakkeissa on honeypot,
  minimitäyttöaika, same-origin-tarkistus ja IP-pohjainen rate limit (tiivisteenä, säilytys enintään 24 h).
- Supabasessa RLS on päällä kaikissa tauluissa; julkinen API näkee vain aktiiviset palvelut.
- Tuplavaraus on estetty tietokannan exclusion constraintilla (race-condition-turvallinen).
- Ei seurantaevästeitä, joten evästebanneria ei tarvita.
