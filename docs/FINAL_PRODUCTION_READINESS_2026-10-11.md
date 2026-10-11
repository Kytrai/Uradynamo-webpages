# UraDynamo — julkaisuvalmiuden tilaraportti 11.10.2026

`URADYNAMO_FINAL_PRODUCTION_READINESS = PARTIAL`

Tämä on tehdyn työn ja todennetun näytön tilaraportti, ei koko 12-vaiheisen
toimeksiannon lopullinen hyväksyntä. Korjauksia ei ole julkaistu tuotantoon.
Kriittisiä hyväksymiskriteereitä on vielä todentamatta.

## A. Production SHA ja Worker-versio

**VERIFIED IN PRODUCTION — tämän session lukutarkistuksen tilannekuva:**

- SHA: `f27f50caef5719a943e773f6d35c940f3f8947ae`.
- Worker: `uradynamo-webpages`.
- Versio, 100 % liikenteestä: `7c860074-8be7-44e9-97f0-76ddab73a3b3`.
- Deployment: `2026-10-11T00:04:22.058Z`.
- Release-viesti ja version tag vastaavat yllä olevaa SHA:ta.
- Edellinen listattu versio: `f44a3231-8a02-4735-a231-e668011964dd`, SHA
  `313f2b11ccb5ba1decbd52be078f0ac556549ce0`. Rollbackia ei suoritettu.

## B. Toteutetut muutokset ja PR:t

**IMPLEMENTED — erillisessä `fix/final-readiness`-työpuussa mainin pohjalta:**

1. Ryhmä- ja sarjavarauksen `CALENDAR_CHANGED`-virheen jälkeen yksi rajattu retry.
   Koko palvelu, saatavuus ja kalenteriversio luetaan uudelleen. Sama
   idempotenssiavain säilyy. Toinen kilpailutilanne palauttaa edelleen 409.
2. Seitsemän ajanvarauksen regressiotestiä: oikean D1:n rinnakkaiset erilliset
   ryhmät/sarjat, retry, yritysraja, ei ylimääräisiä rivejä tai sähköposteja,
   hallinnoijan sulkemien aikojen uusi tarkistus.
3. JSON-LD käyttää `Organization`-tyyppiä. Yritystunnus viedään `taxID`-kenttään
   ilman oletusta VAT-rekisteröinnistä. Yksi regressiotesti.
4. Adminin alkuperäisen latausvirheen uudelleenyritys, tyhjän varaushakutuloksen
   ilmoitus ja kolmen valintakentän saavutettavat nimet.
5. Kaksi adminin selainregressiota desktop- ja mobile-projekteille. Ne on vasta
   löydetty Playwrightin testilistauksessa, ei suoritettu.
6. Runbookin retry-kuvaus ja ehdollisen tuotantotestivarauksen suunnitelma.

PR-numeroita ei ole. Muutokset ovat työpuussa, eivät commitissa tai mainissa.
Mainiin ei ole pushattu eikä tuotantoa deployattu. Release-järjestelmää,
tuotannon tunnisteita ja migraatioita ei muutettu.

Alkuperäinen työpuu oli puhdas haarassa `feature/admin-responsive-integration`
(`ffc77c5`). Sen sisältöä tai muita työpuita ei ylikirjoitettu. Haaran aiempi
admin-responsive WIP ja palvelusisältömuutokset vaativat oman integraatio- ja
selainhyväksyntänsä; niitä ei ole yhdistetty tähän korjauspakettiin.

Lopputarkistuksessa alkuperäinen työpuu ilmoitti myös
`tests/unit/booking-group-public.test.ts`-tiedoston muuttuneeksi (sisältödiffi
oli tyhjä) ja `.dev.vars.keep-aside`-tiedoston untracked-tilaan. Näitä ei
muutettu tai poistettu. `.dev.vars.keep-aside`-tiedoston sisältöä ei luettu;
sitä ei saa vahingossa lisätä committiin. `.worktrees/` on tämän session
erillisen työpuun sijainti.

## C. Testitulokset ja määrät

**TESTED — Windows, Node 22.19.0, Vitest 5.0.3, Miniflare/workerd, paikallinen D1/R2:**

- Ensimmäinen main-pohjainen täysi ajo: 295 läpäissyttä, yksi suorittamatta jäänyt
  testi; 17/18 tiedostoa läpäisi. Workerd-runtime-tiedoston alustuksen 60 s
  aikakatkaisu teki koko ajosta epäonnistuneen.
