# Pages Free -julkaisupolku: toteutus ja todennus

## 23.10.2026 jatkokehityksen tilapäivitys

Uudempi julkisten sivujen kuormituskoe sai kaikki 60/60 CPU-näytettä: 0–5 ms, myös viidellä rinnakkaisella pyynnöllä, ei Error 1102 -virheitä. Ehdokkaan 9d2b16a suojatut admin-API:t läpäisivät 50/50 näytteellä (enintään 6 ms); CMS-sisällön kylmä haku laski 53 ms:stä 2 ms:iin. Saatavuushaussa oli edelleen 12 ms:n näyte. Uudempi offset-laskennan optimointi läpäisi neljä Temporal-vastaavuustestiä, mutta etämittaus on uusittava. RC-ajastus on palautettu viiden minuutin väliin.

Omistaja hyväksyi erikseen SQLite Durable Objects Free -salasanalaskennan. Kehitysmuutos siirtää vain PBKDF2-tarkistukset, hajautuksen ja tuntemattoman käyttäjän ajoitustasauksen yksityiseen RPC-kutsuun. Kierrosmäärä säilyy 100 000:ssa. Salasanoja ei tallenneta DO:hon eikä sille ole julkista HTTP-reittiä. Puuttuva sidonta ja kiintiö-/RPC-virhe estävät operaation 503-vastauksella ilman paikallista raskasta varalaskentaa. D1-istunnot, lukitukset, Turnstile ja käyttöoikeudet säilyvät. Ensimmäiset RPC- ja workerd-kirjautumisregressiot: 35/35 PASS. Uuden toteutuksen preview-CPU, koko testisarja ja E2E ovat vielä kesken.

Next 16.4.1:n CI läpäisi 348 testiä, mutta readiness paljasti vanhan OpenNext 1.20.8:n SSR-yhteensopivuusongelman. Kehityshaaran OpenNext 1.20.13 -päivitys ja glob-tietoturvakorjaus odottavat koko build-/regressiohyväksyntää. Tuotantojulkaisun valmius pysyy **EI VALMIS**; tuotantoa, DNS:ää tai laskutusta ei muuteta. Aiemmat tilannekuvat alla ovat historiallisia.

## Uusin todennus 23.10.2026

Kehitysversion `9565c6b` CI ja koko readiness-ajo ovat PASS: 347 yksikkö-/integraatiotestiä, 220 julkista selainkoetta, 19 ajanvarauskoetta ja 26 admin-koetta. Tyypitys, lint, riippuvuuksien tietoturvaportti, migraatio-/kilpailutilanteet ja Lighthouse-budjetit (20 mobiili- ja 20 työpöytäajoa) läpäistiin. Testimatriisin olemassa olevat laitekohtaiset ohitukset olivat 1/15/13; niitä ei lisätty virheiden peittämiseksi. Kolme aiempaa selainregressiota eivät toistu Linux-ajossa.

Aidossa Pages Free RC -projektissa automaattinen julkaisu on nyt todistettu: kaksi CMS-muutosta tallentui erillisiksi D1-revisioiksi, vanhempi yhdistettiin uudempaan ja vain uusin käynnisti buildin. Worker tarkisti valmistuneen deploymentin ja aktivoi sen. Kaikki 11 julkista sivua, asiakasnavigointi, yhteydenoton aiheen esivalinta ja ajanvarauksen ajantasaiset API-haut läpäisivät etäselaintarkistuksen.

Seuraava Pages-build epäonnistui tarkoituksellisesti RC:n testilipulla. Admin näytti `build_failed` ja automaattisen uusintayrityksen ajan; vanha julkaisu säilyi aktiivisena. Testilipun poistamisen jälkeen sama työ julkaistiin automaattisesti toisella yrityksellä. Vanhan version auki pitänyt selain navigoi uuteen versioon ilman sivun uudelleenlatausta tai JavaScript-/asset-virheitä. CMS-julkaisujen välillä Worker-versio `eeeaf7a6-fda0-4079-839f-e5d6fef0152d` pysyi samana. GitHub Actionsia ei käytetty CMS-julkaisuihin.

