# Ajanvarausjärjestelmä – arkkitehtuuri, takuut ja ylläpito

Ajanvaraus on sivuston kriittisin toiminto. Tämä dokumentti kuvaa, miten se on rakennettu
fail-safe-periaatteella ja miten sen toiminta varmistetaan. Koodi: `src/lib/cloudflare/booking.ts`
(yksittäiset varaukset ja saatavuuslaskenta), `src/lib/cloudflare/recurrence.ts` (sarjat, ryhmät, estot),
skeema: `migrations/0001_cloudflare.sql` + `migrations/0005_recurring_calendar.sql`
+ `migrations/0008_meeting_methods.sql` (tapaamistavat).

## Periaatteet

1. **D1 on ainoa totuus.** Vapaat ajat lasketaan palvelimella D1:n tiedoista (palvelun kesto ja
   puskurit, asetukset, viikkosäännöt, poikkeukset, vahvistetut varaukset, ennakkoaika, varaushorisontti).
   Sama laskenta ajetaan uudelleen varausta tallennettaessa. Selain ei koskaan päätä saatavuudesta.
2. **Onnistuminen näytetään vasta commitin jälkeen.** API palauttaa 201/200 vasta, kun D1-transaktio
   on tallennettu. Epäselvässä tilanteessa selain kysyy tilan palvelimelta (`/api/booking/status`).
3. **Tuplavaraus on mahdoton tietokantatasolla.** Varaus, sen minuuttilukot (`booking_slot_locks`,
   UNIQUE `resource + slot_start_utc`, yksi rivi jokaiselle varatulle UTC-minuutille puskurit mukaan
   lukien), sähköpostien outbox-rivit ja audit-rivi kirjoitetaan **yhdessä D1-batchissa (transaktio)**.
   Jos yksikin lukko on jo varattu, koko batch perutaan ja vastaus on 409. Lisäksi
   `booking_no_overlap`-triggeri hylkää päällekkäiset aikavälit ja muuttuneen kalenterin
   (`CALENDAR_CHANGED`, revisio kasvaa aina kun säännöt, poikkeukset, palvelut tai asetukset muuttuvat).
4. **Idempotenssi.** Jokaisella varauspyynnöllä on selaimen luoma UUID-avain (`idempotency_key`, UNIQUE)
   ja pyynnön tiiviste. Sama avain palauttaa saman varauksen; eri sisältö samalla avaimella hylätään (409).
5. **Sähköposti ei voi kaataa varausta.** Viestit tallennetaan samassa transaktiossa `email_outbox`-tauluun
   ja lähetetään jonon kautta commitin jälkeen. Varaus on olemassa, vaikka Resend tai jono olisi poissa.
6. **Epäselvässä tilanteessa estetään varaus** mieluummin kuin luodaan mahdollisesti virheellinen varaus.

Ylläpidon luomat varaukset käyttävät täsmälleen samaa `createD1Booking`-polkua. Peruutus asettaa tilan
`cancelled`, ja triggeri vapauttaa varauksen lukot samassa lauseessa. Ajan siirto on tietokannassa
estetty (`booking_interval_immutable`), kunnes atominen korvaava toteutus on tehty.

## Varauksen kulku

```
selain                     Worker (src/lib/cloudflare)                 D1
──────                     ───────────────────────────                 ──
valitse aika ─GET /api/booking/availability─▶ availabilityRange() ──▶ (laskenta)
vahvista ─POST /api/booking─▶ sähköposti määritetty? (muuten 503 email_not_configured)
  idempotencyKey             validointi (Zod), rate limit, Turnstile
  turnstileToken             olemassa oleva avain? → palauta sama varaus
                             availableTimes() uudelleen, UTC-aikaväli Europe/Helsinki-säännöillä
                             batch: INSERT bookings + booking_slot_locks + email_outbox ×2 + audit_log
       ◀── 201 + varaus ──── EMAIL_QUEUE.send() (epäonnistuminen ei haittaa: cron palauttaa jonoon)
                             queue-kuluttaja ──▶ Resend (Idempotency-Key: <tapahtuma>/<id>)
```

