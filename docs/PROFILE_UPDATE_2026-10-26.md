# Johannan esittelytekstien päivitys 26.10.2026

> Tämä on alkuperäinen 26.10.2026 työraportti. Julkaisu on sittemmin tapahtunut.
> Ajantasainen tuotantovarmennus ja jäljellä olevat esteet:
> [27.10.2026 varmennus](RELEASE_VERIFICATION_2026-10-27.md).

## Toteutus ja rajaus

Etusivun palveluesittelyssä käytetään uraohjausta. Johannan lyhyt esittely
perustuu terveystieteiden opettajan (TtM) ja fysioterapeutin taustaan.
Pitkä esittely ja koulutus-/kokemusosion tiedot ovat UraDynamo-sivulla.
Etusivulta poistettiin pitkä tutkinto- ja kokemusluettelo. Palvelutekstit,
CMS-oletukset, SEO ja oletuksista muodostuva JSON-LD käyttävät korjattua nimeä
"Uraohjaus opintojen tueksi". Kevään 2027 palveluiden saatavuutta ei muutettu.

Sisäinen `opinto-ohjaus`-tunniste ja varauslinkki säilyvät yhteensopivuussyistä.
Tietokannan palvelunimet ja julkaistut CMS-sisällöt voivat ohittaa oletukset:
ne on tarkistettava tuotantopääsyn palautumisen jälkeen. Tämä muutos ei muuta
ajanvaraustoimintoja, sähköpostiasetuksia, migraatioita tai Worker-bindingeja.

Vahvistettavat nimikkeet: koulutettu hieroja ja urheiluhieroja.
Niitä ei lisätty pätevyyksiksi. Opinto-ohjaajan tai erityisopettajan pätevyyttä
ei esitetä.

## Tarkistukset

- PASS: typecheck, lint, Next.js production build ja git diff --check.
- PASS: koko Vitest-testistö, 20 tiedostoa / 324 testiä.
- PASS: sisältö- ja palveluselaintestit Chromium desktop/mobile ja WebKit mobile:
  17 läpäisi, yksi olemassa oleva WebKit-näppäimistötesti ohitettiin tarkoituksella.
- PASS: 6 asettelu- ja axe-saavutettavuustestiä palvelu-, esittely- ja
  urapalvelusivuilla, 390x844 ja 1440x900. Etusivun tiiviys ja ylivuoto
  tarkistettiin palveluselaintesteissä. Kuvakaappaukset tarkastettiin paikallisesti.
- PASS: nykyisen Workers-domainin tuotanto-smoke, kaikki 9 GET-tarkistusta.
  Tämä todentaa nykyistä julkaisua, ei uutta sisältökorjausta.
- PASS: HTTPS GET palautti 200 sekä uradynamo.fi- että Workers-domainissa.
- BLOCKED: Cloudflare-buildin paketointi Windowsissa, symlink EPERM.
  Next.js-käännös valmistui; täyttä Cloudflare-buildia ei väitetä onnistuneeksi.
- BLOCKED: release guard kieltäytyy paikallisesta julkaisusta ilman omistajan
  hätäjulkaisuvaltuutusta ja tarkkaa SHA:ta; normaalia main-julkaisua ei ohitettu.
- BLOCKED: Cloudflare OAuth vanhentunut ja CLOUDFLARE_BUILDS_API_TOKEN puuttuu.
  Tuotannon versio, CMS, D1-migraatiot, palautuspiste ja asetukset vahvistamatta.
- OPEN: npm audit raportoi 17 riippuvuushavaintoa (1 critical, 11 high,
  5 moderate). Lukitusta ei päivitetty tämän sisältökorjauksen yhteydessä.
- OPEN: lähdekonfiguraation APP_BASE_URL on Workers-domain, vaikka uradynamo.fi
  vastaa HTTPS:llä. Todelliset tuotantoasetukset vaativat tarkistuksen.