- Runtime-tiedoston erillisajo: 1/1 läpäisi, mukaan lukien oikea bundled API,
  samanaikainen varaus ja Queue-consumer.
- SEO/security-erillisajo: 14/14 läpäisi.
- Yhtenäinen uusinta-ajo: 263 läpäissyttä, viisi epäonnistunutta ja 28
  suorittamatta jäänyttä testiä (296 yhteensä), 15/18 tiedostoa läpäisi.
  Kaksi `beforeAll`-hookia ylitti 60 s rajan ja viisi `beforeEach`-hookia
  10 s rajan. Runtime 1/1 läpäisi myös tässä ajossa. **Kokonaisajo FAIL.**
- Typecheck/lint: viimeisten admin- ja testimuutosten jälkeinen lopullinen
  `tsc --noEmit` ja koko ESLint-tarkistus läpäisivät (exit 0).
- Next-route-tyyppien generointi läpäisi aiemmin. Reittejä ei lisätty/muutettu.
- `git diff --check`: läpäisi.
- Tuotannon GET-smoke: 24/24 läpäisi. Näyttö:
  `test-results/production-baseline-smoke.json`.

296 eri unit/integration-testillä on onnistunut suoritus session aiemmissa
ajoissa, mutta yhtenäistä vihreää kokonaisajoa ei saavutettu. Näyttö:
`test-results/readiness-unit.json`, `readiness-unit-final.json`,
`readiness-runtime.json` ja `readiness-seo.json`.

Alkuperäisen feature-haaran 5 s testiaikarajan aiheuttamia epäonnistumisia ei
käytetä mainin hyväksyntänä. Testeistä ei poistettu vaatimuksia eikä rajoja
muutettu. Testien yksittäiset onnistumiset eivät korvaa yhtenäistä vihreää gatea.

**BLOCKED — build ja siitä riippuvat testit:**

- OpenNext/Turbopack-build törmäsi työpuun ulkopuolelle osoittavaan jaettuun
  `node_modules`-junctioniin. Tämä on paikallisen työpuun rakennusrajoitus.
- Vaihtoehtoinen Next/webpack-build estyi Google-fonttien lataukseen (EACCES,
  sandboxin verkkorajoitus). Tuotannon build-skriptejä ei muutettu.
- Uutta Worker-buildia, paikallista Worker-selaintestiä, preview-deployta,
  Lighthousea eikä hosted CI:tä ole hyväksytysti todennettu tässä sessiossa.
- Versionoitujen migraatioiden tuoretta paikallista käyttöä testaavat D1-testit
  läpäisivät aiemmassa ajossa; erillinen Wrangler fresh/upgrade/failure-runbook-
  ajo ei ole tehty. Tuotannon migraatiotason uusi tarkistus jäi estyneeksi.

## D. Ajanvarauksen luotettavuus

**TESTED paikallisesti:** saman slotin kilpailu, erilaisten aloitusaikojen
päällekkäisyys, sama idempotenssiavain, muutettu payload samalla avaimella,
atominen ryhmä/sarja, blokit, kalenteriversio, kestot ja bufferit, Helsinki/DST,
outboxin atomisuus, Queue-enqueue-häiriö, palveluntarjoajan retry ja vakaa
sähköpostin idempotenssiavain. Keskeiset tiedostot: `cloudflare` 46,
`recurrence` 33, `booking-group-public` 19, `calendar-api` 14,
`cloudflare-delivery-edges` 9 testiä; yksittäisten ajojen tilat yllä.

**VERIFIED IN PRODUCTION:** sivut, palvelulista ja D1-lukua tekevä health vastasivat.

**REQUIRES HUMAN ACCEPTANCE:** asiakkaan oikea Turnstile, yksi hyväksytty varaus,
saatavuuden poistuminen, admin-näkyvyys ja inbox-toimitus. Omistajan viimeisin
lupa odottaa tarkkaa testipalvelua, eristettyä aikaa ja testisähköpostin/ajan
vahvistusta. Varausta ei ole lähetetty. Tarkka palvelu ja aika eivät ole vielä
valittavissa ilman testijärjestelyn todentamista. Katso
[tuotantotestisuunnitelma](PRODUCTION_E2E_TEST_PLAN.md).

## E. Admin-paneeli

