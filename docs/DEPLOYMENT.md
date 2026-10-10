# Julkaisu ja ylläpito – runbook

> **Tuotantojulkaisu on automaattinen: jokainen `main`-haaraan yhdistetty muutos testataan ja julkaistaan Cloudflare Workers Buildsilla.**
> Käsin julkaisu (`npm run release:production`) on vain omistajan hätäpolku.
> `wrangler.jsonc` on vain paikalliseen käyttöön; tuotantoasetukset ovat tiedostossa `wrangler.production.jsonc`.
> Katso AGENTS.md ja docs/BOOKING_RELEASE_RUNBOOK.md ("Production deploy lock").

Koko sovellus on **yksi Cloudflare Worker** `uradynamo-webpages` (tili `16945ab3a63add670c69246f14f317a5`).
Älä luo toista Workeria, D1-kantaa, R2-bucketia tai jonoa: resurssit ovat jo olemassa.
Nykyinen tila ja historia: docs/CLOUDFLARE-MIGRATION.md.

## Resurssit

| Binding | Resurssi | Huom. |
| --- | --- | --- |
| `DB` | D1 `uradynamo-prod` (`00ef88e3-ae18-4769-9624-896b0d754316`) | EU-lainkäyttöalue, migraatiot `migrations/` |
| `MEDIA` | R2 `uradynamo-media-prod` | EU-lainkäyttöalue, vain Workerin kautta |
| `EMAIL_QUEUE` | Queue `uradynamo-email-prod` | tuottaja + kuluttaja, DLQ `uradynamo-email-dlq` |
| cron | `*/5 * * * *` | palauttaa jumiin jääneet sähköpostit jonoon |

Workerin muuttujat ja secretit (vain **nimet**, arvoja ei koskaan dokumentteihin, terminaaliin tai gitiin):