Build-aikakatkaisun valvonta todettiin 23 minuuttia vanhaksi asetetulla eristetyllä jonotyöllä (`build_timeout`). Oman kuukausibudjetin täyttymisfixture esti uuden buildin (`monthly_budget`), säilytti revision ja ajoitti uuden yrityksen seuraavaan kuukauteen. Budjettifixture palautettiin oikeaan käytettyyn määrään ja alkuperäisen RC-sisällön palautusjulkaisu jatkui automaattisesti. Näissä testeissä ei odotettu oikeaa kuukausivaihtoa eikä kulutettu providerin 500 buildin kiintiötä loppuun. Virheen aikana vanhan HTML:n SHA-256 pysyi samana.

Todellisessa Worker-runtimessa havaittu `redirect:'error'`-yhteensopivuusvirhe korjattiin käyttämään `manual`-tilaa ja hylkäämään uudelleenohjaukset. Rajattu operatiivinen diagnostiikka tallentaa vain virheluokan/HTTP-tilan/numeeriset virhekoodit, ei hook-osoitetta tai salaisuutta.

Adminin julkista identiteetitöntä käyttöliittymärunkoa tarjoillaan staattisena vasta live-D1-istuntotarkistuksen jälkeen. Perutut istunnot ja pakollinen salasananvaihto estetään ennen HTML/RSC-vastausta; kaikki yksityinen data ja muutokset käyttävät edelleen suojattuja, välimuistittomia API-kutsuja. Admin-HTML:n CPU laski 30–699 millisekunnista 1–5 millisekuntiin.

CPU-hyväksyntä on edelleen kesken. Julkisten sivujen kuormituskokeessa 60/60 HTTP-vastausta oli odotettu, Error 1102 -virheitä ei havaittu ja 59 vastaanotettua CPU-näytettä alitti 10 ms. Yksi puuttuva näyte estää PASS-tuloksen. CMS-sisällön kylmä haku (53 ms) ja 28 päivän saatavuushaku (8–21 ms) edellyttävät lisäoptimointia. Uusi muutos valmistaa muuttumattomat CMS-validaattorit ja julkiset oletussisällöt käynnistysvaiheessa sekä vähentää puhdasta kalenterilaskentaa; validointi/sanitointi ja jokaisen pyynnön ajantasainen D1-luku säilyvät. Kohdennetut 34 regressiotestiä ovat PASS, mutta tämän uudemman diffiin koko CI-, E2E- ja etä-CPU-hyväksyntä on vielä ajettava.

RC:n ajastus on testejä varten tilapäisesti minuutin välein; se palautetaan alkuperäiseen viiden minuutin väliin kokeiden päättyessä. Tuotantoa, DNS-asetuksia tai laskutusta ei ole muutettu. Tuotantojulkaisun valmius: **EI VALMIS**. Alla olevat vanhemmat välitilat ovat historiallisia.