| Tilanne | Vastaus | Viesti |
| --- | --- | --- |
| Aika varattiin juuri | 409 `slot_taken` | Tämä aika varattiin juuri. Valitse toinen aika. |
| Aika ei ole enää auki | 409 `slot_not_open` | Tämä aika ei ole enää vapaa. Valitse toinen aika. |
| Sähköpostia ei ole määritetty | 503 `email_not_configured` | Ajanvaraus ei ole juuri nyt käytettävissä. |
| Tietokanta ei vastaa | 503 | Ajanvaraus ei ole juuri nyt käytettävissä. Yritä hetken kuluttua uudelleen. |
| Sähköposti/jono epäonnistuu | 201 (varaus onnistui) | Vahvistus näytetään; viesti lähtee uudelleenyrityksellä |
| Verkko katkeaa / timeout | selain toistaa samalla avaimella, sitten tarkistaa tilan | Ei koskaan oletettua onnistumista |

**Ennen kuin sähköposti on määritetty** julkinen ajanvaraus on suljettu: varaussivu näyttää
"ei käytettävissä" -viestin eikä lupaa vahvistusviestiä, koska asiakas ei saisi vahvistusta eikä
omistaja tietoa uudesta varauksesta.

## Aikavyöhykkeet

Kanoninen aikavyöhyke on **Europe/Helsinki**; hetket tallennetaan UTC-millisekunteina. Muunnokset tehdään
Temporal-kirjaston IANA-aikavyöhyketiedoilla, ei käsin laskettuina sääntöinä. Kesäaikaan siirtymisen
puuttuva tunti ja syksyn kahdesti esiintyvä tunti hylätään. "Tänään" ja ennakkoaika lasketaan Helsingin ajassa.

## Sähköpostit (outbox)

- Tilat: `pending` → `sending` (lease) → `sent` / `failed` / `uncertain`. Lease estää kahta kuluttajaa
  lähettämästä samaa viestiä.
- Väliaikainen virhe: eksponentiaalinen viive (1 min → 60 min), 10 yrityksen jälkeen `failed`.
  Pysyvä 4xx-virhe: heti `failed`. Molemmat näkyvät ylläpidossa (`/api/admin/outbox`).
- Resendin idempotenssiavain on deterministinen (`booking-confirmation/<id>`, `booking-admin/<id>`,
  `contact/<id>`, `admin-login/<id>`), joten uusinta ei lähetä viestiä kahdesti.
- Resend säilyttää idempotenssiavaimet 24 h: jos toimitus on epäselvä yli 23 h ensimmäisestä yrityksestä,
  tila on `uncertain` eikä automaattista uudelleenlähetystä tehdä. Tarkista Resendistä ennen käsin lähetystä.
- Ilman sähköpostiasetuksia kuluttaja ja cron eivät koske riveihin: ne pysyvät `pending`-tilassa ilman
  käytettyjä yrityksiä ja lähtevät normaalisti, kun Resend on määritetty.
- Omistajalle menevien viestien vastaanottaja on `owner`, joka korvataan `ADMIN_EMAIL`-arvolla vasta
  lähetyshetkellä. Vastaanottajaa ei koskaan oteta selaimelta.
- Lokeihin tai tietokantaan ei tallenneta palveluntarjoajan vastauksia, salaisuuksia eikä henkilötietoja.

## Testit

```bash
npm test                                         # Vitest: D1/R2 oikeassa workerdissä (Miniflare)
npm run build:cloudflare && SMOKE_PORT=8799 node scripts/local-smoke.mjs   # Worker HTTP-smoke
```

Keskeiset testit (`tests/unit/cloudflare*.test.ts`, `scripts/local-smoke.mjs`):

- kaksi rinnakkaista varausta samaan aikaan → täsmälleen 1 varaus ja 60 lukkoriviä 60 min palvelulle,
  toinen saa 409 (palvelukerros, bundlattu Worker HTTP:n yli ja paikallinen Worker)
