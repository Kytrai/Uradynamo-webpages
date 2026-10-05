# Ajanvarausjärjestelmä – arkkitehtuuri, takuut ja ylläpito

Ajanvaraus on sivuston kriittisin toiminto. Tämä dokumentti kuvaa, miten se on rakennettu
fail-safe-periaatteella ja miten sen toiminta varmistetaan.

## Periaatteet

1. **Tietokanta on ainoa totuus.** Vapaat ajat lasketaan tietokannassa (`available_slots()`),
   ja jokainen varaus validoidaan tietokannan triggerissä samalla säännöllä (`slot_problem()`).
   Selain ei koskaan päätä saatavuudesta.
2. **Onnistuminen näytetään vasta commitin jälkeen.** API palauttaa 201/200 vasta, kun transaktio on
   tallennettu. Epäselvässä tilanteessa selain kysyy tilan palvelimelta eikä arvaa.
3. **Tuplavaraus on mahdoton.** PostgreSQL:n exclusion constraint (`bookings_no_overlap`) estää
   päällekkäiset aktiiviset varaukset UTC-aikaväleillä, puskurit mukaan lukien. Lisäksi kaikki
   kalenteria muuttavat kirjoitukset ottavat saman advisory lockin (`lock_calendar()`).
4. **Idempotenssi.** Jokaisella varauspyynnöllä on selaimen luoma UUID-avain (`idempotency_key`, unique).
   Sama avain palauttaa saman varauksen; eri sisältö samalla avaimella hylätään.
5. **Sähköposti ei voi kaataa varausta.** Viestit kirjoitetaan samassa transaktiossa
   outbox-tauluun ja lähetetään commitin jälkeen. Epäonnistuneet lähetykset yritetään uudelleen,
   ja lopulliset epäonnistumiset näkyvät ylläpidossa.
6. **Epäselvässä tilanteessa estetään varaus** mieluummin kuin luodaan mahdollisesti virheellinen varaus.

## Varauksen kulku

```
selain                         palvelin (Next.js)                     PostgreSQL
──────                         ──────────────────                     ──────────
valitse aika ──GET availability──▶ available_slots() ──────────────▶ (laskenta)
                (aika tarkistetaan uudelleen valittaessa)
vahvista ──POST /api/booking──▶ validointi (Zod), rate limit
  idempotencyKey                 BEGIN
                                  lock_calendar()
                                  olemassa oleva avain? → palauta sama varaus
                                  INSERT bookings ──trigger──▶ slot_problem() + kesto palvelusta
                                                    ──constraint──▶ ei päällekkäisyyksiä
                                  INSERT email_outbox ×2, booking_events
                                 COMMIT
          ◀── 201 + varaus ──────
                                 after(): processOutbox() ──▶ Resend (Idempotency-Key)
```

Virhetilanteet (käyttäjälle näytettävät tekstit):

| Tilanne | Vastaus | Viesti |
| --- | --- | --- |
| Aika varattiin juuri | 409 `slot_taken` | Tämä aika varattiin juuri. Valitse toinen aika. |
| Aika ei ole enää auki (esto, aukiolo) | 409 `slot_not_open` | Tämä aika ei ole enää vapaa. Valitse toinen aika. |
| Tietokanta ei vastaa | 503 | Ajanvaraus ei ole juuri nyt käytettävissä. Yritä hetken kuluttua uudelleen. |
| Sähköposti epäonnistuu | 201 (varaus onnistui) | Vahvistus näytetään; viesti yritetään uudelleen |
| Verkko katkeaa / timeout | selain toistaa samalla avaimella, sitten tarkistaa tilan (`/api/booking/status`) | Ei koskaan oletettua onnistumista |
| Sivu ladataan uudelleen kesken | keskeneräinen avain sessionStoragessa → tila tarkistetaan | |

## Tietomalli

| Taulu | Sisältö |
| --- | --- |
| `services` | palvelut: nimi, kesto, puskurit ennen/jälkeen, aktiivisuus |
| `availability_rules` | viikoittaiset aukioloajat (useampi aika/päivä = tauot) |
| `availability_exceptions` | `closed` = estetty aika/päivä, `open` = poikkeusaukiolo (korvaa päivän säännöt) |
| `booking_settings` | aikaväli (slot grid), varausaika ennen alkua, kuinka pitkälle voi varata |
| `bookings` | varaukset: paikallinen päivä/aika + tietokannan johtamat UTC-aikaleimat (`starts_at`, `ends_at`, `occupied`), tila, lähde, idempotency key, peruutustiedot, audit-aikaleimat |
| `email_outbox` | lähtevät viestit, tila, yritykset, seuraava yritys, virhe |
| `booking_events` | audit trail ja operatiiviset tapahtumat (ei henkilötietoja) |

Tilat: `confirmed`, `cancelled` (+ tekniset `pending`, `failed`). Peruttua varausta ei voi palauttaa,
ja varauksen aika/asiakastiedot ovat muuttumattomia (trigger).

## Aikavyöhykkeet