Selaintestien alustavat ajot estyivät puuttuvista selaimista ja paikallisesta
CMS-taulusta. Testiselaimet asennettiin ja 6 olemassa olevaa migraatiota ajettiin
vain paikalliseen `uradynamo-local`-kantaan. Lopulliset yllä raportoidut ajot
onnistuivat tämän jälkeen. Varsinainen Worker booking/admin E2E on estynyt
Cloudflare-bundlen puuttuessa. Todellisia sähköposteja tai tuotantovarauksia ei tehty.

## Laajemman pyynnön vaiheet

1. INVENTAARIO: paikallinen osa PASS, historiallinen palautus osittain BLOCKED.
   Yksi puhdas työpuu lähtötilanteessa, main d66036f38b8ee079793bff41fcb51349c1041a88,
   ei stasheja tai muita paikallishaaroja. Etähaarat haettiin ja luettiin GitHubista.
   Paikallista release/primary-email-2026-10-23-haaraa tai
   .worktrees/primary-email-release-hakemistoa ei ole tässä kloonissa.
   Reflog sisältää vain tämän kloonin luonnin, fsck ei löytänyt palautettavia committeja.
   GitHubissa säilynyt 25.10. backup on 730bb06858454069db9a75c3d00d1dcf49fcce60
   haarassa feature/admin-responsive-integration. Sitä ei yhdistetty sokkona.
2. JOHANNAN SÄHKÖPOSTI: BLOCKED, tuotantoasetusten pääsy puuttuu.
   CONTACT_EMAIL, BOOKING_NOTIFICATION_EMAIL ja muut asetukset säilytettiin.
3. TODELLINEN SÄHKÖPOSTITESTAUS: BLOCKED. Ei Resend- tai inbox-todisteita;
   ei väitetä toimitusta tai vastaanottoa, ei historiallisten viestien uudelleenreititystä.
4. MUUT OMINAISUUDET: BLOCKED hyväksyntätesteihin asti. Mainiin verrattuna
   admin-haarassa on 5 ainutlaatuista committia (mainissa 22), Pages CMS -haarassa
   6 ja optimize/workers-free-haarassa 10. Kaksi jälkimmäistä sisältävät laajoja
   vaihtoehtoisia CMS-/julkaisu- ja suorituskykyratkaisuja. Ei yhdistetty tähän
   sisältökorjaukseen, ei aktivoitu deploy-triggeriä eikä sovellettu niiden migraatioita.
5. JULKAISU: BLOCKED yllä oleviin portteihin. Ei main-mergeä tai tuotantodeployta.
6. TUOTANTOVARMISTUS: osittainen PASS (vain lukeva smoke ja HTTPS), uusien
   tekstien näkyminen, aktiivinen SHA sekä sähköpostien toimitus BLOCKED.
7. SIIVOUS: BLOCKED riippuvuuksien todentamiseen asti. Ei poistettu työpuita tai
   Cloudflare-resursseja. Tuotanto-Worker ja kaikki nimetyt testiresurssit säilyivät.
   Muihin projekteihin ei koskettu.
8. RAPORTTI: tämä tiedosto ja sisältökorjauksen erillinen PR.

## Jatkaminen

Palauta Cloudflare-kirjautuminen ja Builds-tarkistuksen käyttöoikeus turvallisesti.
Tarkista julkaistut CMS-kentät ja D1-palvelun näkyvä nimi ennen muutoksen julkaisua;
päivitä ne CMS:n versionhallittua tallennus-/julkaisupolkua käyttäen, säilyttäen muut
asiakkaan sisällöt ja luonnokset. Varmista tuotantomigraatiot ja palautuspiste.
Aja täydellinen Cloudflare-build ja booking/admin E2E toimivassa ympäristössä,
arvioi audit-havainnot, todenna julkaisuportit ja mergeä vasta niiden läpäistyä.
Seuraa automaattijulkaisun tarkkaa SHA:ta, aktiivista versiota ja smoke-tuloksia.