| Nimi | Tyyppi | Pakollinen |
| --- | --- | --- |
| `APP_BASE_URL` | var (`wrangler.production.jsonc`) | kyllä, `https://uradynamo.fi` |
| `TURNSTILE_SECRET_KEY` | secret | kyllä |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY` | secret (julkinen arvo, palautetaan `/api/config`) | kyllä |
| `RATE_LIMIT_SECRET` | secret | kyllä |
| `RESEND_API_KEY` | secret | sähköpostille |
| `EMAIL_FROM` | secret/var | sähköpostille (Resendissä varmennettu domain) |
| `ADMIN_EMAIL` | secret/var | sähköpostille ja ylläpidon kirjautumiselle |
| `EMAIL_REPLY_TO` | secret/var | valinnainen |

Ilman kolmea sähköpostiarvoa Worker toimii, mutta julkinen ajanvaraus ja ylläpidon kirjautuminen
vastaavat `email_not_configured`, ja yhteydenotot sekä sähköpostit odottavat D1:ssä.

Secretin asetus: `npx wrangler secret put RESEND_API_KEY --name uradynamo-webpages` (arvo kysytään).
Nimien tarkistus: `npx wrangler secret list --name uradynamo-webpages`.

## Julkaisu

Automaattinen: muutos PR:nä `main`-haaraan → Workers Builds ajaa `npm run ci:production:build`
(typecheck, lint, yksikkötestit, tuotantobuild) ja `npm run ci:production:deploy` (vartija →
deploy → tuotannon smoke → automaattinen rollback sovellusvirheessä). Ennen mergeä aja
paikallisesti `npm run test:fast` ja tarvittaessa `npm run test:admin` / `npm run test:booking:e2e`.
Tarkista lopuksi build-loki (`RELEASE OK … live as <versio>`). Migraatiot ovat erillinen
hallittu vaihe ennen julkaisua. Kaikki yksityiskohdat: docs/BOOKING_RELEASE_RUNBOOK.md.

Windowsissa OpenNext-build voi vaatia Git Bashin PATHiin; vaihtoehto: `bash scripts/build-cloudflare-linux.sh` (WSL/Linux).

## D1-migraatiot

Skeemaa muutetaan vain uusilla versioiduilla tiedostoilla `migrations/NNNN_kuvaus.sql`.
Älä koskaan aja käsin SQL:ää dashboardissa, älä muokkaa jo ajettua migraatiota äläkä poista/luo kantaa uudelleen.
Triggerien rungoissa käytä muotoa `SELECT RAISE(ABORT, '...') WHERE ehto;` (Wranglerin etäajo pilkkoo
`CASE … END;` -rakenteen väärin).

```bash
npx wrangler d1 info uradynamo-prod                      # tunniste ja jurisdiction eu
npx wrangler d1 migrations list DB --remote -c wrangler.production.jsonc              # odottavat migraatiot
npx wrangler d1 time-travel info uradynamo-prod          # kirjaa bookmark ennen ajoa
npx wrangler d1 migrations apply DB --remote -c wrangler.production.jsonc
```

## Ylläpidon tunnukset

- Migraatio `0004_admin_accounts.sql` luo oletustilin `admin@uradynamo.fi` (vain salasanan PBKDF2-tiiviste;
  salasana on annettu omistajalle erikseen). Tili vaatii salasanan vaihdon ensimmäisellä kirjautumisella.
  Aja migraatio ennen julkaisua (`npx wrangler d1 migrations apply DB --remote -c wrangler.production.jsonc`) ja tarkista heti
  julkaisun jälkeen, että omistaja kirjautuu ja vaihtaa salasanan.
- Kirjautuminen (POST) toimii vain kanonisessa osoitteessa `APP_BASE_URL` (https://uradynamo.fi), ja
  Turnstile-widget on rajattu samaan domainiin. Väliaikaisessa workers.dev-osoitteessa kirjautuminen ei toimi.
- **Salasanan nollaus ilman sähköpostia** (vain tekninen ylläpitäjä, Wrangler-tunnuksilla): laske uusi tiiviste
  paikallisesti ja aseta se, jolloin vaihto pakotetaan seuraavalla kirjautumisella:
  ```bash
  node --experimental-strip-types -e "import('./src/lib/cloudflare/password.ts').then(async m => console.log(await m.hashPassword(process.argv[1])))" '<väliaikainen salasana>'
  npx wrangler d1 execute DB --remote -c wrangler.production.jsonc --command "UPDATE admin_users SET password_hash = '<tiiviste>', must_change_password = 1, failed_attempts = 0, locked_until = NULL WHERE email = '<osoite>'"
  ```
  Toimita väliaikainen salasana omistajalle eri kanavaa pitkin kuin osoite. Älä tallenna sitä mihinkään.
- Kun Resend on käytössä, omistaja voi nollata salasanan itse kirjautumissivun linkillä *Unohditko salasanan?*.

## Palautus (rollback)

- Koodi: `npx wrangler deployments list --name uradynamo-webpages` ja
  `npx wrangler rollback <version-id> --name uradynamo-webpages`. Bindingit ja data säilyvät.
- Skeemavirhe: korjaa uudella eteenpäin-migraatiolla.
- Data: D1 Time Travel (`npx wrangler d1 time-travel restore uradynamo-prod --bookmark=<bookmark>`) vain
  vaikutusarvion jälkeen ja vasta kun nykyinen bookmark on kirjattu: palautus kumoaa myös myöhemmät varaukset.

## Tuotantovarmistus

`scripts/production-verify.ts` ajaa Workerin omat funktiot (varaus, yhteydenotto, media, API) oikeita
tuotantobindingeja vastaan, merkityllä testidatalla (`tuotantotesti@example.invalid`), ja poistaa kaiken
luomansa. Se tarkistaa mm. rinnakkaisvarauksen (1 onnistuu, toinen 409), 60 lukkoriviä, idempotenssin,
päällekkäisyyden eston, outboxin, jonon kuluttajan, R2-latauksen/korvauksen/poiston ja ylläpidon lukituksen.

```bash
npx wrangler d1 time-travel info uradynamo-prod          # kirjaa bookmark ensin
npx esbuild scripts/production-verify.ts --bundle --platform=node --format=esm \
  --packages=external --outfile=.wrangler/production-verify.mjs