Kanoninen aikavyöhyke on **Europe/Helsinki**. Asiakas valitsee paikallisen ajan; tietokanta johtaa
siitä UTC-ajan (`(date + time) at time zone 'Europe/Helsinki'`). Kesäaikaan siirtymisen "puuttuva tunti"
(03:00–04:00) ei ole koskaan varattavissa (`nonexistent_local_time`). "Tänään" ja ennakkoaika lasketaan
Helsingin ajassa, ei palvelimen tai selaimen ajassa. Testit kattavat kesäajan, talviajan, molemmat
siirtymäyöt ja vuorokauden vaihtumisen.

## Testit

```bash
npx supabase start                                   # paikallinen Supabase (Docker)
npm test                                             # yksikkötestit
TEST_DATABASE_URL=… TEST_SUPABASE_URL=… TEST_SUPABASE_ANON_KEY=… TEST_SUPABASE_SERVICE_ROLE_KEY=… \
  npm run test:integration                           # oikea Postgres + Supabase API
npm run build && npm run test:e2e                    # selain, desktop + mobiili
```

Keskeiset testit:

- 100 rinnakkaista varausta samaan aikaan → täsmälleen 1 onnistuu (palvelukerros, HTTP ja suorat SQL-insertit)
- 100 rinnakkaista uusintaa samalla avaimella → 1 varaus
- kadonnut vastaus, tuplaklikkaus, sivun uudelleenlataus → 1 varaus ja oikea vahvistus
- kaksi selainta samalla ajalla → toinen saa viestin "Tämä aika varattiin juuri"
- sähköpostikatko → varaus säilyy, viesti lähtee uudelleenyrityksellä, ei tuplaviestejä
- tietokantakatko → selkeä viesti, ei näennäistä onnistumista
- RLS: anonyymi ja kirjautunut ei-admin eivät näe varauksia, sähköposteja, puhelinnumeroita
  eivätkä voi kutsua sisäisiä funktioita tai ladata tiedostoja
- `available_slots()` ja `slot_problem()` antavat identtiset tulokset (ekvivalenssitesti)

## Valvonta (monitoring)

Palvelin kirjoittaa rakenteiset JSON-lokit (näkyvät Vercelin Logs-näkymässä, ei henkilötietoja):

| Tapahtuma | Taso | Merkitys |
| --- | --- | --- |
| `booking.created` | info | uusi varaus |
| `booking.idempotent_replay` | info | uusittu pyyntö, ei uutta varausta |
| `booking.rejected.slot_taken` | warn | tuplavarausyritys estetty |
| `booking.db_unavailable` / `booking.error` | error | **hälytys**: varaus ei onnistunut |
| `availability.error` | error | **hälytys**: vapaita aikoja ei saatu |
| `email.retry_scheduled` | warn | lähetys epäonnistui, uusi yritys ajastettu |
| `email.failed` | error | **hälytys**: lähetys epäonnistui lopullisesti |
| `server.exception` | error | käsittelemätön palvelinvirhe (`instrumentation.ts`) |

Suositus: Vercel → Project → Logs → tallenna haut `level:error` ja aseta hälytys (tai log drain
esim. Better Stackiin) tapahtumille `booking.db_unavailable`, `booking.error`, `email.failed` ja
`server.exception`. Ylläpidon yleiskatsaus näyttää lisäksi epäonnistuneet viestit ja hylätyt
varausyritykset.

## Sähköpostien uudelleenyritys

- Heti varauksen jälkeen (`after()`), ylläpidon yleiskatsauksen avautuessa, sekä ajastetusti
  `GET /api/cron/outbox` (vaatii `CRON_SECRET`).
- Vercel Hobby -paketissa cron ajetaan kerran päivässä (`vercel.json`). Tiheämpi ajastus
  (suositus 5 min) Supabasen pg_cronilla:

```sql
-- Supabase → Database → Extensions: ota käyttöön pg_cron ja pg_net
select cron.schedule('uradynamo-email-retry', '*/5 * * * *', $$
  select net.http_get(
    url := 'https://uradynamo.fi/api/cron/outbox',
    headers := jsonb_build_object('Authorization', 'Bearer <CRON_SECRET>')
  );
$$);
```

- Viive yritysten välillä: 1, 5, 15, 60, 180, 360, 720, 1440 min; 8 yrityksen jälkeen `failed`.
- Resendille lähetetään `Idempotency-Key: outbox-<id>`, joten epäselvän aikakatkaisun jälkeinen
  uusinta ei lähetä viestiä kahdesti.

## Tuotantovarmistus (pakollinen ennen PRODUCTION_READY-tilaa)

```bash
BASE_URL=https://uradynamo.fi ADMIN_EMAIL=… ADMIN_PASSWORD=… TEST_EMAIL=<luettava osoite> \
  npm run verify:production
```

Skripti tekee yhden oikean testivarauksen ja tarkistaa: sivut, saatavuuden, varauksen tallennuksen,
idempotenssin, tuplavarauksen eston, tilakyselyn, admin-näkyvyyden, sähköpostien lähtemisen,
peruutuksen ja ajan vapautumisen sekä admin-pääsyn eston uloskirjautumisen jälkeen. Testivaraus
perutaan automaattisesti. Tarkista lisäksi, että vahvistus- ja peruutusviesti tulivat TEST_EMAIL-osoitteeseen.