**TESTED paikallisesti API-tasolla:** 32 admin-runtime-testiä; kirjautuminen,
salasanan vaihto/palautus, session/CSRF/origin, endpoint-oikeudet, sisältöjen
luonnos/julkaisu/revisiot, media, videon validointi, saatavuus ja peruutus.
Lisäksi 12 salasanatestiä ja D1/R2-integraation CMS/media-testit.

**VERIFIED IN PRODUCTION:** login-sivu 200, suojattu sivu ohjasi login-sivulle,
neljä admin-API:a vastasi anonyymille 401.

**IMPLEMENTED, UI-HYVÄKSYNTÄ PUUTTUU:** latauksen retry, tyhjän haun teksti,
valintakenttien nimet. Uudet selainregressiot: neljä toteutusta (kaksi
skenaariota × desktop/mobile) ja yhteinen auth-setup. Pelkkä `--list` ei ole PASS.
Omistajan ylläpitokäytettävyys ja tuotannon kirjautunut käyttö odottavat testausta.

## F. Mobiili ja selaimet

**BLOCKED / REQUIRES HUMAN ACCEPTANCE:** tämän session nykyversiolle ei ole
suoritettu julkisia Chromium/Firefox/WebKit-testisarjoja, adminin mobile-E2E:tä,
fyysistä iPhone/Android/iPad-testausta, macOS Safaria, Edgeä, ruudunlukijaa tai
200–400 % zoom -hyväksyntää. Laitteiden yhteensopivuutta tai WCAG 2.2 AA:ta ei
merkitä PASS-tilaan lähdekoodin tai API-testien perusteella.

## G. SEO ja Lighthouse

**TESTED:** SEO/security 14 testiä ja host-policy 28 testiä paikallisesti;
tuotannon robots/sitemap vastasivat 200. Kolmen bot-user-agentin julkinen GET
onnistui; tämä ei todista Cloudflaren verified-bot/WAF-kohtelua.

**IMPLEMENTED:** yllä kuvattu faktapohjaisen JSON-LD:n korjaus.

**TODENTAMATTA:** sivukohtainen renderöity schema/H1/OG/alt/redirect-kokonaisuus,
lopullinen canonical-domainin käyttöönotto ja hakurobottien tuotantokohtelu.
Domainin DNS ei ratkennut, joten canonical-konfiguraatiota ei muutettu.

Lighthouse-, LCP-, CLS-, TBT- ja INP-tuloksia ei mitattu tässä sessiossa.
Nykyinen LHCI-konfiguraatio hyväksyy mobiilin LCP 3 800 ms ja TBT 350 ms sekä
SEO 90 %: nämä eivät yksin varmista toimeksiannon tiukempia tavoitteita.
Laboratoriotulokset ja todellinen käyttäjädata pitää kerätä erikseen.

## H. Tietoturva, infrastruktuuri ja rollback

**TESTED paikallisesti:** autentikointi, session expiry/revocation, CSRF/origin,
rate limits, server-side Turnstile hostname/action, HTML-sanitointi,
parametrisoitu D1, atomiset varaukset, media MIME/koko/oikeudet, outbox retry,
lease-kilpailu ja release guard (19 testiä).

**VERIFIED IN PRODUCTION:** HTTPS ja anonyymien admin-pyyntöjen estäminen.

**TODENTAMATTA:** live security headers, tokenien oikeudet/käyttöprosessit,
R2/Queue/DLQ/Resend-inbox, WAF, backup/bookmark sekä palautusharjoitus.
Deployment-historia ja rollback-runbook on tarkastettu, rollbackia tai
tuotantodatan palautusta ei testattu. Toimivia tunnisteita/tokeneita ei muutettu.

**BLOCKED:** D1-migraatioiden lukukomennon automaattinen hyväksyntätarkistus
epäonnistui käyttörajan vuoksi. Komentoa ei suoritettu. Kyse oli
hyväksyntäpalvelun virheestä, ei komennon vaarallisuutta koskevasta arviosta.