- päällekkäinen eri alkuaika, menneisyys, aukiolon ulkopuolella, lomapäivä, kesto ja puskurit
- kesä- ja talviajan siirtymät, olematon ja moniselitteinen paikallinen aika
- sama avain → sama varaus; muutettu sisältö samalla avaimella → 409
- outbox-rivin epäonnistuminen kumoaa koko transaktion (ei orpoja lukkoja)
- Resend- ja jonokatko: varaus säilyy, cron palauttaa jonoon, sama idempotenssiavain
- ei sähköpostiasetuksia: Worker terve, julkinen varaus ja kirjautuminen 503, rivit koskemattomina

## Toistuva kalenteri (sarjat, ryhmät, estot)

- **Sarja (`booking_series`)**: sääntö (N viikon välein, valitut viikonpäivät, päättymispäivä ja/tai
  kertojen määrä, enintään 40) + vakaa sarja-id. Jokainen esiintymä on oma `bookings`-rivi
  (`series_id`, `occurrence_index`), joten minuuttilukot, `booking_no_overlap`-triggeri ja
  revisiotarkistus suojaavat jokaista kertaa erikseen. Peruutus ei koskaan poista rivejä.
- **Ryhmä (`booking_groups`)**: yksi pyyntö, useampi eksplisiittinen aika (2–20). Kaikki tai ei mitään,
  myös saman pyynnön sisäinen päällekkäisyys tarkistetaan (`overlap_in_request`).
- **Estot**: kertaluonteinen (`availability_blocks`, UTC-hetket) ja toistuva
  (`availability_block_series` + `availability_block_exceptions`/`skipped`). Estot suodattavat vapaita
  aikoja laskennassa; mitään ei poisteta. Molemmat suunnat on varmistettu tietokannassa:
  varaus eston päälle hylätään (`BLOCKED`), esto varauksen päälle hylätään
  (`BLOCK_CONFLICT` / `BLOCK_SERIES_CONFLICT`).
- **Sarjan poikkeukset (`booking_series_exceptions`)**: audit-jälki jokaisesta peruutetusta
  esiintymästä. Peruutustilat: yksi kerta (`single`), tämä ja tulevat (`future`, sarja katkaistaan
  `recurrence_end_date`-päivämäärällä) sekä koko sarja (`all`). Menneet esiintymät säilyvät aina.
- **Sarjan luonti**: kaikki esiintymät lasketaan ensin (`expandRecurrence`), jokainen tarkistetaan
  `availableTimes`-laskennalla, konfliktit palautetaan rakenteisena
  (`409 series_conflict` + `{ conflicts: [{ date, time, reason }], occurrenceCount }`), eikä mitään
  kirjoiteta ennen kuin kaikki mahtuvat. Lopuksi yksi D1-batch (transaktio): sarja + varaukset +
  lukot + 2 outbox-riviä (kooste asiakkaalle ja omistajalle) + audit. Esiintymät kantavat revisiota
  `revision + 1`, koska sarjan oma insert kasvattaa revision ensin samassa batchissa.
- Ylläpidon reitit: `POST /api/admin/booking-series`, `GET /api/admin/booking-series/:id`,
  `POST /api/admin/booking-series/:id/cancel` (`{ mode: single|future|all, date, reason? }`),
  `POST /api/admin/booking-groups`, `POST /api/admin/availability-blocks`,
  `POST /api/admin/availability-block-series`, `.../skip`, `.../cancel`.
  Julkinen varauspolku (`POST /api/booking`) on muuttumaton ja näkee estot automaattisesti.
- Testit: `tests/unit/recurrence.test.ts` (29 testiä), mukaan lukien fysioterapiaesimerkki
  torstaisin 12:00–13:00 15.10.–17.12. (10 kertaa).

## Ylläpidon kalenteri (`/admin/kalenteri`)

- Näkymät: Päivä (aikajana), Viikko (ruudukko työpöydällä, pinotut päivät mobiilissa) ja Lista.
  Näyttää vahvistetut, sarjat (`Sarja`-tunniste), estot, toistuvat estot ja perutut (himmennettyinä).
  "Siirry päivään" -kenttä hyppää suoraan päivään. Tapahtuman avaus näyttää tiedot ja toiminnot.