node .wrangler/production-verify.mjs --confirm-production
```

Skripti olettaa, ettei sähköpostia ole määritetty. Kun Resend on käytössä, sen tilalla tehdään
alla oleva käsin tehtävä hyväksyntä.

## Domain

Kanoninen osoite on `https://uradynamo.fi`; `www.uradynamo.fi` ohjataan Workerissa pysyvästi (301)
apex-osoitteeseen polku ja kyselyparametrit säilyttäen. Kun `uradynamo.fi`-zone on tällä Cloudflare-tilillä:

1. Lisää `wrangler.production.jsonc`:iin
   `"routes": [{ "pattern": "uradynamo.fi", "custom_domain": true }, { "pattern": "www.uradynamo.fi", "custom_domain": true }]`
2. Yhdistä muutos PR:nä `main`iin; automaattinen julkaisu ottaa sen käyttöön. Cloudflare luo custom domainien DNS-tietueet ja TLS-sertifikaatit; muihin
   tietueisiin (MX, TXT) ei kosketa. Jos nimelle on jo ristiriitainen tietue, deploy pysähtyy: älä poista
   tietueita tarkistamatta, mihin ne kuuluvat.
3. Tarkista: `curl -I https://uradynamo.fi/`, `curl -I "https://www.uradynamo.fi/ajanvaraus?x=1"`
   (301 → `https://uradynamo.fi/ajanvaraus?x=1`), suora lataus `/ajanvaraus`, `/admin/login`, `/api/health`.
4. Aja varmistukset oikeaa domainia vastaan:
   `READINESS_BASE_URL=https://uradynamo.fi node scripts/readiness-smoke.mjs` ja
   `BASE_URL=https://uradynamo.fi node .wrangler/production-verify.mjs --confirm-production` (ks. yllä).
   Tarkista, että `https://uradynamo.fi/robots.txt` sallii indeksoinnin ja ettei vastauksissa ole `X-Robots-Tag`-otsaketta.
5. Poista väliaikainen osoite: `"workers_dev": false` `wrangler.production.jsonc`:ssa (PR `main`iin, automaattinen julkaisu).
   (`https://uradynamo-webpages.t3jato02.workers.dev` on käytössä vain tuotantovarmennukseen, on noindex
   eikä hyväksy kirjoituksia, koska POST-pyynnöt on sidottu osoitteeseen `https://uradynamo.fi`.)

## Resendin käyttöönotto (viimeinen vaihe)

1. Varmenna `uradynamo.fi` Resendissä (DNS-tietueet Cloudflaressa; älä muuta olemassa olevia MX-tietueita).
2. `npx wrangler secret put RESEND_API_KEY --name uradynamo-webpages`
3. `npx wrangler secret put EMAIL_FROM --name uradynamo-webpages` (esim. `UraDynamo <ajanvaraus@uradynamo.fi>`)
4. `npx wrangler secret put ADMIN_EMAIL --name uradynamo-webpages`
5. Valinnainen: `npx wrangler secret put EMAIL_REPLY_TO --name uradynamo-webpages`
6. Secretin asetus julkaisee uuden version automaattisesti; uutta deployta ei tarvita. Tarkista
   `/api/config` → `"emailConfigured": true`.
7. Tee yksi oikea testivaraus omalla osoitteella → asiakkaan vahvistus (ja .ics) saapuu.
8. Omistajan ilmoitus uudesta varauksesta saapuu `ADMIN_EMAIL`-osoitteeseen.
9. Lähetä yhteydenotto → ilmoitus saapuu, Reply-To on lähettäjä.
10. `/admin/login` → linkki saapuu, kirjautuminen toimii, linkki ei toimi toista kertaa, uloskirjautuminen toimii.
11. Ylläpidossa: testivarauksen peruutus → peruutusviesti saapuu; outbox-näkymässä viestit `sent`.
12. Jos ennen käyttöönottoa kertyi odottavia viestejä, ne lähtevät 5 minuutin sisällä (cron).
13. Tarkista Workerin lokit (ei henkilötietoja) ja että DLQ `uradynamo-email-dlq` on tyhjä.
14. Vasta näiden jälkeen migraation tila on PASS (docs/CLOUDFLARE-MIGRATION.md).
