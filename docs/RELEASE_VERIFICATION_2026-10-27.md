# UraDynamo: tuotantovarmennus 27.10.2026

## Todellinen julkaisutaso

PR #8 oli yhdistetty ennen tämän varmennusistunnon alkua. Tässä istunnossa
ei tehty main-mergeä, deployta tai tuotantotietokannan kirjoituksia.

- Main ja tuotannon release-SHA: `da62ac8301c325f835b26f5a536a7e2dbb33546f`.
- Worker: `uradynamo-webpages`.
- Aktiivinen versio: `238c5064-f04f-40f6-a85c-a62f841991fd`, 100 % liikenteestä.
- Version annotaatio: `release-da62ac8301c325f835b26f5a536a7e2dbb33546f`.
- Version tag: `da62ac8301c3`; julkaisu 26.10.2026 klo 21.31 UTC.
- [Mainin Cloudflare Workers Builds -tarkistus onnistui](https://dash.cloudflare.com/16945ab3a63add670c69246f14f317a5/workers/services/view/uradynamo-webpages/production/builds/b9546ce2-1526-469d-8dbe-6b18281d586b).
- [Mainin GitHub CI onnistui](https://github.com/arcticpearl-tech/Uradynamo-webpages/actions/runs/40404565080).

## PASS: tuotantoversio, sisältö ja D1

Wrangler OAuth toimii odotetulla tilillä. Aktiivisen version asetuksista luettiin:

- `APP_BASE_URL=https://uradynamo.fi`.
- D1 `00ef88e3-ae18-4769-9624-896b0d754316` (`uradynamo-prod`).
- R2 `uradynamo-media-prod`, EU.
- Sähköpostijono `uradynamo-email-prod`.
- Self-reference `uradynamo-webpages`, production.

Olemassa olevat bindingit säilyivät. D1:ssä ovat kaikki kuusi lähdekoodin
migraatiota 0001–0006. `PRAGMA quick_check` = `ok` ja
`PRAGMA foreign_key_check` ei palauttanut rivejä. Time Travel -palautuspiste
luettiin ennen mahdollisia tietomuutoksia; uusia tuotantotietomuutoksia ei tarvittu.

`content_entries` on tyhjä: julkaistuja CMS-ohituksia tai julkaisemattomia
luonnoksia ei ole. Sisältöjen oletukset ovat siten käytössä. Palvelun näkyvä
D1-nimi on jo `Uraohjaus opintojen tueksi`, sisäinen slug säilyy
`opinto-ohjaus` ja palvelu on aktiivinen. Tuleviksi merkityt palvelut säilyvät
epäaktiivisina. Asiakasvarauksia tai asiakkaiden henkilötietoja ei luettu.

Tuotannon GET-only-smoke läpäisi 9/9 tarkistusta `uradynamo.fi`-domainissa:
etusivu, ajanvaraus, health, Turnstile/email-config, palvelut, vapaat ajat,
admin-login, ylläpidon kirjautumisohjaus ja admin-API:n 401.

Tuotantoselaimella tarkistettiin seitsemän sivua sekä 390×844- että
1440×900-koossa: `/`, `/uradynamo`, `/palvelut`, `/ura-ja-osaaminen`,
`/ajanvaraus`, `/yhteystiedot`, `/admin/login`. Kaikki 14/14 yhdistelmää
läpäisivät HTTP-, pääotsikko-, ylivuoto-, pätevyys-, metadata- ja JSON-LD-tarkistukset.
Lyhyt ja pitkä Johanna-esittely sekä yli 20 vuoden yrittäjyys näkyvät oikein.
Etusivun ja mobiilin ajanvaraussivun kuvakaappaukset tarkastettiin.
Lomakkeita ei lähetetty; selaimen kirjoittavat verkkopyynnöt estettiin.

## Testit ja turvaportti

[Viimeisin PR:n hyväksyntäajo](https://github.com/arcticpearl-tech/Uradynamo-webpages/actions/runs/40395092413)
ajoi lähdecommitin `72c8d34f8f575d97bd3e9100859efc9c9d34d6ba`:

| Tarkistus | Tulos |
| --- | --- |
| Typecheck, lint ja 324 unit/integration-testiä | PASS |
| Cloudflare-build tuotantokonfiguraatiolla | PASS |
| D1: fresh, upgrade, migraatiovirheen atomisuus, varauskilpailut | 109/109 PASS |
| Julkiset selaintestit | 223 PASS, 1 SKIP |
| Booking E2E | 19 PASS, 15 SKIP |
| Admin E2E | 26 PASS, 13 SKIP |
| Mobiilin ja työpöydän suorituskykybudjetit | Molemmat PASS |
| Testiraporttien GitHub-tallennus | FAIL: artifact storage quota |

SKIP-tulokset ovat olemassa olevia laite-/jaetun tilan rajauksia eikä niitä
lasketa läpäistyiksi. E2E:n postit kulkevat eristetyssä paikallisessa mock-palvelussa;
ne eivät todista todellista Resend-toimitusta tai inbox-vastaanottoa.

27.10.2026 uudelleen ajettu `scripts/audit-gate.mjs` läpäisi muuttumattomilla
ehdoillaan. Tuotantoriippuvuuksien `npm audit --omit=dev` raportoi
0 haavoittuvuutta. Riippuvuuskorjaukset ja tarkat versiot ovat PR #8:ssa.

## Avoimet esteet ja rajaukset

1. **GitHub-raportointi BLOCKED.** Hyväksyntäajon ainoa epäonnistunut vaihe oli
   `actions/upload-artifact`: tilin tallennuskiintiö on täynnä. Tämän repositorion
   artifact-lista palautti uudelleen `total_count=0`. Muiden projektien aineistoon
   tai tilin laskutusasetuksiin ei koskettu. Portti pysyy punaisena, kunnes
   tilinomistaja ratkaisee kiintiön ja ajo onnistuu raportteineen. Virhettä ei ohitettu.
2. **Builds-hallinta BLOCKED.** Olemassa oleva Wrangler OAuth voi lukea Worker- ja
   D1-tiedot, mutta Builds triggers -API vastasi HTTP 403 / 10000 Authentication error.
   `CLOUDFLARE_BUILDS_API_TOKEN` puuttuu edelleen. Se on paikallisen
   hallintaskriptin tunnus, ei automaattijulkaisun build-token.
   Triggerien nykyasetuksia tai Builds-virhelokeja ei siksi väitetä luetuiksi.
   Mainin onnistunut julkaisutarkistus ja aktiivinen versio varmennettiin erikseen.
3. **Todellinen sähköpostitoimitus vahvistamatta.** Tuotannon `ADMIN_EMAIL`,
   `EMAIL_FROM`, `RESEND_API_KEY` ja Turnstile-avaimet ovat secret-bindingeja,
   joiden arvoja ei luettu tai muutettu. Nykyinen koodi reitittää omistajaviestit
   `ADMIN_EMAIL`-arvoon; erillisiä `CONTACT_EMAIL`- ja
   `BOOKING_NOTIFICATION_EMAIL`-asetuksia ei tässä versiossa ole.
   Johannan vastaanottajaosoitetta, Resend delivery -tapahtumia tai inboxia ei
   väitetä vahvistetuiksi. Testiviestejä ei lähetetty eikä historiallisia viestejä
   uudelleenreititetty.
4. **Vahvistettavat nimikkeet:** koulutettu hieroja ja urheiluhieroja.
   Niitä ei lisätty vahvistetuiksi pätevyyksiksi.

Sisältökorjaus on teknisesti julkaistu ja sen näkyminen varmennettu. Koko
projektia tai kaikkia hyväksyntäportteja ei merkitä valmiiksi yllä olevien
rajausten vuoksi. Uusia julkaisuja ei tehty. Resursseja tai työpuita ei poistettu.
