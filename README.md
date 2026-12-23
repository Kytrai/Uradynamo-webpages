# uradynamo.fi

UraDynamo Oy:n verkkosivusto: *Osaamista, hyvinvointia ja suuntaa tulevaisuuteen.*

Next.js 16 (App Router, TypeScript) · Tailwind CSS 4 · yksi Cloudflare Worker (OpenNext) ·
Cloudflare D1, R2, Queues ja Turnstile · Resend (sähköposti).

- **Ajanvaraus**: tietokantavetoinen, tuplavaraukset estetty tietokannassa, testattu (docs/BOOKING.md)
- **Ylläpito /admin**: sisällönhallinta (luonnos/julkaisu, esikatselu, versiot, kuvat, galleriat,
  videot) ja kalenterin hallinta (docs/ADMIN.md); kirjautuminen sähköpostin kertakäyttölinkillä
- **Julkaisu ja ylläpito**: docs/DEPLOYMENT.md (runbook) ja docs/CLOUDFLARE-MIGRATION.md (tila, resurssit, historia)
- **Hidas tila (Slow Mode)**: paikallinen testityökalu, joka hidastaa sivuston n. 3× tai 10× (docs/SLOW_MODE.md); **päällä tuotannossa omistajan pyynnöstä 18.12.2026 alkaen, 20× 22.12.2026 alkaen, vain osan päivästä vaihtuvin aikavälein**

## Sivut

| Polku | Sisältö |
| --- | --- |
| `/` | etusivu: hero, neljä palvelualuetta, ajatus, asiantuntija, CTA:t |
| `/ura-ja-osaaminen`, `/opetus-ja-koulutus`, `/fysioterapia-ja-toimintakyky`, `/liike-ja-hyvinvointi` | palvelusivut |
| `/uradynamo` | asiantuntija- ja yritysesittely |
| `/ajanvaraus` | oma ajanvaraus (palvelu → päivä → aika → tiedot → tarkistus → vahvistus) |
| `/yhteystiedot` | yhteydenottolomake |
| `/tietosuoja`, `/ajanvarausehdot` | juridiset sivut |
| `/admin` | ylläpito (vain kirjautunut ylläpitäjä) |

## Arkkitehtuuri

```
selain ──▶ Cloudflare Worker uradynamo-webpages (worker.ts)
             ├─ /api/*    D1-rajapinta (src/lib/cloudflare/api.ts), ei koskaan Next.js-sivuja
             ├─ /media/*  R2-tiedostot (immutable-avaimet)
             ├─ muut      Next.js-sivut (OpenNext) + staattiset tiedostot
             ├─ queue     EMAIL_QUEUE-kuluttaja ──▶ Resend
             └─ cron      5 min: jumiin jääneet sähköpostit takaisin jonoon
```

Bindingit: `DB` → D1 `uradynamo-prod` (EU), `MEDIA` → R2 `uradynamo-media-prod` (EU),
`EMAIL_QUEUE` → `uradynamo-email-prod` (DLQ `uradynamo-email-dlq`). D1 on ainoa totuuden lähde.

```
worker.ts               Workerin sisääntulo: API, media, www→apex, jonot ja cron
src/lib/cloudflare/     D1-ajanvaraus, outbox, kirjautuminen, sisältö, media, videot, turvallisuus
src/lib/cms/            sisältömalli, sanitointi, julkisen sisällön luku
src/content/            oletussisältö ja kuvat (docs/CONTENT.md)
src/app/                sivut; api/[...path] ajaa saman D1-rajapinnan `next dev` -tilassa
src/components/         UI (brand/, layout/, home/, service/, booking/, contact/, admin/, ui/)
migrations/             versioidut D1-migraatiot (taulut, constraintit, triggerit)
tests/unit/             Vitest; D1/R2-testit ajetaan oikeassa workerd-ajoympäristössä (Miniflare)
tests/public-readiness/ Playwright-tarkistukset paikallista Workeria vastaan
scripts/                preflight, paikallinen smoke, tuotantovarmistus
```

## Kehitys

```bash
npm ci
cp .env.example .dev.vars           # paikalliset arvot (ei koskaan oikeita salaisuuksia gitiin)
npm run db:migrate:local            # D1-migraatiot paikalliseen kantaan
npm run dev                         # Next.js + paikalliset Cloudflare-bindingit
```

Ilman `RESEND_API_KEY`/`EMAIL_FROM`/`ADMIN_EMAIL`-arvoja sovellus toimii, mutta julkinen ajanvaraus
ja ylläpidon kirjautuminen ovat pois päältä (`email_not_configured`), ja yhteydenotot tallentuvat D1:een.

## Laatutarkistukset

```bash
npm run typecheck
npm run lint
npm test                            # kaikki Vitest-testit (ml. D1/R2 workerdissä, rinnakkaisvaraukset)
npm run build:cloudflare            # oikea Worker-build (OpenNext)
SMOKE_PORT=8799 node scripts/local-smoke.mjs   # tuore D1, Worker HTTP-smoke (vaatii buildin)
```

## Tietoturva lyhyesti

- Salaisuudet ovat Workerin secrettejä; selaimelle annetaan vain julkinen Turnstile-avain (`/api/config`).
- Kaikki syötteet validoidaan palvelimella (Zod); julkiset lomakkeet suojaa Turnstile (palvelinpuolinen
  tarkistus), same-origin-tarkistus ja IP-tiivisteeseen perustuva rate limit (säilytys enintään 24 h).
- Tuplavaraus on estetty tietokannassa: minuuttikohtaiset UNIQUE-lukot ja päällekkäisyystriggeri
  samassa transaktiossa varauksen kanssa.
- Ylläpito: kertakäyttöinen sähköpostilinkki (vain tiiviste tallennetaan), palvelinpuolinen istunto
  `__Host-`-evästeessä (Secure, HttpOnly, SameSite=Strict), CSRF-token ja Origin-tarkistus
  muutoksissa; rich text sanitoidaan; kuvien ja videoiden tyyppi tarkistetaan sisällöstä.
- Ei seurantaevästeitä, joten evästebanneria ei tarvita.
