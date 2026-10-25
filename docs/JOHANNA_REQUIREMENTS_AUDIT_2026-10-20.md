# UraDynamo — Johanna Ojalan vaatimusten riippumaton loppuauditointi

Päiväys: 20.10.2026. Auditointi on tutkiva; sovellusta, tuotantodataa, tunnuksia, DNS:ää tai julkaisuasetuksia ei muutettu. Raportti ei ole Johannan antama hyväksyntä.

## D. Päätös

```text
CLIENT_REQUIREMENTS = PARTIAL
PRODUCTION_READINESS = FAIL
CLIENT_ACCEPTANCE = PENDING

APPROVED_RELEASE_d66036f = PASS
KYTRAI_FOOTER = PASS
```

Sivuston neljä palvelukokonaisuutta, brändin päälinja, lyhennetty etusivu, kevään 2027 palvelurajaukset ja sisällönhallinnan tekninen toteutus ovat olemassa. Kaikki asiakkaan vaatimukset eivät kuitenkaan ole valmiita tai hyväksyttyjä. Erityisesti asiakasryhmien nimenomainen erottelu, lopulliset omat kuvat, palveluiden nimet ja hieronnan saatavuuden päätös tarvitsevat jatkotoimia. Domain ei toimi. Tämän päivän ajanvarauksen täysi paikallinen E2E-ajo epäonnistui viidessä tapauksessa; kaikki viisi läpäisivät kohdennetun uusinnan, joten kyse on vähintään testiajonaikaisesta epävakaudesta, ei todistetusta pysyvästä tuotannon varausviasta. Uutta oikeaa tuotantovarausta tai peruutusketjua ei tehty. Turnstilen WebKit-havainto ja aiemmat kuormituspoikkeamat jäävät avoimiksi.

**19.10. hyväksyttyä tuotantojulkaisua tai Kytrai-footeria ei avata uudelleen keskeneräiseksi työksi.** Niiden onnistunut näyttö säilytetään. Johannan aiempi myönteinen palaute luonnoksesta ei ole nykyisen kokonaisuuden lopullinen hyväksyntä.

**Täydennys 20.10. klo 12.35.58 UTC:** omistajan erikseen hyväksymä muistissa tehty vertailu vahvisti, että WhatsAppissa 7.10. jaettu salasana vastaa edelleen tuotannon ainoan ylläpitotilin nykyistä tiivistettä. Vaatimus vanhan jaetun salasanan poistumisesta käytöstä ei täyty. T11 muuttuu UNVERIFIED → FAIL ja kokonaisuuden PRODUCTION_READINESS muuttuu PARTIAL → FAIL, kunnes tunnusrotaatio on hoidettu ja varmennettu. Tämä ei muuta hyväksytyn sovellusjulkaisun tai footerin PASS-tulosta eikä todista tilin väärinkäyttöä. Salasanaa ei tulostettu/tallennettu tässä vertailussa eikä kirjautumista tai tietomuutoksia tehty.

## Rajaus ja lähteiden luotettavuus