- **Luo aika**: Asiakasvaraus (nimi, sähköposti, puhelin valinnainen, palvelu → kesto, päivä, aika)
  tai Estä aika (päivä, alku–loppu, sisäinen syy). Toistuvuus: Ei toistu / Joka viikko /
  Joka toinen viikko / Mukautettu (N viikon välein + valitut päivät). Varaukset vaativat aina
  päätöksen (päivä tai kertojen määrä, enintään 40); estot voivat jatkua toistaiseksi.
- **Esikatselu ennen tallennusta**: palvelimen laskema lista (`POST …/preview`-reitit käyttävät
  täsmälleen samaa laajennus- ja konfliktilogiikkaa kuin luonti; käyttöliittymä ei laske
  esiintymiä itse). "Luodaan N aikaa", laajennettava lista, konfliktit suomeksi syineen
  (`On jo varattu`, `On estetty`, …). Yksi konflikti estää koko sarjan. Tallennus tarkistaa
  uudelleen; muuttunut tilanne näytetään (`Tilanne muuttui tarkistuksen jälkeen`), mitään ei
  luoda puoliksi.
- **Sarjan hallinta**: esiintymä näyttää `Kuuluu sarjaan`; peruutuksen laajuus Vain tämä aika /
  Tämä ja tulevat / Koko sarja, vahvistuksessa tarkka lukumäärä. Historia säilyy (rivit
  `cancelled`-tilassa). Estot: kertaluonteisen poisto (`DELETE`, vapauttaa ajan), toistuvan
  päivän vapautus (`skip`) tai sarjan lopetus (`cancel`).
- **Yhteydenotot** (`/admin/yhteydenotot`, `GET /api/admin/contacts`): listaus + `Luo varaus`
  esitäyttää nimen/sähköpostin/puhelimen ja avaa saman lomakkeen (`?luo=varaus&…`-esitäyttö).
  Viestistä poimitaan tarvittaessa triviaaliehdotus ("torstaisin klo 12" → päivä + aika),
  vain ehdotuksena; ylläpito vahvistaa. Automaattivarauksia ei tehdä.
- Testit: `tests/unit/calendar-fi.test.ts`, `tests/unit/calendar-api.test.ts`,
  `tests/admin-e2e/calendar.spec.ts` (työpöytä + mobiili, näppäimistö, kaksoisklikkaus,
  vanhentunut esikatselu, axe).

## Juhlapyhät ja suljetut päivät (`/admin/juhlapyhat`)

- Oletusjuhlapyhät ovat taulussa `holiday_exclusions` (migraatio `0009_holiday_exclusions.sql`)
  ja käytössä uudessa asennuksessa. Jokainen rivi on sääntö, ei kiinteä päivä: liikkuvat pyhät
  (pitkäperjantai, pääsiäispäivät, helatorstai, juhannus, pyhäinpäivä) lasketaan vuosittain
  `src/lib/booking/holidays.ts`:ssä Gregorian kalenterin mukaan.
- Ylläpito voi kytkeä yksittäisen juhlapyhän pois tai kaikki oletukset kerralla, lisätä omia
  kertaluonteisia tai vuosittain toistuvia päiviä ja poistaa niitä. Muutokset tallentuvat D1:een
  ja tulevat voimaan heti; mikään ei vaadi uutta julkaisua.
- Juhlapyhä estää vapaita aikoja samassa laskennassa kuin aukioloajat, poikkeukset, varaukset ja
  estot. Rajoitus tarkistetaan myös varauksen tallennuksessa (`availableTimes`) sekä sarja- että
  ryhmävarauksissa, joten pelkkä selaimen estäminen ei riitä. Juhlapyhän lisääminen ei muuta tai
  peruuta jo tehtyjä varauksia.
- Juhlapyhämuutos kasvattaa `booking_settings.revision`-revisiota, joten kesken oleva
  varausvalidointi hylätään turvallisesti. Testit: `tests/unit/holidays.test.ts` ja
  `tests/unit/cloudflare.test.ts` (juhlapyhät-osio).

## Tuotantovarmistus

`scripts/production-verify.ts` ajaa samat sovellusfunktiot oikeita tuotantobindingeja vastaan
(Wrangler remote bindings), merkityllä testidatalla, ja poistaa kaiken luomansa lopuksi id:n ja merkinnän
perusteella. Ohje ja komennot: docs/DEPLOYMENT.md.