Salasanakomponentin etämittaus (oman tilapäisen RC-testitilin nykyinen suojattu tili-API, ei tilimuutosta) vahvisti lisärajoitteen: yksi nykyinen 100 000 kierroksen PBKDF2-tarkistus käytti 35–37 ms CPU:ta, kaksi 69–107 ms. Kaikki kuusi näytettä saatiin. Testi ei ohita Turnstilea eikä todista onnistunutta kirjautumista; se mittaa kirjautumisenkin käyttämää salasanakomponenttia. Nykyistä hajautusta ei heikennetä. Omistajalta on pyydetty erillinen arkkitehtuurivalinta vain salasanan laskennan siirtämisestä sisäiseen SQLite Durable Objects Free -kutsuun; muutosta ei tehdä ennen vastausta. Cloudflare dokumentoi DO Free -tuelle 30 sekunnin CPU-rajan, 100 000 kutsua/päivä ja 13 000 GB-s/päivä. Free-kiintiön loppuminen estää operaation eikä ota maksullista tilausta käyttöön. [Rajat](https://developers.cloudflare.com/durable-objects/platform/limits/), [hinnoittelu ja ilmaisen tason rajoitukset](https://developers.cloudflare.com/durable-objects/platform/pricing/).

Uusin riippuvuuksien tietoturvaportti havaitsi 22.10. julkaistut Next.js-advisoryt. Next.js ja sen ESLint-konfiguraatio päivitetään versioon 16.4.1, ja koko regressioajo uusitaan. Tuotantoriippuvuuksille ei lisätä poikkeusta tietoturvaporttiin.

## Rajaus

Kehityshaara: `optimize/workers-free`. Tuotantoa, DNS:ää tai laskutusta ei muuteta. Workers Free ja Pages Free ovat pysyviä vaatimuksia. CMS-julkaisut eivät käytä GitHub Actionsia. Omistaja poisti 21.10.2026 aiemman viiden minuutin valmistumisvaatimuksen; automaattinen julkaisu ja näkyvä virhe-/retry-tila ovat edelleen vaatimuksia.

## Toteutettu kehityshaaraan

- Migraatio `0007_content_publications.sql`: muuttumattomat julkiset sisältösnapshotit, pysyvä julkaisutyö, aktiivisen version osoitin ja kuukausittainen build-budjetti. CMS-sisältö, sisältörevision historia ja julkaisutyö tallentuvat samassa D1-transaktiossa. Optimistinen versioristiriita ei luo työtä.
- Julkaisujonon käsittelijä yhdistää peräkkäisiä muutoksia 60 sekunnin ikkunassa. D1:n ehdollinen päivitys estää kilpailevia käsittelijöitä käynnistämästä samaa työtä kahdesti. Oletusbudjetti on 450 käynnistysyritystä kuukaudessa; asetusta ei hyväksytä yli 500:n. Tämä on oman julkaisijan budjetti, ei väite koko tilin käytettävissä olevasta kiintiöstä.
- Pagesin deploy hook käynnistetään Cron-käsittelijästä. Julkaisija varaa työn salaisuudella suojatusta rajapinnasta, tarkistaa koodin SHA:n ja käyttää vain snapshotin julkaistua sisältöä sekä kuvien/videoiden julkista metadataa. Varaus-, yhteydenotto- tai istuntodataa ei rakenneta sivuihin.
- Pagesin Node-ympäristö rakentaa julkisen HTML:n ja RSC-aineiston. Nextin assetPrefix sitoo myös myöhemmin ladattavat JS/CSS-chunkit sisältöversioon. Pagesin HTML-uudelleenohjaukset vältetään aineiston `.bin`-nimillä; julkinen Worker asettaa oikean Content-Typen.
- Julkaisija ilmoittaa valmistelun päättymisestä. Worker tarkistaa erillisestä muuttumattomasta Pages-deploymentista revision, SHA:n, reittiluettelon sekä HTML/RSC-aineiston saatavuuden. Vasta tämän jälkeen aktiivinen osoitin vaihtuu transaktiossa. Worker ei tarvitse tähän tilin API-tunnusta.
- Epäonnistuminen säilyttää vanhan aktiivisen julkaisun. Kasvava automaattinen retry-viive on rajattu vuorokauteen. Oman kuukausibudjetin tai providerin kiintiöeston jälkeen työ odottaa seuraavaa kuukautta. Keskeneräisen buildin valvonta käyttää 20 minuutin rakennusrajaa ja kahden minuutin valmistumismarginaalia.
- Adminin välimuistiton tilanäkymä näyttää jonon tilan, virheen, yritysmäärän, kuukauden budjetin ja viimeisen onnistumisen. Tallennusilmoitus erottaa tallennuksen julkaisemisesta.
- Staattinen ajanvarauksen runko hakee toimintavalmiuden ja palvelut API:sta. Ajat, varausten tarkistukset, vahvistukset ja kaikki yksityiset admin-rajapinnat pysyvät nykyisessä ajantasaisessa API-polussa. Palvelusivun varauslinkki tarkistaa ajantasaisen palvelulistan. Yhteydenoton aiheen URL-esivalinta säilyy asiakaskomponentissa.

## Eristetyn Cloudflaren tila

Erillinen Pages-projekti `uradynamo-content-rc` luotiin 21.10.2026 onnistuneesti: GitHub-lähde on `arcticpearl-tech/Uradynamo-webpages`, haara `optimize/workers-free`. Automaattiset tuotanto- ja preview-Git-push-julkaisut poistettiin projektin luontiasetuksissa käytöstä. Projekti ei ole nykyinen tuotanto-Worker eikä muuta sen Git-integraatiota.

Projektin CMS-hook ja satunnainen rakennussalaisuus on määritetty. API:n uusintatarkistus vahvisti `production_deployments_enabled=false` ja `preview_deployment_setting=none`. Salaisuudet ovat vain Pagesin salaisuusasetuksessa ja paikallisessa Gitin ohittamassa `.wrangler`-hakemistossa; niitä ei ole tulostettu lokiin tai tallennettu committiin.

Projektin ja hookin luonti ei todista CMS-julkaisun toimivuutta. Preview-Workerin migraation ja koodin, onnistuneen buildin, epäonnistumisen/retryn ja aktiivisen version säilymisen etätodennus on vielä tekemättä. Näitä ei saa merkitä PASS-tuloksiksi projektin olemassaolon perusteella.

## Todennuksen välitila

- Ensimmäiset seitsemän julkaisujonon Miniflare/D1-integraatiotestiä: PASS. Manifestin virhetilan ja provider-kiintiön testit lisättiin tämän jälkeen; nykyisen yhdeksän testin kokonaisuuden uusinta on vielä tekemättä.
- Tyypitys ja lint läpäisivät ensimmäisen toteutusvaiheen. Myöhemmät muutokset on tarkistettava uudelleen.
- Koko ensimmäinen Windows-yksikköajo: 335 PASS / 4 FAIL. Kaksi D1-testialustusta ylitti 10 sekunnin rajan; yksi seuraava alustus törmäsi jäljelle jääneeseen testidataan. Yksi kilpailutilannetesti ylitti 30 sekunnin rajan. Näitä ei ole kuitattu hyväksytyiksi.
- Sarjallinen uusinta ja Linux-ajo eivät ole tuottaneet koko sarjan hyväksyttyä lopputulosta. Paikallisessa koneessa havaittiin vain noin 21 MB vapaata muistia 15,6 GB:sta sekä prosessin käynnistysvirhe. Muiden sovelluksia ei suljeta automaattisesti.
- Kolmen aiemman selainregression uusinta, koko E2E-sarja, uusi Cloudflare-build ja reittikohtaiset muutosten jälkeiset CPU-mittaukset ovat kesken.

## Käyttöönoton ehdot

1. Suorita kaikki paikalliset regressiot ja rakennukset. Älä rinnasta vanhan version testejä nykyiseen diffiin.
2. Vie kehityshaara GitHubiin; älä työnnä tuotannon main-haaraa. Pagesin julkaisijan checkout-SHA:n on vastattava preview-Workerin `PUBLICATION_CODE_SHA`-asetusta. SHA-ristiriita estää julkaisun.
3. Luo vain RC-projektin deploy hook ja satunnainen rakennussalaisuus. Tallenna salaisuudet Pagesin/preview-Workerin salaisuusasetuksiin, älä Git-historiaan tai lokiin.
4. Varmista preview-D1:n tunniste ja sovella vain sinne migraatio 0007 ennen uuden preview-Workerin käyttöönottoa. Tuotantoon ei sovelleta migraatioita tässä työssä.
5. Pidä staattinen tarjoilu aluksi pois (`PUBLICATION_ENABLED` puuttuu/0), kunnes ensimmäinen tarkistettu snapshot on aktiivinen. Aseta vasta sitten RC:ssä arvoksi 1. Julkaisun puuttuminen ei saa käynnistää SSR-fallbackia staattisessa tarjoilussa.
6. Todista onnistunut automaattinen julkaisu sekä tarkoituksellinen epäonnistunut build ja sen automaattinen retry. Tarkista aktiivinen revision tunniste ja sisältö ennen virhettä, virheen aikana ja onnistumisen jälkeen. Varmenna kiintiö- ja timeout-polut eristetyillä testitiloilla kuluttamatta 500 buildia tai muuttamatta laskutusta.
7. Mittaa kylmät ja lämpimät Worker CPU -ajat sekä HTTP/invocation-outcome kaikilta sovituilta reiteiltä. Staattisten sivujen hyvä tulos ei yksin hyväksy varaus-, kirjautumis- tai admin-reittejä.

Tuotantojulkaisun valmius: **EI VALMIS**. Ei mergeä tai tuotantodeployta. Tuotannon koodijulkaisu edellyttää edelleen omistajan erillistä täsmällisen SHA:n hyväksyntää ja sitä vastaavien migraatioiden hallittua soveltamista.

## Kehitysversion etätodennus

Omistaja hyväksyi nimetyn yksityisen repositorion kehityshaaran pushin. Commit `60367203d9aa71c6d8f3f16040a9358d3377eba6` on lähetetty vain haaraan `optimize/workers-free`; aiempaa automaattisen tarkistuksen hylkäystä ei kierretty. Tämän commitin olemassa oleva CI on läpäissyt tyypityksen, lintin, yksikkö-/integraatiotestit ja paikalliset migraatiotarkistukset. Tarkka testimäärä ja buildin lopputulos kirjataan ajon valmistuttua.

Commitin 5d6eb05 CI läpäisi 341/341 testiä, tyypityksen, lintin, migraatiot ja Cloudflare-buildin. Lisätty yksityisen build-artefaktin tallennus epäonnistui GitHubin täyteen tallennuskiintiöön; tämä lisävaihe poistettiin. Laskutusta ei muuteta eikä muiden aiempia artefakteja poisteta. Nykyisen readiness-työn artefaktitallennus tehdään valinnaiseksi näkyvällä varoituksella; varsinaiset testi-, tietoturva- ja build-vaiheet pysyvät estävinä. CMS-muutos ei tee Git-pushia, käynnistä GitHub Actionsia tai tarvitse sen artefakteja.

Readiness-tietoturvaportti havaitsi uuden kehitystyökalun advisoryn GHSA-587h-7wmj-h5pm (Vite 8.3.2). Kehityshaaran lukitustiedosto päivitettiin korjattuun Vite 8.3.5 -patchiin ja sen vaatimiin patch-riippuvuuksiin. Portin uusintatulos ja lopullisen version regressiot kirjataan erikseen. Yhteistä Windows-node_modules-hakemistoa ei päivitetty, koska se on muiden työpuiden kanssa jaettu junction.

## Aiemmat jatkamisen esteet

Toteutuksen ensimmäinen paikallinen WIP-commit on `6036720`; sen jälkeen on tehty vielä pieniä admin-ilmoituksen ja testien kellon korjauksia. Automaattinen hyväksyntätarkistus hylkäsi pushin haaraan `optimize/workers-free`, koska se ei katsonut yksityisen organisaatiokoodin lähettämistä nimenomaiseen ulkoiseen GitHub-kohteeseen riittävästi hyväksytyksi. Omistajalta on pyydetty erillinen hyväksyntä repositoriolle `https://github.com/arcticpearl-tech/Uradynamo-webpages` ja tälle kehityshaaralle. Pushia ei tehty eikä hylkäystä kierretä toisella työkalulla.

Koko testiajon jatkaminen edellyttää toimivaa ajoympäristöä: koneen vapaa muisti oli viimeisessä tarkistuksessa noin 21 MB. Omistajalta on pyydetty muistin vapauttamista. Muiden sovelluksia tai testiprosesseja ei ole suljettu. Näiden esteiden aikana tehdyt kevyet kooditarkistukset eivät korvaa puuttuvaa build-, E2E- tai CPU-hyväksyntää.