- Ensisijainen asiakaslähde: käyttäjän toimittama `WhatsApp20with20Ojala%20Uradynamo.zip`, jonka sisältönä on `WhatsApp Chat with Johanna Ojala Uradynamo.txt`, **17 JPG-kuvaa ja kolme OPUS-ääniviestiä**. Koko tekstihistoria 1.–19.10. luettiin kronologisesti ja kaikki 17 kuvaa tarkastettiin. Vienti sisältää myös poistettuja ja tyhjiä viestejä, joiden sisältöä ei voi palauttaa tästä aineistosta.
- Alla `W:rivi` tarkoittaa alkuperäisen TXT-viennin rivinumeroa, `I:tiedosto` kuvaa ja `V:tiedosto aikaväli` ääniviestiä. WhatsApp-viennin kellonaikojen aikavyöhykettä ei ole ilmoitettu; ne esitetään viennin mukaisina. Teknisten todisteiden aikaleimat ovat UTC:ssa.
- Kaikki kolme ääniviestiä litteroitiin paikallisesti kahdella välimuistissa olevalla Whisper-mallilla (medium ja small). Koneellisen litteroinnin epäselviä erisnimiä, osoitteita tai sanoja ei käytetä varmoina vaatimuksina. Molemmat tulokset tukevat olennaisia palvelu- ja postiohjauspäätelmiä. Sanantarkkaa ihmiskuuntelun varmennusta ei ole; tarkkuusrajat ja lukukelpoinen litterointi ovat liitteessä.
- Sovelluksen vertailu tehdään **SHA:sta `d66036f38b8ee079793bff41fcb51349c1041a88`** worktreessä `.worktrees/final-readiness`. Alkuperäisen työtilan HEAD on eri, vanhempi `ffc77c5`; sen olemassa olevat muokkaus ja auditointitiedosto jätettiin koskematta. Etä-HEAD ja `origin/main` tarkastettiin lukemalla GitHub-etä; myöhempää main-muutosta ei löytynyt.
- Polut matriiseissa ovat tarkastetun SHA:n repositorypolkuja. Keskeinen [lähdekoodipuu](https://github.com/arcticpearl-tech/Uradynamo-webpages/tree/d66036f38b8ee079793bff41fcb51349c1041a88).
- Aiemmat testitulokset on merkitty historiallisiksi. Niitä ei lasketa tämän päivän tuotantotesteiksi. Julkaisun aiempi onnistuminen säilytetään käyttäjän 20.10. täsmennyksen mukaisesti.
- Raporttiin ei kopioida salasanoja, salasanatiivisteitä, istuntoja, API-avaimia tai koko asiakasrekisteriä. Alkuperäinen ZIP ja purettu raaka-aineisto ovat yksityisiä; niitä ei pidä commitoida.

## Asiakasviestien aikajana ja tulkinta

1. **1.10. 19.40–19.42, W8–11, I:IMG-20261001-WA0000/0001.jpg:** Johanna lähettää brändi- ja somekuvat sekä kutsuu niitä alustavaksi suunnitelmaksi. Ne ovat visuaalinen suunta, eivät hyväksytty lopullinen verkkosivumalli.
2. **3.10. 03.49, W15–49:** yksityiskohtainen tavoite: moderni ajaton monialainen sivusto; neljä kokonaisuutta; yksityis- ja organisaatioasiakkaiden selkeä jako; Kuka olen palveluiden jälkeen; ivory, vihreä, roosa ja pienet kultaiset yksityiskohdat; ilmavuus, kuvat, typografia, hillityt animaatiot ja erityisen hyvä mobiili; myöhempi laajennettavuus. Etusivun otsikon sanamuoto on ehdotus ("voisi olla"). Ulkoiset referenssit ovat inspiraatiota, eivät kopioitavia hyväksymismalleja.
3. **3.10. 13.27–15.29, W52–64:** omat FB/Instagram-kuvat ja `uradynamo`-tili täsmentävät brändiä. Tommi ehdottaa stock-kuvia kehitysvaiheen paikkamerkeiksi ja niiden vaihtamista omiin kuviin. Johanna vastaa myönteisesti. Tästä ei seuraa pysyvän stock-kuvaston hyväksyntää.
4. **7.10., W65–77:** Tommi esittelee sivuston ja adminin. Johanna lupaa tutustua. Tämä ei ole hyväksymistestin tulos. Viestissä jaetaan ylläpitotunnistetietoja; niitä ei toisteta tässä.
5. **8.10. 03.07, V:PTT-20261008-WA0000.opus:** uraohjauksen ja erityisen tuen viralliset paperit eivät vielä ole valmiit; esitystavaksi kevät 2027. Ryhmäohjaus ja ryhmäliikunta mukaan. Hieroja/urheiluhieroja-maininta koskee jo olemassa olevaa osaamista. Asiakas kiittää alkua ja suunnittelee oikeita valokuvia. Kiitos ei kumoa korjauspyyntöjä.
6. **8.10. 14.41–15.05, W79–85:** mobiilissa etusivun pitkä selaus tuntuu raskaalta; toive tiivistää/rytmittää. Tommi ehdottaa osioiden jakamista valikkoihin, Johanna haluaa nähdä miltä se näyttää. Tekstit ovat pääpiirteittäin hyvät, mutta hieronta/urheiluhieronta ja ryhmäliikunta pitää mainita. Erillisten sivujen toteutus on perusteltu vastaus pyyntöön; lopullista asiakashyväksyntää rakenteelle ei tässä anneta.
7. **8.–12.10., W86–115 ja I:IMG-20261008-WA0002.jpg, IMG-20261012-WA0000.jpg, kaksi 12.10. ääntä:** uuden domainin hankinta, vanhan webhotellin tarve sekä DNA-postin ja vanhan domainin edelleenohjauksen ero. **12.10. klo 16.05 äänessä Johanna hyväksyy vanhan suunnan ohjauksen katkeamisen**, kun ymmärtää DNA-postilaatikon olevan erillinen. Tämä myöhempi hyväksyntä korvaa olettaman, että vanha lsts-ohjaus olisi pakko säilyttää. DNA-postin ja tallennettujen viestien säilymistä ei silti ole todennettu. Tommin alustava lupaus ilmaisesta hostingista/postiohjauksesta ei todista käytössä olevaa palvelua.
8. **13.–14.10., W117–189 ja kahdeksan kyseisten päivien kuvaa:** Economy-webhotelli on avattu; sen sijaan sovitaan tavoitesuunnaksi Omat nimipalvelimet -palvelu. Domainin rekisteröinti/omistajuus pitää säilyttää. W184 ohjeistaa nimenomaan säilyttämään nykyiset nimipalvelimet, kunnes uudet tiedot toimitetaan.
9. **19.10., W190 ja I:IMG-20261019-WA0003.jpg:** välittäjä ilmoittaa palvelumuutoksen tehdyksi. Kuva ei vahvista Cloudflare-zonea, uusia nimipalvelimia, TLS:ää, MX:ää tai toimivaa sivustoa päädomainissa.

Myöhemmät todennettavat muutokset: 8.10. kevään 2027 rajaus korvaa 3.10. luonnoksen vaikutelman heti tarjolla olevasta uraohjauksesta; 12.10. klo 16.05 ääni hyväksyy vanhan postiohjauksen katkaisun DNA-laatikosta erillisenä. Vastaavaa selvää hyväksyntää neljännen kokonaisuuden uudelle nimelle tai hieronnan "Tulossa pian" -tilalle ei löytynyt. Kehittäjän ohjeita tai asiakkaan välittämiä palveluntarjoajan tarjouksia ei lasketa automaattisesti Johannan omiksi vaatimuksiksi tai toteutuneiksi muutoksiksi.

## Todisteavain — tämän auditoinnin uusi näyttö

Todisteet sijaitsevat työtilan `.worktrees/final-readiness/test-results/`-hakemistossa. Ne ovat paikallisia auditointitodisteita, eivät repositoryyn julkaistuja artefakteja. Keskeiset tulokset on siksi kirjattu myös tähän raporttiin.

- **E1, GitHub/Cloudflare 20.10.:** main `d66036f…`; tuotanto Worker `f13a557a-c9cf-4131-aad0-bc6e531fffc2`, liikenne 100 %, julkaisuviesti täsmällinen SHA. `johanna-cloudflare-live.json`, `johanna-versions.json`. Cloudflare build `e0447e7f-b1f4-4742-807c-03a349ecedfe` on success. PR #6 ja #7 merged; niiden head-SHA:t ovat tuotanto-SHA:n esi-isiä (git exit 0 molemmille).
- **E2, D1 20.10. noin 11.41 UTC:** `content_entries` on tyhjä, `media` on tyhjä. Julkaistujen CMS-ylikirjoitusten sijaan käytetään oletuksia. Kahdeksasta ajanvarauspalvelusta neljä aktiivisia. `johanna-audit-readonly.json`. Ensimmäinen lukuyritys palautti vanhentuneen OAuthin vuoksi 401; normaali Wrangler-lukutoiminto uudisti yhteyden ja uusintahaku onnistui. 401:tä ei tulkita sovellusviaksi.
- **E3, tuotantoselain 20.10. 11.43–11.44 UTC:** Chromiumissa 12 desktop-sivua (11 julkista + admin/login), mobiilissa etusivu ja ajanvaraus, WebKit-mobiilissa ajanvaraus ja admin/login: **16/16 navigaatiota HTTP 200**. Ei vaakaylivuotoa. Seitsemässä valitussa koko sivun axe-ajossa ei rikkomuksia; tämä ei ole täydellinen WCAG-vaatimustenmukaisuustodistus. Main-alueen kuvat latautuivat. `johanna-browser.json` ja PNG-kuvat.
- **E4, nykyinen palvelurajaus:** tuotannon availability-GET palautti uraohjaukselle, erityiselle tuelle, hieronnalle ja urheiluhieronnalle **404 unknown_service, 4/4**. `johanna-inactive-api.json`. POST-varauspolut tarkistettiin lähdekoodista ja paikallisilla integraatiotesteillä, ei oikealla tuotantovarauksella.
- **E5, tuotantosmoke 20.10.:** **9/9 PASS**: etusivu, ajanvaraus, health/D1, config, palvelut, ajat, admin/login, kirjautumispakko ja anonyymin admin-API:n esto. `johanna-smoke.log`.
- **E6, paikalliset yksikkö-/integraatiotestit 20.10.:** **324/324 PASS**, 20 tiedostoa, kesto 84,24 s. `johanna-unit.json/.log`. Sisältää aidon paikallisen D1/workerd-integraation, palvelurajaukset, atomisuuden, päällekkäisyyden, toistot, peruutuksen, authin, CMS:n ja toimitusvirheiden testejä. Nämä ovat osajoukkoja, eivät lisättävää erillistä 324 testin päälle.
- **E7, paikallinen ajanvaraus-E2E 20.10.:** ensimmäinen täysi ajo **14 PASS, 5 FAIL, 15 tarkoituksellista projektikohtaista SKIP**; 5,8 min. `johanna-booking-e2e.json/.log`, virheiden trace ZIPit ja kuvakaappaukset `booking-e2e/`. Vain viisi epäonnistunutta tapausta toistettiin uudella paikallisella testikannalla muuttamatta lähdekoodia, timeouteja tai assert-rajoja: **5/5 PASS, 53,3 s**, `johanna-booking-rerun.json/.log`, erillinen `johanna-booking-rerun-artifacts/`. Ensimmäistä ajoa ei muuteta jälkikäteen vihreäksi eikä uusintaa lasketa viideksi uudeksi ominaisuustestiksi.
- **E8, paikallinen admin-E2E 20.10.:** **26 PASS, 0 FAIL, 13 tarkoituksellista projektikohtaista SKIP**, kesto 4,5 min. `johanna-admin-e2e.json/.log`. Mukana kirjautuminen, salasanan vaihto, tekstin muokkaus/julkaisu, palvelun avaaminen, sarjat, tauot, peruutus ja mobiilikalenteri. Oikean tuotannon kirjautunutta ylläpitoa ei tämän luvan perusteella muuteta.
- **E9, vanha oikea varaus tarkistettu uudelleen 20.10.:** yksi vahvistettu Opinto-ohjaus 15.10.2026 klo 15.30–16.30, 60 lukkoriviä ja kaksi sent-outbox-viestiä. Koko kannan viisi outbox-riviä ovat sent ja kaikilla provider-id. Gmailissa alkuperäinen 11.10. viesti on edelleen **INBOX**-labelilla; SPF, DKIM ja DMARC pass koskevat lähettäjää `kytrai.com`, eivät `uradynamo.fi`:tä. Viesti ei syntynyt tämänpäiväisessä testissä.
- **E10, DNS/WHOIS 20.10.:** `johanna-audit-dns.json`, `johanna-audit-whois.txt`. WHOIS: Registered, UraDynamo Oy, voimassa 13.10.2027 asti, Domainkeskus Oy, NS `dnssec1/2/3.euronic.fi`, DNSSEC no. Windows-resolveri ja Googlen DoH: SERVFAIL; DoH kommentoi nimipalvelinten kieltäytyvän vastauksesta. Nykyinen Cloudflare-accountin zone-haku ei löydä `uradynamo.fi`:tä eikä Workers-custom-domain-listassa ole sitä.
- **E11, rajattu preview-uusintatarkistus 20.10.:** 36/36 peräkkäistä GETiä HTTP 200 (12/kohde: `/`, `/ajanvaraus`, `/yhteystiedot`), concurrency 1, ei 1102-virheitä. `johanna-preview-bounded.json`. Preview on edelleen **fbacd47**, versio `cf254b06-b87c-4665-b276-a90d003bd916`; sinne ei julkaistu d66036f:ää. Tämä ei ole tuotannon kuormitustesti eikä kumoa 19.10. concurrency 10 -poikkeamaa.
- **E12, Turnstile/mobiilivalikko 20.10.:** alkuperäisessä WebKit-admin-navigaatiossa yksi cross-origin-frame-pageerror. Erillisessä 20 sekunnin odotuksessa sama virhe ei toistunut, mutta kummassakaan automaatioselaimessa ei saatu todennettua normaalia Turnstile-tokenia. Mobiilivalikon palvelulinkistä navigointi onnistui. `johanna-turnstile-menu.json`. Ensimmäisen lisätarkistuksen liian laaja linkkivalitsin korjattiin vain auditointiskriptissä; siitä ei tehdä sovellusbugia.
- **E13, hyväksytty salasanavertailu 20.10. klo 12.35.58 UTC:** alkuperäisestä yksityisestä WhatsApp-aineistosta luettu vanha salasana verrattiin vain prosessin muistissa PBKDF2-SHA256-menetelmällä nykyiseen tuotantotiivisteeseen. Yksi tili tarkastettu, **sharedPasswordMatchesCurrent=true**, must_change=0. `johanna-password-check.json` sisältää vain boolean-tuloksen, lukumäärän, vaihtopäivän metadatan ja menetelmäkuvauksen, ei salasanaa tai tiivistettä. Ei kirjautumisyritystä, rotaatiota tai muita muutoksia.
- **E14, alkuperäisten viiden Playwright-tracen verkkotapahtumien jatkoanalyysi:** 20 ajan ryhmärajan, kaksoisklikkauksen ja kadonneen vastauksen tapauksissa `/api/booking/group/preview` palautti paikallisesti HTTP 500; kaikkien kolmen vastausrungossa on `Network connection lost`. Kaksi muuta epäonnistumista (yksittäinen varaus ja juuri varatuksi muuttunut aika) sisältävät vastaamatta jääneen availability-GETin, jonka trace-status on -1; sitä ei tulkita oikeaksi HTTP-statuskoodiksi. `johanna-trace-network-summary.json`. Analyysi luki vain säilytettyjä paikallisia traceja; uusia tuotantokutsuja ei tehty.

## A. Vaatimusmatriisi

Tila koskee rivin vaatimusta ja alla rajattua näyttöä. PASS ei tarkoita koko sovelluksen tai asiakkaan hyväksyntää. J = Johannan nimenomainen tavoite/pyyntö, V = visuaalinen toive/ehdotus, M = myöhempi korjaus, K = kehittäjän ehdotus, A = 20.10. auditointitoimeksiannon lisätarkistus.

### Rakenne ja brändi

| ID / päivä / lähde | Pyyntö ja luokka | Nykyinen toteutus / polku / historia | Näyttö | Tila / puuttuva työ |
|---|---|---|---|---|
| R01 · 3.10. W17,21–29 | J: neljä isoa palvelukokonaisuutta, monialaisuus | `src/content/services.ts`, `components/home/ServiceAreas.tsx`; kaikki neljä lähellä etusivun alkua | E2–E3 | PASS rakenteelle; neljännen nimen poikkeama R03 |
| R02 · 3.10. W18–20 | V: Osaamista, hyvinvointia ja suuntaa tulevaisuuteen | `content/home.ts`, `components/home/Hero.tsx` | E3, otsikko näkyy | PASS |
| R03 · 3.10. W28–29 | J: neljäs kokonaisuus Liikunta & valmennus | Toteutuksessa Liike & hyvinvointi, `content/services.ts`, `content/site.ts`; kuvaluonnoksessa myös Liikunta & hyvinvointi -variantti | W, kaikki brändikuvat, E3 | WAITING FOR CLIENT: lopullisen nimen hyväksyntä puuttuu; ei automaattista uudelleennimeämistä |
| R04 · 3.10. W32 | J: selkeä jako yksityisasiakkaille sekä yrityksille & organisaatioille | Kenelle-listat ja ryhmä-/organisaatio-CTA:t; ei nimenomaisia kahta sisääntulopolkua etusivulla/navissa | `content/services.ts`, `views/HomeView.tsx`, E3 | PARTIAL: suunnittele näkyvä asiakasryhmäjako asiakkaan hyväksyttäväksi |
| R05 · 3.10. W33 | J: Kuka olen vasta palveluiden jälkeen | Etusivulla Hero → palvelut → ExpertTeaser; pidempi `/uradynamo` | `views/HomeView.tsx`, E3:n järjestys ja mobiilikuva | PASS |
| R06 · 3.10. W33,49 | J: monialaisuuden hyöty ja tausta ymmärrettäviksi | TtM/fysioterapeutti/opettaja/liikunta/ohjauksen kokemus ja hyötylista | `content/about.ts`, `views/AboutView.tsx`, E3 | PASS esitystavalle; virallisten nimikkeiden vahvistus R18 |
| R07 · 1.–3.10. I:t ja W34 | V: ivory, vihreä, roosa, pienet kulta/roosakulta-yksityiskohdat | `app/globals.css`: paper #f6efe8, pine #1a352f, rose #be8c7e; logo roosakultainen | Kaikki kuvat tarkastettu, E3 | PASS päälinjalle; lopullinen makuhyväksyntä asiakkaalla |
| R08 · 1.–3.10. logokuvat | V: asiakkaan logo ja eteenpäin liikkuva hahmo | Vektoriksi uudelleen piirretty hahmo/sirppi ja sanamerkki, `brand/BrandMark.tsx`, `layout/Logo.tsx` | Vertailu 1.10. kuvakollaasiin ja E3 | PARTIAL: symboliikka vastaa, alkuperäisen vektorin/pikselitarkan logon hyväksyntää ei ole |
| R09 · 3.10. W36,40–49 | V: moderni, ilmava, premium, ei spa; vahva typografia ja pienet efektit | Playfair/Montserrat/Allura, väljät pinnat, harkittu rose, hero-animaatiot ja reduced-motion | `app/layout.tsx`, `globals.css`, E3 | PARTIAL: tekninen ilme vastaa pääsuuntaa; kuvan stock-painotus ja subjektiivinen hyväksyntä avoinna |
| R10 · 3.10. W36; 8.10. W79–81 | J/M: erityisen hyvä mobiili, pitkä etusivu tiiviimmäksi | Etusivun pitkät palvelutekstit erillisillä sivuilla; 390 px kuvassa korkeus 3946 px; ei ylivuotoa | `views/HomeView.tsx`, commit 42e2ccf osana PR6:ta; E3,E12 | PASS muutoksen toteutukselle; asiakas halusi nähdä lopputuloksen, joten hyväksyntä yhä PENDING |
| R11 · 8.10. W80–81 | K/M: osiot omiin valikkoihin, vaihtoehto asiakkaan arvioitavaksi | Neljä palvelusivua, `/palvelut`, mobiilivalikko | `layout/SiteHeader.tsx`, `views/ServiceView.tsx`, E3,E12 | PASS teknisesti; ehdotuksen lopullinen hyväksyntä ei käy ilmi |
| R12 · 3.10. W56 ja Instagram-kuvat | V: oikea UraDynamo-someprofiili | Header/footer `https://www.instagram.com/uradynamo/` | `content/site.ts`, `layout/SiteHeader.tsx`, `SiteFooter.tsx`, E3 | PASS linkin kohdeattribuutille; ei Instagram-tilin hallinnan testi |
| R13 · 3.10. W49 | J: uusia palveluita myöhemmin ilman koko sivuston uusimista | CMS-palvelulistat muokattavia; ajanvarauksen slug-lista ja palvelurivit kiinteitä, vaativat koodin/migraation lisäyksen | `cms/pages.ts`, `services/status.ts`, `migrations/0006_upcoming_services.sql` | PARTIAL: sisältö kasvaa, uutta varauspalvelua ei luoda kokonaan adminissa |
| R14 · 3.10. W49 | J: uusia tekijöitä myöhemmin | Esittely yhden asiantuntijan ympärillä; lukoissa resource=owner ja yhteinen kalenteri, ei tekijävalintaa | `content/about.ts`, `migrations/0001_cloudflare.sql`, `cloudflare/booking.ts` | PARTIAL tulevaisuusvalmius; tekijämalli suunniteltava ennen laajentamista, ei luvaton uusi ominaisuus nyt |

### Sisältö, pätevyydet ja kuvat

| ID / päivä / lähde | Pyyntö ja luokka | Toteutus / polku | Todellinen näyttö | Tila / puuttuva työ |
|---|---|---|---|---|
| R15 · 3.10. W23; 8.10. V 3–43 s | M: uraohjaus tulossa keväällä 2027, ei vielä virallista pätevyyttä | `content/services.ts`: coming/kevät 2027; D1 active=0; `about.ts` ei väitä uraohjaaja-nimikettä | E2–E4,E6 | PASS |
| R16 · 8.10. V 3–43 s | M: erityinen tuki mukaan, keväällä 2027 | coming/kevät 2027 ja active=0 | Samat polut ja E2–E4,E6 | PASS |
| R17 · 3.10. W23 | J: opinto-ohjaus, työnhaku, osaamisen tunnistaminen | Kaikki näkyvät Ura & osaaminen -sivulla; opinto-ohjaus varattavissa | `content/services.ts`, E2,E3,E5 | PASS sisällölle; opinto-ohjauksen nimike-/pätevyyskysymystä ei ratkaista päättelemällä uraohjausviestistä |
| R18 · 8.10. V 43–61 s, W85 | M: ryhmäohjaus/ryhmäliikunta ja hieronta/urheiluhieronta; oma hierojaosaaminen | Ryhmäpalvelut näkyvät. Hieronnat näkyvät Tulossa pian, active=0. Hieroja/urheiluhieroja-nimikkeet puuttuvat esittelystä | `content/services.ts`, `content/about.ts`, E2–E4; ääni sanoo osaamisen jo olevan olemassa | PARTIAL: pätevyyden puuttumista ei saa käyttää hierontojen sulkemisperusteena. Vahvista nimike ja palvelun oikea aloitus/saatavuus ennen avaamista |
| R19 · 3.10. W25 | J: opetus, koulutukset, luennot, työpajat, koulutussuunnittelu | Kaikki viisi omalla palvelusivulla, organisaatio-CTA | `content/services.ts`, E3 | PASS |
| R20 · 3.10. W27, vertailuluettelo A§3 | J/A: fysioterapia, toimintakyky, kehonhuolto/hyvinvointi; kuntoutus | Fysioterapia/toimintakyky/kuntoutus/henkilökohtainen ohjaus; kehonhuolto ja hyvinvointi myös Liike-sivulla | E3, `content/services.ts` | PARTIAL alkuperäiselle sijoittelulle: sisällöt ja painotus hieman erilaiset; ei poisteta muita sisältöjä ilman päätöstä |
| R21 · 3.10. W29; 8.10. W85 | J/M: PT, liikunnanohjaus, ryhmäliikunta, valmennus | Liike & hyvinvointi -sivulla ryhmäliikunta, liikunta, hyvinvointivalmennus ja henkilökohtainen ohjaus (personal training) | E3, `content/services.ts` | PASS sisällölle, R03 koskee kokonaisuuden nimeä |
| R22 · 3.10. W37,61–64; 8.10. V 78–101 s | J/K: aidot omat laadukkaat kuvat, stock vain välivaiheessa | Kaksi omaa kuvaa; hero ja valtaosa palvelukuvista Unsplashia; D1 media 0 | `content/images.ts`, E2,E3, kuvainventaario alla | PARTIAL / WAITING FOR CLIENT: kuvausaineisto ja valinnat puuttuvat |
| R23 · 8.10. W82, auditointi A§4–5 | K/A: asiakas muokkaa tekstejä ja kuvia itse | CMS, luonnos, esikatselu, julkaisu, versiohistoria, kuva/alt/focal point/R2; `cms/pages.ts`, `cloudflare/content.ts`, `components/admin/cms/`, `cloudflare/media.ts` | E6,E8, mutta ei tuotannon asiakasistunnon muokkausta | PARTIAL luovutuksen käytännön näytölle; tekstijulkaisu paikallisesti todennettu, tuotannon kuvalataus ei |
| R24 · A§3 | A: Git-oletukset, julkaistu D1 ja renderöinti vastaavat | D1 content_entries 0 → loadContent käyttää oletuksia; nähty sama neljän sivun sisältö ja statukset | `cloudflare/content.ts`, `cms/public.ts`, E2,E3 | PASS; ei CMS-ylikirjoituksia poistettu tai julkaistu |
| R25 · A§3 | A: Tulossa/Piilotettu ei ole varattavissa suoralla API-kutsulla | requireBookableService kaikissa luontipoluissa; julkaistu status ja active tarkistetaan palvelimella | `cloudflare/booking.ts`, `recurrence.ts`; E4,E6, `tests/unit/service-status.test.ts` | PASS yhdistetylle koodi-/integraatio-/tuotanto-GET-näytölle; tuotanto-POSTia ei kokeiltu |

### Ajanvaraus, ylläpito ja viestit

Näiden toimintojen täydellistä alkuperäistä asiakastilausta ei pidä keksiä: WhatsAppissa W68–82 admin esitellään ja muokkausmahdollisuus kerrotaan; yksityiskohtainen tekninen tarkistuslista tulee tämän auditoinnin toimeksiannosta A§5.

| ID / lähde | Tarkistettava toiminto | Toteutus / polku | Näyttö | Tila / rajoitus |
|---|---|---|---|---|
| T01 · A§5 | Yksittäinen varaus | `components/booking/BookingFlow.tsx`, `cloudflare/booking.ts` | E5,E6,E9; E7 epäonnistui ensin, läpäisi kohdennetun uusinnan | PARTIAL: paikallinen toteutus todennettu, ajon epävakaus ja tuore tuotannon lähetystesti avoinna |
| T02 · A§5 | Ryhmä-/moniaika- ja sarjavaraukset | `cloudflare/recurrence.ts`, BookingFlow, admin Calendar | E6,E7,E8 | PARTIAL: käyttöliittymä- ja infraepäonnistumiset erikseen selvitettävä; ei tämänpäiväistä tuotantoryhmää |
| T03 · A§5 | Aukiolot, tauot, poikkeukset, DST | Availability-rules/exceptions/blocks/series, Europe/Helsinki | `cloudflare/booking.ts`, `recurrence.ts`, E6,E8 | PASS paikalliselle integraationäytölle; tuotannon nykyisten sääntöjen liiketoiminnallinen sopivuus ei asiakkaan hyväksymä |
| T04 · A§5 | Tuplavarausten esto | Atominen D1 batch, interval-triggerit ja minute-lockit, idempotency | `migrations/0001_cloudflare.sql`, `0005_recurring_calendar.sql`, E6; E7 samanaikaiset asiakkaat -case PASS | PASS integraationa; selainajon muut epäonnistumiset eivät katoa |
| T05 · A§5 | Palveluiden avaaminen/sulkeminen | CMS-status + D1 active; luonnos ei avaa palvelua | `cloudflare/api.ts`, `services/status.ts`, E4,E6,E8 | PASS integraationa; tuotannon palveluja ei vaihdettu |
| T06 · A§5 | Mobiilikalenteri ja hallinta | Admin Calendar, responsiivinen valikko ja kortit | `components/admin/`, E8 | PASS paikalliselle mobiilikierrokselle; ei oikean asiakkaan laitteen hyväksyntää |
| T07 · A§5 | Sähköpostivahvistus, queue/outbox | Varaus ja outbox samassa batchissa; lease, provider-idempotency, retry/cron | `cloudflare/outbox.ts`, `booking.ts`, `worker.ts`, E2,E6,E9 | PARTIAL nykyisen E2E-ketjun osalta; vanha aito inbox-toimitus on todellinen mutta ei nykyversion uusi varaus |
| T08 · A§5 | Peruutus ja vapautuminen | Normaali polku yhteydenotto/vastausviesti → admin-peruutus; ei asiakkaan self-service-peruutuslinkkiä | `content/booking.ts`, `cloudflare/api.ts:157`, D1 release-lock-trigger; E6,E8 | PARTIAL: yksi vanha peruutettu varaus näkyy, mutta uuden saman testiajan varausta→peruutusta→vapautumista ei tehty |
| T09 · A§5 | Turnstile | Oikea widget; palvelin tarkistaa actionin ja hostname:n | `components/ui/Turnstile.tsx`, `cloudflare/security.ts`, E5,E6,E12 | PARTIAL: config on päällä, WebKit-virhe ja ihmisen oikean tuotantolähetyksen nykyinen näyttö puuttuvat |
| T10 · A§5 | Kirjautuminen ja salasanan vaihto | PBKDF2, lukitus, istunnot, CSRF, vaihdon pakko, reset-linkki | `cloudflare/auth.ts`, `password.ts`, E6,E8 | PASS paikallisen turvallisuuslogiikan osalta, tuotannon kirjautunut hyväksymiskierros UNVERIFIED |
| T11 · W7.10. + A§7 | WhatsAppissa jaetun salasanan poistuminen käytöstä | D1: 1 käyttäjä, must_change=0, password_changed_at asetettu | E13: vanha jaettu salasana vastaa nykyistä tuotantotiivistettä | FAIL: salasana on edelleen voimassa; turvallinen vaihto ja istuntojen tarkistus tarvitaan erikseen hyväksytyllä polulla |

## Kuvainventaario ja vaihdettavat kuvat

`src/content/images.ts` ja E3 vahvistavat:

- **Omat nykykuvat:** `expert` → `/images/johanna-muotokuva.jpg` (`/uradynamo`); `expertActive` → `/images/johanna-sali.jpg` (etusivun esittely). Ne vastaavat lähetetyn someaineiston henkilöä/rooleja. Ne ovat pieniresoluutioisia välivaiheen kuvia, eivät uusi ammattikuvaussarja.
- **Vaihda omiin ammattikuviin, kun saatavilla:** `hero` (etusivu), `career` (Ura-sivu, etusivun kortti ja palveluindeksi), `teaching` (Opetus ja kortit), `physio` (Fysioterapia ja kortit), `movement` (Liike ja kortit), `workspace` (Ura-sivun lisäkuva), `learning` (Opetuksen lisäkuva), `outdoors` (Fysioterapian ja Liikkeen lisäkuva), `conversation` (UraDynamo-sivun lisäkuva).
- Lähdekoodissa on **9 stock-kuva-avainta ja 2 omaa kuva-avainta**. Kaikki tarkastetut renderöidyt pääsisällön kuvat latautuivat. Tyhjiä mediaviittauksia/aktiivisia paikkamerkkejä ei tässä otoksessa nähty; galleriat ja videot ovat oletuksena tyhjiä ja piilotettuja.
- Asiakas voi vaihtaa viittauksia ja hallita kuvia adminissa, myös alt-tekstiä ja rajauksen keskipistettä. Tuotannossa media-taulu on tyhjä, joten asiakkaan omaa onnistunutta tuotantolatausta ei voi päätellä tästä.
- Kuvien uusiminen ei edellytä ulkoasun uudelleensuunnittelua. Valitse kuvaukseen ohjaus-, opetus-, fysioterapia- ja liikuntatilanne sekä pysty- ja vaakaversiot. Logon lopullinen alkuperäistiedosto on eri hyväksyntäasia kuin valokuvat.

## Domain, TLS ja sähköposti — erillinen käyttöönotto

1. **Rekisteröinti PASS:** `uradynamo.fi` on UraDynamo Oy:n nimissä, rekisteröity 13.10.2026 ja voimassa 13.10.2027 asti. Tämä vahvistaa 14.10. kuvassa näkyvän tiedon. Se ei todista toimivaa delegaatiota. [Traficomin verkkotunnushaun kuvaus](https://traficom.fi/fi/fi-verkkotunnukset/fi-verkkotunnushaku) erottaa rekisteröintitilan ja muut tilat; tämän auditoinnin varsinainen tilatieto tuli `whois.fi`:stä.
2. **DNS ja reititys FAIL:** nimipalvelimet ovat edelleen dnssec1/2/3.euronic.fi. `uradynamo.fi` ja `www.uradynamo.fi` palauttavat SERVFAIL. Sama havainto `lsts.fi`:llä. Tämä on tämän päivän havainto, ei vanhan NXDOMAIN-raportin kopio. Syynä näkyy resolverin mukaan vastaamisesta kieltäytyvä delegaatio; tarkkaa välittäjän palvelinvirhettä ei ole todistettu.
3. **Cloudflare-zone/domain-liitos puuttuu tarkastetulta tililtä:** zone-haku tyhjä eikä kumpaakaan UraDynamo-hostnamea ole Workers-custom-domain-listassa. Tämä ei todista, ettei asiakkaalla olisi zonea toisella tilillä.
4. **TLS päädomainille UNVERIFIED:** DNS ei ratkaise, joten toimivaa sivuston TLS-ketjua ei saatu varmennettua. Workers.dev toimii HTTPS:llä. Ei ole näyttöä siitä, että päädomainin sertifikaatti olisi käyttövalmis.
5. **Osoitteet PARTIAL:** live APP_BASE_URL on `https://uradynamo-webpages.t3jato02.workers.dev`; canonicalit renderöityvät `https://uradynamo.fi`-osoitteisiin. Workers.dev palvelee hyväksyttyä väliaikaista tuotantoa, mutta canonicalin kohde ei toimi. Domainvaiheessa APP_BASE_URL, canonical, sallitut originit, Turnstile-hostnamet, sähköpostilinkit ja www-kanonisointi täytyy todentaa yhdessä.
6. **Lähtevä Resend PARTIAL:** sovelluksen emailConfigured=true, vanhat viisi outbox-riviä sent/provider-id ja oikea asiakasvahvistus inboxissa. Tämän viestin SPF/DKIM/DMARC pass koskee `kytrai.com`-lähetysdomainia. Se ei vahvista SPF:ää, DKIM:ää tai DMARCia `uradynamo.fi`:lle, jonka DNS ei nyt ratkea. Resend-domainien hallintatilaa ei tässä tunnistettu erillisestä Resend-tilistä.
7. **Saapuva posti UNVERIFIED:** DNA-postilaatikon olemassaolo ja vanha lsts-osoitteen ohjaus tulevat asiakkaan 12.10. viesteistä. **Vanhan ohjauksen katkeaminen on hyväksytty 12.10. klo 16.05 äänessä**, joten sen säilyttämistä ei aseteta uudeksi ehdottomaksi asiakasvaatimukseksi. DNA-laatikon nykyistä toimintaa, vanhojen viestien säilymistä tai uuden UraDynamo-postiosoitteen vastaanottoa ei testattu eikä Domainkeskuksen/DNA:n hallintaa nähty. LSTS:n SERVFAIL ei yksin todista DNA-laatikon olevan rikki.
8. **LSTS-web-uudelleenohjaus WAITING FOR CLIENT:** vanhan postiohjauksen katkaisun hyväksyntä ei ratkaise domainin omistuksen jatkoa tai vanhojen web-linkkien 301-ohjausta. Niistä ei löydy lopullista päätöstä.

Domainkeskuksen ilmoittama 19.10. palvelumuutos on **todennettu kuvasta**, mutta tekninen domainin käyttöönotto on edelleen tekemättä. Auditoinnissa ei muutettu palveluita tai tietueita eikä otettu yhteyttä välittäjään.

## Ajanvarauksen todellinen ketju ja testien rajat

**Aito historiallinen ketju:** asiakas teki eri varauksen kuin alkuperäisessä testisuunnitelmassa. Toteutunut varaus on Opinto-ohjaus 15.10.2026 klo 15.30–16.30 osoitteelle `tommi@keikkadiili.fi`; suunniteltu Fysioterapia 14.10. klo 09 ei ole sama testi. Nykyinen D1-luku vahvistaa toteutuneen varauksen confirmed-tilan, 60 minuutin lukot ja kaksi lähetettyä viestiä. Inbox-viesti vastaanotettiin 11.10.2026 klo 22.47 UTC, joten se on ennen d66036f-julkaisua. Sitä ei nimetä tämän version uudeksi E2E-testiksi.

Kannan toinen, peruttu Tutustumiskeskustelu on eri varaus. Sen cancelled-tila ja yksi sent-peruutusviesti eivät osoita yllä olevan Opinto-ohjauksen peruuntuneen. Menneeseen Opinto-ohjaukseen ei tehty ylläpidon normaalipolun vastaista peruutusta eikä sitä yritetä käyttää tulevan saatavuuden vapautumistestinä.

**Tämän päivän paikallisen ajanvarauksen E2E-ajon viisi FAILia:** yksittäinen varaus, 20 ajan ryhmäraja, kaksoisklikkaus, juuri varatuksi muuttuneen ajan korjaus ja kadonneen vastauksen uusinta. Näissä käyttöliittymän odotetut elementit eivät ilmestyneet viiden sekunnin assert-aikaan. Lokissa on myös Wrangler ProxyWorkerin `Network connection lost` -virheitä sekä uudelleenyrityksellä palautunut CSS-yhteys. Näyttö ei vielä yksilöi jokaista vikaa pelkäksi testiinfraksi tai tuotannon sovellusviaksi. Tulosta ei vaihdeta PASSiksi sillä perusteella, että 19.10. vastaava testi oli vihreä. Rinnakkaiset asiakkaat, usean päivän ryhmä, vanhentuneen esikatselun hylkäys ja mobiilivaraukset läpäisivät samassa ajossa.

**Kohdennettu uusinta:** samat viisi epäonnistunutta desktop-tapausta läpäisivät kaikki uudella paikallisella testikannalla. Testikoodia, sovellusta tai odotusrajoja ei muutettu. Tämä tukee ajoittaista infrastruktuuri-/ajoitusongelmaa, mutta sen tarkka syy ei ole todistettu. Ensimmäinen 5 FAILin ajo ja sen tracet säilyvät; raportti ei esitä yhtä jälkikäteen muodostettua puhdasta 19/19 koko ajon tulosta.

**Traceihin perustuva tarkennus E14:** kolmessa tapauksessa käyttöliittymän odotus epäonnistui paikallisen preview-POSTin HTTP 500 / `Network connection lost` -vastauksen jälkeen; kahdessa saatavuus-GETille ei ole valmistunutta vastausta. Pelkkä assert-timeoutin kasvattaminen ei korjaa näitä kolmea verkkovirhettä. Paikallisen Wrangler UserWorker -yhteyden katkeamisen perimmäinen syy on edelleen selvittämättä. Näitä 500-virheitä ei yhdistetä todisteetta tuotannon 503/1102-resurssivirheisiin eikä niistä päätellä tietokannan atomisuusvirhettä.

Tuotannossa ei lähetetty oikeita varauksia, yhteydenottoja, kirjautumisia, peruutuksia tai CMS-julkaisuja. Tuotannon saatavuus-GET tekee sovelluksen normaalia rate-limit-kirjanpitoa; lukevat sivukierrokset eivät tarkoita, ettei yksikään tekninen laskuri päivittyisi. R2:n oikeaa tuotantolataus→näyttö→poisto-ketjua ei tehty, eikä tyhjä mediataulu todista sitä.

## Avoimet suorituskyky- ja Turnstile-havainnot

- 19.10. vanhalla tuotanto-SHA:lla havaittiin HTTP 503 / 1102 ja GraphQL exceededResources. Myöhemmän fbacd47-optimoinnin preview-ajossa 10/36 pyyntöä oli 503/1102; paikallisessa 432 GETin ajossa kaikki vastaukset olivat 200, mutta yksi concurrency 10 -vaihe ylitti p95-rajan: noin 3358 ms > 3000 ms. Nämä ovat **historiallisia avoimia havaintoja**, eivät tämän päivän virhemääriä.
- 20.10. rajattu tuotantoselainkierros ja smoke eivät toistaneet 503/1102:ta. Previewn concurrency 1 -tarkistus oli 36/36 HTTP 200. Näin pieni ja erilainen otos ei sulje aiempia kuormituspoikkeamia. Tuotantoon ei tehty kuormitustestiä.
- Aiempi Lighthouse oli paikallinen laboratorioajo, ei kenttämittaus: etusivun/ajanvarauksen LCP-parannusta ei todistettu, yhteydenottosivulla oli parannus. Auditointi ei esitä vanhoja LCP-lukuja nykyisen tuotannon latausnopeutena. Tuoreita tuotannon Core Web Vitals -kenttämittauksia ei ole.
- Tarvitaan nykyisen Workers-tilauksen ja CPU-/resurssirajojen varmistus sekä versioon sidottu request outcome / CPU-telemetria. Virheen syytä ei päätellä pelkästä p95:stä eikä ehdoteta luvatta laskutettavaa palvelumuutosta. Optimointia ei ole osoitettu valmiiksi.
- Turnstilen WebKit-cross-origin-poikkeama toistui kerran nykyisellä SHA:lla. Erillinen odotus ei toistanut poikkeamaa eikä vahvistanut tokenia. Automaatio voi itse saada haasteen; tästä ei yksin voi päätellä, että jokaisen oikean käyttäjän kirjautuminen olisi rikki. Tarvitaan normaalilla tuetulla käyttäjäselaimella tehty oikea hyväksymiskierros ilman bypassia.
- **Virallisen dokumentaation tarkennus:** Cloudflare ilmoittaa, ettei Playwrightin kaltaista selainautomaatiota tueta tuotantohaasteiden ratkaisemiseen, ja suosittelee erillisiä testiavaimia automatisoituihin Turnstile-testeihin. Tässä auditoinnissa ei vaihdeta tuotannon avaimia testiavaimiin. Automaation puuttuva token on siten tämän hyväksymisnäytön rajoitus, ei itsenäinen varmennettu tuotantovika. [Tuetut selaimet](https://developers.cloudflare.com/cloudflare-challenges/reference/supported-browsers/), [Turnstilen testaaminen](https://developers.cloudflare.com/turnstile/troubleshooting/testing/). Oikean käyttäjän testi jää UNVERIFIED, ja yksittäinen WebKit-poikkeama säilyy havaintona, jonka toiminnallinen vaikutus on näyttämättä.

## Julkaisuhistoria ja jo valmis näyttö

- [PR #6](https://github.com/arcticpearl-tech/Uradynamo-webpages/pull/6): merged 11.10., head `022176f0e7c43908a95f6c86fd9fa5a49fcb8d49`, merge `486f2f1…`. Muutokset ovat nykyisen live-version esi-isiä.
- [PR #7](https://github.com/arcticpearl-tech/Uradynamo-webpages/pull/7): GitHub näyttää merged 19.10., head/merge `b9b46eb…`. Footer on live-versiossa, ja d66036f täydentää uuden välilehden turvalliset attribuutit.
- [Nykyisen SHA:n GitHub CI](https://github.com/arcticpearl-tech/Uradynamo-webpages/actions/runs/39312381973): completed/success. Edellisen fbacd47:n CI myös success. PR7:n erillinen [readiness-ajo](https://github.com/arcticpearl-tech/Uradynamo-webpages/actions/runs/39258124664) on yhä historiallisesti failure; sitä ei nimitetä vihreäksi. Tämä ei muuta onnistuneen normaalin production-putken tulosta.
- Cloudflare build `e0447e7f-b1f4-4742-807c-03a349ecedfe`: success, exact SHA, 324/324 testit, typecheck/lint/build sekä 9/9 production smoke PASS. Live 100 % yllä ilmoitetulla Worker-versiolla. Ei myöhempää main-SHA:ta tai julkaisua havaittu.
- Footerin säilytetty 19.10. tuotantonäyttö: 11 julkista sivua, 390/768/1440 px, saavutettavuus/kontrasti, oikean Kytrai-sivun popup ja null window.opener PASS. `release-d66036f-footer-production.json`, `release-d66036f-build.log`, `release-d66036f-version.json`. Käyttäjä vahvisti tämän valmiiksi 20.10. Footer ei ole korjauslistalla.

## B. Puutteet ja prioriteetit

### P0

Ei tässä aineistossa todennettua P0-tason tietomurtoa, tuotannon tietojen rikkoutumista tai käyttövaltuuksien ohitusta. Tämä ei ole kattavan penetraatiotestin hyväksyntä. Aineistossa on jaettuja tunnistetietoja, joiden käsittely/rotaation näyttö on erillinen asia.

### P1 — lopullista käyttöönottoa tai hyväksymisnäyttöä estävät

1. **Domain ja postireittien tila:** `uradynamo.fi`/www ja myös lsts.fi SERVFAIL, ei UraDynamo-custom-domainia tarkastetulla Cloudflare-tilillä. APP_BASE_URL/canonical eivät osoita samaan toimivaan julkiseen alkuperään. Palvelumuutos ei ole sama kuin käyttöönotto.
2. **Ajanvarauksen E2E-ajon epävakaus:** ensimmäisessä ajossa viisi epäonnistumista, kohdennetussa uusinnassa samat viisi PASS samoilla rajoilla. Rajaa infra vs ajoittainen sovelluksen virhe tracejen avulla ennen vakausväitettä. Älä korjaa tuotantoa tai pidennä testirajoja vain saadaksesi vihreää.
3. **Oikean nykyversion hyväksymisketju puuttuu:** oikea varaus, admin, palvelimen tallennus vain kerran, saatavuus, outbox/provider/inbox ja normaali peruutus/vapautuminen samaan uuteen tulevaan testiaikaan. Tarvitsee erillisen hyväksynnän; vanhaa mennyttä testiä ei kierrätetä.
4. **Turnstilen nykyisen käyttäjäpolun hyväksymisnäyttö:** WebKit-havainto ja oikean käyttäjän tokenin/lähetyksen näytön puute. Tämä on todentamisaukko, ei varmennettu yleinen käyttökatko: Cloudflare ei tue Playwrightia tuotantohaasteiden ratkaisemiseen. Korjausta ei tehdä automaation epäonnistumisen perusteella; ensin oikea käyttäjätoisto ja widget/hostname/CSP/selain-version näyttö.
5. **Kuormituspoikkeamien sulkemisnäyttö puuttuu:** tämän päivän kevyt testi ei toista aiempaa ongelmaa mutta ei kata sitä. Tarvitaan versioon sidottu resurssiselvitys ja hyväksytty preview-kuormitusmatriisi.
6. **Vanha jaettu ylläpitosalasana on edelleen voimassa, varmennettu E13:** vaihtopäivän metadata ei tarkoittanut tämän WhatsApp-salasanan mitätöintiä. Vaihda omistajan hyväksymällä normaalilla polulla uuteen yksilölliseen salasanaan, jota ei jaeta keskustelussa, ja varmista vanhan salasanan sekä muiden istuntojen mitätöinti. Auditointi ei sisällä vaihtolupaa eikä tunnuksia muutettu. Myös webhotellikuvassa on tunnistetietoja; niiden nykyinen voimassaolo kuuluu palvelun omistajan varmistukseen, ei auditoinnin kirjautumisyrityksiin.
7. **Johannan lopullinen hyväksyntä puuttuu.** Myönteinen luonnospalaute ja omistajan tekninen release-lupa eivät korvaa sitä.

### P2 — sisältö ja käytettävyys

1. Selkeä yksityis-/organisaatiopolku on vain osittainen (R04).
2. Hieronta-/urheiluhierontaosaamisen esittäminen ja Tulossa pian -tilan asiakaspäätös (R18); älä väitä pätevyyttä keskeneräiseksi vastoin ääntä.
3. Neljännen palvelukokonaisuuden lopullinen nimi sekä alkuperäisen fysioterapia-painotuksen kehonhuolto/hyvinvointi (R03,R20).
4. Yhdeksän stock-kuva-avainta ja kaksi välivaiheen omaa kuvaa vaihdettava sovitun ammattikuva-aineiston mukaisesti; ei perusteetonta ulkoasuremonttia.
5. Lopulliset ammattinimikkeet, logoversio, yrityksen perustiedot, hinnat/kestot ja oikeudelliset tekstit vahvistettava. `docs/CONTENT.md` sisältää yhä avoimia hyväksyntöjä. WHOISista löytyy yritystietoja, mutta niitä ei julkaista automaattisesti asiakkaan puolesta.

### P3 — myöhempi kehitys

Uusien tekijöiden tietomalli/kalenteriresurssit, ajanvarauspalveluiden luonti adminissa, tuotannon pitkäaikaiset nopeus-/virhemittarit ja tarvittaessa asiakkaan oma peruutuspolku. Viimeistä ei ole tunnistettu WhatsAppista nimenomaiseksi itsepalveluvaatimukseksi, joten puuttuva self-service-linkki ei yksin ole vaatimusrikkomus.

## C. Asiakkaalta tarvittavat päätökset

1. Hyväksyykö Johanna nykyisen lyhyen etusivun, neljännen palvelukokonaisuuden nimen ja ehdotuksen selkeästä yksityis-/organisaatiopolusta?
2. Mitkä nimikkeet saa julkaista, ja avataanko hieronta/urheiluhieronta nyt vai minä ajankohtana? Opinto-ohjauksen nykyinen saatavuus vahvistettava erikseen; uraohjauksen ja erityisen tuen kevät 2027 on jo viestissä.
3. Mitkä ammattikuvat ja logon alkuperäistiedosto ovat lopulliset? Samalla vahvistetaan puuttuvat yritys-/palvelu-/ehtotiedot.
4. Mikä on uusi saapuvan UraDynamo-postin tavoiteosoite, ja halutaanko vanhalle lsts.fi-verkkosivulle 301-ohjaus? Vanhan postiohjauksen katkaisua ei kysytä uudelleen jo hyväksyttynä asiana; DNA-laatikon ja viestien säilyminen varmennetaan.
5. Sovitaan erikseen tuleva tuotantotestiaika/vastaanottaja/peruutus sekä Johannan kirjallinen loppuhyväksyntä korjausten ja domainkierroksen jälkeen.

## Korjaussuunnitelma — ehdotukset, ei toteutettuja muutoksia

**Ensin tunnusrotaatio:** omistaja vaihtaa nykyisessä suojatussa ylläpitoistunnossa tai hyväksytyn palautuspolun kautta salasanan ja varmistaa muiden istuntojen mitätöinnin. Uutta salasanaa ei lähetetä tähän keskusteluun. Tämän voi tehdä olemassa olevalla toiminnolla ilman sovelluksen uutta branchia tai deployta; tarvitaan erillinen muutoksen valtuutus. E13:n perusteella tätä ei jätetä pelkäksi lisäselvitykseksi.

1. **`audit/booking-e2e-diagnosis-2026-10-20`:** säilytä kaikki viisi tracea, yksilöi epäonnistuneen pyynnön status/virhe ja käyttöliittymän tila, erota Windows/Wrangler-proxy tuotanto-ongelmasta, toista kohdennetusti puhtaassa paikallisessa ympäristössä. Jos sovellusvika todetaan, esitä pieni korjaus ja täsmällinen testi ennen toteutusta.
2. **`fix/turnstile-browser-compatibility`:** oikean selaimen toisto, widgetin valmis/virhe/expiry-tilat ja sallittujen hostnamejen tarkistus. Älä mockaa tuotannon Turnstilea tai poista tarkistusta.
3. **`perf/worker-resource-verification`:** ota nykyversion CPU/outcome-telemetria talteen; vahvista Workers-tilaus ja raja omistajan kanssa; aja hyväksytty matriisi erillisillä preview-D1/R2/Queue-resursseilla. Älä muuta laskutusta tai production-resursseja auditoinnin nojalla.
4. **`content/johanna-final-acceptance`:** tee vain Johannan hyväksymät asiakaspolku-, nimike-, saatavuus- ja kuvamuutokset. Lue CMS:n tuore versio ensin ja säilytä optimistinen versiosuoja. Uudet CMS-muutokset eivät saa korvautua oletuksilla.
5. **Erillinen domain-runbook / `release/domain-activation`:** inventoi ja varmuuskopioi nykyiset DNS- ja postireitit välittäjältä; varmista palvelumuutoksen tarkka sisältö ja tila; luo/tarkista oikean tilin zone ja varatut Cloudflare-nimipalvelimet; valmistele apex/www/TLS ja mail-tietueet; pyydä konkreettisen suunnitelman erillinen muutoslupa; vasta sen jälkeen vaihda DNS, yhteensopiva APP_BASE_URL/hostname-konfiguraatio hyväksytyn SHA:n julkaisuna ja varmista molemmat web-hostit sekä posti molempiin suuntiin. Älä irtisano/poista vanhaa postipalvelua tämän raportin perusteella.
6. Lopuksi hyväksytty tulevan ajan tuotanto-E2E ja Johannan hyväksyntäpöytäkirja. Muutoksia ei mergeä, pusheta tai julkaista tämän auditoinnin yhteydessä.

## Liite: kuva-aineiston kattavuus

- 1.10.: WA0000 (oma salikuva/brändi), WA0001 (yhdeksän ruudun visuaalinen luonnos).
- 3.10.: WA0004 (FB-uudistus/vanha LSTS), WA0002 (Instagram-profiili), WA0003 (kolmen somekuvan ruudukko ja logovariantit), WA0005 (Instagram-QR/profiilinimi).
- 8.10.: WA0002 (domainin hankinnan/webhotellin tarjous).
- 12.10.: WA0000 (välittäjän ehdotus vanhan hotellin tyhjentämisestä; sisältää postien poistamisen riskin).
- 13.10.: WA0001, WA0004, WA0000, WA0003, WA0002 (Economy-tilaus, palvelin-, posti- ja hallintaohjeet; yhdessä myös tunnistetietoja, joita ei kopioida tähän).
- 14.10.: WA0000, WA0001 (uusimiskehotus, jota ei oteta nykytilaksi ilman WHOISia), WA0002 (rekisteröinti/omistajuus).
- 19.10.: WA0003 (palvelumuutoksen valmistumisilmoitus).

Ulkoisten referenssien nimet W40–46 on luettu. Niiden tarkkoja URL:eja ei viennissä ole; samannimisiä ulkoisia sivuja ei arvata hyväksytyiksi referensseiksi. Visuaalinen vertailu tehtiin toimitettuihin todellisiin kuviin, ei kuvitteelliseen pikselitarkkaan verkkosivumalliin.

## Liite: ääniviestien litterointi

Kaikki kolme tiedostoa dekoodattiin ja litteroitiin **faster-whisper medium/int8** -mallilla, suomen kieli pakotettuna, beam size 5 ja VAD. Koko aineisto ajettiin myös **small/int8** -mallilla. Molemmat tukevat samoja olennaisia vaatimuksia: kevät 2027 koskee uraohjausta/erityistä tukea; hierojaosaamisesta puhutaan nykyisenä; 12.10. jälkimmäinen ääni hyväksyy vanhan postiohjauksen katkeamisen. Ääniä ei lähetetty ulkopuoliseen litterointipalveluun.

Alla on lukukelpoinen, välimerkein ja ilmeisin puhekielen korjauksin normalisoitu litterointi. Täytesanoja on tiivistetty; kyse ei ole sanantarkaksi sertifioidusta ihmislitteroinnista. Mallien keskivirheluvuista ei johdeta prosentuaalista oikeellisuusväitettä. **Epäselvät erisnimet ja sähköpostiosoitteiden tarkka kirjoitusasu ovat UNVERIFIED**, eikä niitä käytetä päätöksiin. Alkuperäiset aikaleimatut mallilitteroinnit ovat yksityisessä hakemistossa `test-results/johanna-whatsapp/transcripts.json` ja `transcripts-crosscheck.json`.

### V1 — PTT-20261008-WA0000.opus, 8.10. klo 03.07, kesto 100,97 s

- **0–4 s:** Mahtavaa tekemistä, kiitos Tommi tosi paljon.
- **4–31 s:** Kommentoin sen verran, että kun minulla ei ole vielä niitä uraohjaajan virallisia papereita eikä erityisestä tuesta — sen erityisen tuenkin voisi sinne mainita — niin mietin, että pitäisikö kirjoittaa jotenkin, että tulossa keväällä 2027.
- **31–43 s:** Siinä vaiheessa, kun saan paperit virallisesti, vapauttaa se enemmän tarjontaan tai keksiä jotain sen suhteen.
- **43–51 s:** Ryhmäohjaus, ryhmäliikunta, ne voi nimetä sinne.
- **51–61 s:** Sitten mietin hierontaa. Olen siis hieroja / [urheiluhieroja; sanan äänneasu mallissa epävarma]. Olen itse asiassa nyt opettamassakin hierojia täällä Oulussa.
- **61–73 s:** Kolmen päivän pesti tämän loppuviikon. Olen niissä kiinni ja täysin työllistetty, kun pitää vielä illaksi mennä ohjaamaan.
- **73–79 s:** Aivan mahtava alkualoitus, näyttää tosi hyvältä.
- **79–101 s:** Pientä fiksausta. Minun pitää saada yhteys [kuvaajan nimi epäselvä], jos voisi ottaa minusta kuvia noiden kuvien tilalle. Olit laittanut tosi hyviä kuvia; niistä vähän inspiraatiota, jos otetaan ihan aitoja kuvia.

**Vaatimuspäätelmä:** virallisten papereiden puute ei koske automaattisesti hierontaa. Se koskee viestin alkuosan uraohjausta ja erityistä tukea. Hieronnan nimike ja tarkka saatavuus pitää erottaa toisistaan. Äänen palaute on myönteinen luonnospalaute korjaustoiveineen, ei lopullinen hyväksyntä.

### V2 — PTT-20261012-WA0001.opus, 12.10. klo 15.45, kesto 56,37 s

- **0–14 s:** Minulla on DNA-webmail, johon he ovat ohjanneet nuo, DNA-sähköpostiini/webmailiin.
- **14–35 s:** Eli tarkoittaako se, että vaikka nettisivujen suunnalta laitettaisiin kaikki kiinni, niin minulle tulee silti tuonne? Kun minulla on DNA-webmail, sehän loppuu vasta jos irtisanon sen DNA:lta; pitäisi silti tulla sähköpostit sinne.
- **35–47 s:** Se toimii [vanhan lsts.fi-sähköpostiosoitteen kautta] tai [DNA-osoitteen kautta; osoitteiden tarkka saneltu kirjoitusasu epäselvä].
- **47–56 s:** Tuo on niin sekava, että haluan UraDynamolle jonkun fiksumman systeemin.

**Vaatimuspäätelmä:** Johanna kysyy postilaatikon ja ohjauksen riippuvuudesta; tämä on vielä kysymys/oletus, ei tekninen todistus säilymisestä. Uudelle brändille halutaan selkeämpi postijärjestely.

### V3 — PTT-20261012-WA0002.opus, 12.10. klo 16.05, kesto 37,39 s

- **0–21 s:** Se on sieltä ohjattu tuohon. Jos joku uusi asiakas ottaisi sieltä yhteyttä, ne eivät tule, mutta ei se haittaa, sen voi katkaista. Muut mitä minulle on tullut tulevat sitten sieltä. [Lyhyt puhekielinen yhdyslause epäselvä.]
- **21–32 s:** Pitää vain ottaa UraDynamo käyttöön. Hoksasin itsekin, että ne ovat erillisiä, eli sähköpostihan toimii edelleen.
- **32–37 s:** Ei mitään hätää, sanoin että ne voi katkaista kaikki sieltä suunnalta.

**Myöhempi hyväksytty muutos:** Tommin klo 16.02 selvennyksen jälkeen Johanna hyväksyy vanhan suunnan ohjauksen katkaisun ja erottaa sen DNA-postilaatikosta. Tulkintaa tukevat molemmat mallilitteroinnit ja viestien järjestys W108–115. Tämä ei anna auditoinnille lupaa katkaista mitään nyt, eikä se ole uuden domainin/postin käyttöönottotodistus. LSTS-verkkosivun 301-ohjausta ei käsitellä tässä äänessä.

## Auditoinnin toteutuneet muutokset ja jatkoraja

Sovelluksen version d66036f lähdekoodia ei muutettu. Uusi raportti on alkuperäisen työtilan `docs/`-hakemistossa; testien apuskriptit, yksityinen lähdeaineisto ja raakatodisteet ovat sivuutetussa `test-results/`-hakemistossa. PR:iä ei avattu/mergeätty, mainiin ei pushettu, tuotantoa ei julkaistu, D1-migraatioita ei ajettu eikä DNS:ää muutettu. Paikalliset E2E-kannat alustettiin erillisiin tarkistettuihin `.wrangler/*-e2e-state`-polkuihin.

Automaattinen hyväksyntätarkastus esti aluksi yrityksen verrata WhatsAppissa jaettua salasanaa muistissa nykyiseen tuotantotiivisteeseen. Perusteluna oli tunnistetietojen käsittelyyn liittyvä riski ja erillisen täsmällisen valtuutuksen tarve. Estoa ei kierretty. Raportin valmistumisen jälkeen omistajalta pyydettiin nimenomainen lupa juuri tähän vain muistissa tehtävään vertailuun ilman kirjautumista, tulostamista tai muutoksia; omistaja hyväksyi sen. Valtuutettu vertailu onnistui (E13), ja T11 on nyt FAIL. Tunnuksia ei vaihdettu. Aiempi tarkastuseste ei enää estä vertailua, joten sitä ei raportoida avoimena lupapyyntönä.

Omistaja pyysi tämän jälkeen jättämään salasanan nyt sivuun. Salasanaan ei kohdisteta jatkotoimia tässä vaiheessa. Varmennettua T11-havaintoa ei poisteta eikä sen tilaa vaihdeta PASSiksi; muiden kohtien tutkiminen jatkuu siitä riippumatta. Tämä työjärjestyspäätös ei ole tunnusrotaation toteutus tai uuden tuotantojulkaisun hyväksyntä.