Non-production-triggerin `cd3dea40…` täysi tunniste ja live-asetukset eivät ole
todennettuja. Omistajan dashboard-toimenpide: Workers & Pages →
`uradynamo-webpages` → Settings → Builds → Branch control → poista
non-production branch builds käytöstä. Säilytä production branch `main` ja
nykyiset production build/deploy-komennot. Tämän jälkeen tarkista API:n
`status`/`verify`-komennoilla, että tuotantotriggeri säilyi ja ylimääräinen
preview-triggeri poistui tai poistui käytöstä. Älä poista tunnistamatonta
triggeriä pelkän UUID-etuliitteen perusteella. Ohjeen käyttöliittymäpolku:
[Cloudflaren Build branches -dokumentaatio](https://developers.cloudflare.com/workers/ci-cd/builds/build-branches/).

Tokenit: säilytä Workers Builds -token. Tarkasta My Profile → API Tokens
-näkymässä UraDynamo-tokenien nimi, scope, resurssit, viimeinen käyttö ja
käyttöprosessi omistajan kanssa. Poista ylimääräinen token vasta, kun sen
käyttämättömyys ja valtuutus ovat todettuja. Arvoja ei kirjata raporttiin.

## I. Domain ja sähköposti

- **VERIFIED IN PRODUCTION:** workers.dev HTTPS; config kertoi
  `emailConfigured=true`, `bookingEnabled=true` ja Turnstile-sitekeyn olevan asetettu.
- **LAUNCH BLOCKER:** `uradynamo.fi` ja `www.uradynamo.fi` eivät ratkenneet tämän
  session DNS/HTTPS-tarkistuksessa. TLS ja tuotantoreititys näille eivät ole vahvistettuja.
- **TODENNETTU:** `https://lsts.fi` vastasi 200 omassa URL:ssaan ilman
  UraDynamo-uudelleenohjausta. Domainin siirtoluvan/redirect-vaatimuksen tila puuttuu.
- **REQUIRES HUMAN ACCEPTANCE:** Resend-lähettäjä/domain-oikeudet ja oikean
  testivahvistuksen saapuminen inboxiin. Config-boolean ei todista toimitusta.

## J. Jäljellä olevat puutteet

- **P0:** tässä rajatussa näytössä ei ole todennettua uutta P0-virhettä. Tämä ei
  ole koko palvelun riippumattoman turvallisuus- tai toimivuushyväksynnän tulos.
- **P1 / julkaisuportit:** toimiva päädomain; yhtenäinen vihreä testiajo ja
  canonical Worker-build; preview- ja selainhyväksyntä; hyväksytty oikea
  varaus/inbox/admin-polku; infra/token/trigger-varmennus; backup/rollback-valmius;
  sisältöjen ja kuvien käyttöoikeuksien hyväksyntä.
- **P2:** jäljellä oleva visuaalinen/mobiili-integraatio, fyysisten laitteiden
  saavutettavuusarvio ja Lighthouse-tavoitteiden mittaus. Uusikin rajattu retry
  voi palauttaa 409 toisen samanaikaisen kalenterimuutoksen jälkeen.
- **Ympäristöesteet:** sandboxin fonttiverkkoyhteys, paikallisen työpuun
  Turbopack-junction ja hyväksyntäpalvelun käyttöraja. Niitä ei raportoida
  todennettuina tuotannon sovellusvirheinä.

## K. Omistajalta/asiakkaalta tarvittavat toimet

1. DNS/domain/TLS/reititys päädomainille ja vanhan domainin redirect-päätös.
2. Hyväksyntäpalvelun toimiva etenemistapa etätarkistuksia varten.
3. Olemassa olevan TESTI-palvelun ja asiakasajoista eristetyn testiajan
   todentaminen; tarkka aika näytetään ennen vahvistusta. Testisähköposti ja
   ajankohta vahvistetaan erikseen. Testi odottaa näitä.
4. Yritystunnus, osoite/toiminta-alue, asiantuntijan nimi/tittelit, palvelujen
   nimet/kestot/hinnat, Instagram-osoite, kuvien oikeudet sekä tietosuoja- ja
   peruutusehtojen hyväksyntä. Puuttuvia faktoja ei keksitty.
5. Fyysisten laitteiden, ruudunlukijan ja ei-teknisen admin-käyttäjän hyväksyntä.
6. Rakennus- ja regressioporttien jälkeen reviewable PR/commit. Session alussa
   annettu julkaisupolitiikka edellyttää omistajan nimeämää tarkkaa SHA:ta
   ennen tuotantojulkaisua; yleistä valtuutusta ei käytetty julkaisulukon ohittamiseen.

## L. Lopullinen arvio

**PARTIAL.** Korjauksia on toteutettu ja luotettavuudesta saatu paikallista sekä
tuotannon lukutarkistusten näyttöä. Sivustoa ei hyväksytä vielä täyteen launchiin,
eikä korjauspaketti ole merge-/release-hyväksytty. Koko toimeksianto jää kesken
yllä eritellyistä teknisistä esteistä ja puuttuvista hyväksymisistä johtuen.
