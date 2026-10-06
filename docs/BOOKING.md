# Ajanvarausjärjestelmä – arkkitehtuuri, takuut ja ylläpito

Ajanvaraus on sivuston kriittisin toiminto. Tämä dokumentti kuvaa, miten se on rakennettu
fail-safe-periaatteella ja miten sen toiminta varmistetaan. Koodi: `src/lib/cloudflare/booking.ts`,
skeema: `migrations/0001_cloudflare.sql`.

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

## Tuotantovarmistus

`scripts/production-verify.ts` ajaa samat sovellusfunktiot oikeita tuotantobindingeja vastaan
(Wrangler remote bindings), merkityllä testidatalla, ja poistaa kaiken luomansa lopuksi id:n ja merkinnän
perusteella. Ohje ja komennot: docs/DEPLOYMENT.md.
