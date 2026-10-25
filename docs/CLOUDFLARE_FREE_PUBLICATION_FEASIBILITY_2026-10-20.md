# Cloudflare Free: CMS-julkaisun toteutuskelpoisuus, 20.10.2026

## Johtopäätös

Cloudflare Pages Free on teknisesti sopiva paikka julkisen CMS-sisällön esirenderöinnille. Rakentaminen tapahtuu Pagesin Node-ympäristössä, ei Workers Free -pyynnössä. CMS-julkaisu voi käynnistää tämän automaattisesti ilman GitHub Actionsia, Git-committia tai tuotanto-Workerin koodideployta.

Kaikkia vaatimuksia ei kuitenkaan voi luvata ehdottomina samanaikaisesti: rajaton määrä CMS-julkaisuja, aina enintään viiden minuutin viive ja aina nollakustannukset eivät seuraa Pages Free -palvelun rajoista. Viisi minuuttia on toteutuksen tavoite normaalitilanteessa; jonotus, palveluhäiriöt, retryt ja kuukausikiintiön loppuminen voivat ylittää sen. Tässä selvityksessä ei ole muutettu arkkitehtuuria eikä tuotantoa.

## Vahvistetut palveluominaisuudet

- Pages Free: 500 buildia kuukaudessa, yksi samanaikainen build tilitasolla, buildin aikakatkaisu 20 minuutissa. Nämä eivät ole viiden minuutin valmistumislupaus. 500 buildia vastaa noin 16 buildia päivässä 30 päivän kuukaudessa; muut projektit ja uusintayritykset on huomioitava kapasiteettivarauksessa. [Pages limits](https://developers.cloudflare.com/pages/platform/limits/)
- Pagesin deploy hook käynnistää buildin HTTP POST -pyynnöllä ja on tarkoitettu myös CMS-julkaisuihin. Hook kohdistuu haaraan, ei automaattisesti hyväksyttyyn SHA:han; URL on säilytettävä salaisuutena. [Deploy hooks](https://developers.cloudflare.com/pages/configuration/deploy-hooks/)
- Pagesin build-ympäristössä voi käyttää Nodea, asettaa version ja ohittaa automaattisen riippuvuusasennuksen omalla rakennuspolulla. [Build image](https://developers.cloudflare.com/pages/configuration/build-image/)
- Pagesin build-välimuisti tukee Nextin `.next/cache`-hakemistoa ja riippuvuusvälimuisteja. Välimuistin olemassaoloa ei voi olettaa jokaisessa ajossa. [Build caching](https://developers.cloudflare.com/pages/configuration/build-caching/)
- Pages API näyttää buildin vaiheen ja tilan, ja tarjoaa retry-operaation. Sovelluksen on toteutettava pysyvä työjono, retry-politiikka ja adminin tilanäyttö itse. [Deployment status API](https://developers.cloudflare.com/api/resources/pages/subresources/projects/subresources/deployments/methods/list/), [Retry API](https://developers.cloudflare.com/api/resources/pages/subresources/projects/subresources/deployments/methods/retry/)
- Pagesin automaattiset Git-push-julkaisut voidaan poistaa käytöstä. CMS-hookin ja valitun branch-asetuksen yhteistoiminta on vielä todennettava eristetyssä kokeessa. [Git integration](https://developers.cloudflare.com/pages/configuration/git-integration/)
- Pages Functions ja Workflows Free eivät anna nykyiselle raskaalle Next-renderöinnille yleistä kiertotietä: Functions käyttää Workers-kiintiötä, ja Workflows Free -taulukossa CPU-raja on 10 ms. [Pages limits](https://developers.cloudflare.com/pages/platform/limits/), [Workflows limits](https://developers.cloudflare.com/workflows/reference/limits/)

## Tälle projektille ehdotettu toteutus

Tämä on toteutussuunnitelma, ei jo rakennettu tai mitattu julkaisuputki.

1. CMS:n julkaisutapahtuma tallentaa validoidun sisällön ja pysyvän julkaisutyön samaan D1-transaktioon. Työlle tallennetaan muuttumaton sisältörevision tunniste, hyväksytyn sovelluskoodin SHA, luontiaika ja tila. Luonnokset, asiakastiedot ja istunnot eivät kuulu julkaisuaineistoon.
2. Kevyt Worker käynnistää erillisen Pages-julkaisijaprojektin hookin. Lyhyt yhdistelyikkuna yhdistää peräkkäiset CMS-julkaisut; tallennettuja muutoksia ei pudoteta. Cron palauttaa myös työn, jonka ensimmäinen hook-pyyntö epäonnistui. Pelkkä `waitUntil` tai selaimen auki pysyminen ei ole toimitustakuu.
3. Pages käyttää hyväksyttyyn SHA:han lukittua julkaisijaa. Hookin haaran kärki ei saa määrätä tuotantokoodia: julkaisu tarkistaa työn odottaman SHA:n ja estää väärän version aktivoinnin. Tuotannon nykyinen Workers Builds -integraatio ja main-haara eivät ole tämän putken kohde.
4. Pages lukee vain työn muuttumattoman julkisen sisältörevision. Ensimmäisessä kokeessa renderöidään nykyiset Next-sivut Pagesin Node-ympäristössä. Nopeampi jatkopolku on käyttää koodireleasen yhteydessä valmistettua renderöintipakettia, jolloin CMS-julkaisu ei tee koko Next-buildia uudelleen. Jälkimmäisen yhteensopivuutta ei ole vielä osoitettu; sitä ei saa pitää valmiina ratkaisuna.
5. Tuloksena julkaistaan staattinen HTML, Nextin asiakasnavigoinnin RSC-aineisto ja niiden tarvitsemat muuttumattomat assetit. Pelkkä HTML:n tallennus ei riitä nykyiselle Next-sovellukselle. Aineistolle tehdään sisältö-, SEO-, CSP-, kuvan/videoiden ja navigoinnin tarkistukset ennen aktivointia.
6. Koko julkaisu saa oman muuttumattoman version. Vasta onnistuneen Pages-deploymentin ja tarkistusten jälkeen yksi D1:n aktiiviversio-osoitin vaihdetaan ehdollisesti uuteen. Vanhempi tai myöhässä valmistuva työ ei saa korvata uudempaa aktiivista versiota. Epäonnistuminen jättää vanhan version käyttöön.
7. Nykyinen Worker ohjaa vain julkisten sisältösivujen GET/HEAD-pyynnöt valmiiseen aineistoon. Ensisijainen kokeiltava tallennus on Pagesin staattinen deployment, jotta nykyiseen R2-mediaan ei lisätä tarpeettomia luku- ja kirjoitusoperaatioita. Vaihtoehtona on nykyinen R2, mutta sen käyttö ja kiintiöt on mitattava erikseen. Sama origin, turvaotsakkeet ja previewn noindex säilytetään.
8. Varausten vapaat ajat, esikatselut, vahvistukset, yhteydenoton lähetys, istunnot ja kaikki adminin yksityinen data ohittavat julkisen sisältövälimuistin. Staattinen ajanvaraussivun runko hakee palvelut, toimintavalmiuden ja ajat elävästä API:sta. URL:n palvelu-/aihe-esivalinnat säilyvät selaimessa. Adminin luonnosesikatselu käyttää edelleen suojattua tuoretta dataa.

Pagesin koko tuotantosivuston vaihtaminen tai nykyisen API:n siirtäminen Pages Functionsiin ei ole tämän ehdotuksen edellytys. Erillinen Pages-projekti julkaisee sisältöaineistoa; nykyinen varausjärjestelmä jää nykyiseen Workeriin ja D1:een.

## Retry, virheen näkyvyys ja eheys

- Tilat: tallennettu/odottaa, rakentuu, tarkistetaan, julkaistu, uusintayritys odottaa, epäonnistui tai kiintiö estää. Admin näyttää erikseen tallennetun revision ja julkisesti näkyvän revision sekä viimeisen onnistumisen ajan.
- Admin lukee tilan suojatusta, välimuistittomasta API:sta. Virheteksti ei sisällä hook-URL:ia, API-avaimia tai build-lokien salaisuuksia. Viiden minuutin tavoitteen ylitys näkyy viivästyneenä julkaisuna.
- Pysyvä työ, lease ja idempotenssi estävät kaksoiskäynnistykset ja mahdollistavat palautumisen Worker-/build-katkoksen jälkeen. Retry käyttää kasvavaa viivettä ja rajattua yritysmäärää; virhe ei katoa hiljaisesti. Kuukausibudjetti tarkistetaan ennen uutta yritystä.
- Julkaisijan tunnuksilla on vain tarvittava oikeus julkiseen sisältöaineistoon ja Pages-tilaan. Tuotannon varaus-, asiakas- tai sessiotauluja ei kopioida buildiin. Aktivointi edellyttää odotetun revision, SHA:n ja onnistuneen artifactin vastaavuutta.
- Aktiivisen version vaihto tapahtuu viimeisenä. Osittain ladattua aineistoa ei oteta käyttöön. Aiemman version HTML/RSC ja assetit säilytetään niin, etteivät avoimet selainvälilehdet rikkoudu.

## Rajoitteet ennen toteutuspäätöstä

**Viiden minuutin tavoite:** lähteissä ei ole Pages Free -buildille jonotus- ja valmistumisaikatakuuta. Build voi kestää 20 minuuttia ennen aikakatkaisua. Toteutus voi laukaista työn heti ja tavoitella alle viittä minuuttia, mutta häiriötilanteessa vanha sivusto ja näkyvä virhe ovat oikea toiminta. Retry ei voi samalla taata alkuperäisen viiden minuutin määräajan säilymistä.

**500 buildia/kk:** ei viiden minuutin ajastettua rebuildia; se tuottaisi 8 640 buildia 30 päivässä. Rakentaminen käynnistyy vain sisältömuutoksesta, muutokset yhdistellään ja uusintayrityksille varataan kiintiötä. Kiintiön loppuessa automaattinen myöhempi palautuminen on mahdollinen, mutta uusi sisältö ei enää täytä viiden minuutin tavoitetta. Tätä rajaa ei saa piilottaa adminilta tai ratkaista maksullisella tilauksella.

**Ilmaisuus:** Workersin, D1:n, Pagesin ja mahdollisen R2:n ilmaistasojen kapasiteetit on budjetoitava erikseen. R2 Standard sisältää 10 GB-kuukautta, miljoona Class A- ja 10 miljoonaa Class B -operaatiota kuukaudessa; sen ylittävä käyttö on maksullista. Tässä ei ole vahvistettu tilin kokonaiskäyttöä tai kustannuskattoa. Pages-painotteinen jakelu vähentää uutta R2-kuormaa. [R2 pricing](https://developers.cloudflare.com/r2/pricing/)

**Sovelluskoodin deploy:** CMS-julkaisu ei edellytä Worker-koodideployta valmiissa ratkaisussa. Ensimmäinen käyttöönotto edellyttää silti erikseen hyväksyttävää koodireleasea, julkaisutyön skeemaa ja Pages-projektin konfigurointia. Niitä ei ole tehty tässä selvityksessä.

**Todentaminen:** Pagesin rakennusaika, vanhan version säilyminen, hookin toimitus, retry, väärän SHA:n esto, samanaikaiset julkaisut, RSC-navigointi ja julkisen reitin kylmä/lämmin CPU on vielä testattava eristetyssä ympäristössä. Nykyiset paikalliset yksikkötestit eivät todista näitä.

## Vain luku -tilitarkistus

Cloudflare Pages -projektien listaus onnistui 20.10.2026 klo 13.42 UTC: HTTP 200, projektien lista tyhjä. Projektia, hookia, tunnuksia tai deploymentia ei luotu. Käytettävissä oleva tunnus mahdollisti listauksen; sen perusteella ei väitetä tarvittavien kirjoitusoikeuksien, Git-liitännän tai build-kiintiön käyttömäärän olevan varmennettuja. Rajattu todiste: `test-results/cpu/pages-readonly.json` eristetyssä optimointityöpuussa.

## Tämänhetkinen optimointien hyväksyntä

Vertailua edeltävä etämittaus tehtiin RC-previewn versiosta `cf254b06-b87c-4665-b276-a90d003bd916` (olemassa oleva fbacd472-performance-versio), ei tämän työpuun optimoidusta ehdokkaasta. `baseline-verified.json` sisältää 50/50 pyyntöä vastaavat tail-tapahtumat, viisi näytettä reittiä kohti. 18 pyyntöä päättyi `exceededCpu` / Error 1102 -virheeseen. Pieni otos ei ole p95/p99-kuormitusnäyttö.

- Etusivu: CPU-mediaani 149 ms, vaihteluväli 122–995 ms; HTTP 200 ei merkinnyt Free-rajan alittumista.
- Ura-palvelusivu: 89 ms, 10–118 ms; kaksi viidestä `exceededCpu` / HTTP 503.
- Fysioterapiasivu, ajanvarauksen sivu ja yhteystiedot: jokainen viidestä pyynnöstä katkesi CPU-rajaan / HTTP 503. Raportoitu 10 ms on keskeytyslukema, ei onnistuneen reitin CPU-aika.
- Admin-login: yksi CPU-keskeytys, neljä HTTP 500 -vastausta. Admin-kalenteri ilman istuntoa: viisi HTTP 500 -vastausta. Näiden matalia CPU-lukemia ei voi hyväksyä optimoinnin näytöksi. Autentikoituja admin-näkymiä ei ole etäprofiloitu.
- Config-API: 0–4 ms; palvelulista: 2–5 ms; kirjautumattoman session tarkistus: 0–1 ms, odotettu HTTP 401.
- Erillinen saatavuusajo, viisi näytettä per aikaväli: yksi päivä mediaani 8 ms, vaihteluväli 7–86 ms; 28 päivää mediaani 45 ms, vaihteluväli 26–53 ms. Molemmissa HTTP 200, mutta kaikki näytteet eivät alittaneet Free-rajaa.

Jälkeen-luvut puuttuvat kaikilta reiteiltä, koska ehdokasta ei ole deployattu. Kirjautumis-POSTin, onnistuneen yhteydenoton, varauksen vahvistuksen ja autentikoidun ylläpidon CPU-hyväksyntä puuttuu myös. Saatavuuslaskenta on optimoitu paikallisesti, mutta sitä ei saa korvata vanhentuneella saatavuusvälimuistilla.

Paikalliset nykyiset optimoinnit: 332/332 yksikkötestiä PASS, typecheck ja lint PASS, Cloudflare-build PASS. Viimeisin julkisten sivujen selainajo: 220 PASS, 0 FAIL, yksi tarkoituksellinen ohitus. Viimeisimmässä ajanvarausajossa 17 PASS ja kaksi FAIL; admin-ajossa 25 PASS ja yksi FAIL. Kesken jääneet API-vastaukset näkyivät testijäljissä; niiden syytä ei ole kuitattu ratkaistuksi. Paikallisen koneen vapaa muisti oli tarkistuksessa noin 766 MB / 15,6 GB, mikä on havaittu testiympäristön rajoite, ei peruste hyväksyä epäonnistuneita testejä.

Laajennettu paikallinen `rc-db-verify`-uusinta läpäisi tuoreen kannan, päivityksen ja migraatiovirheestä palautumisen vaiheet. Vaiheen 4 Worker ei avannut paikallista testiporttia 8811; oma testiprosessi suljettiin. Koko 109 tarkistuksen ajo jäi keskeneräiseksi, eikä sitä merkitä PASS-tulokseksi. Lokit: `test-results/cpu/rc-db-final.log`. Varausten kilpailutilanteiden uusintahyväksyntä puuttuu tästä ajosta.

Julkiset sisältösivut ovat nykyisessä ehdokkaassa edelleen dynaamisia. Staattinen CMS-julkaisuputki ei ole toteutettu, eikä optimointiehdokkaan jälkeisiä reittikohtaisia Cloudflare CPU -lukuja ole mitattu. Free-vaatimuksen lopullinen hyväksyntä on edelleen FAIL / työ kesken. Ei mergeä, pushia tai tuotantodeployta.
