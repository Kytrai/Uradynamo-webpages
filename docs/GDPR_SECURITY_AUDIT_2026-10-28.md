# UraDynamo: sisäinen tietosuoja- ja tietoturvakartoitus

Päivitetty 28.10.2026. **Sisäinen työasiakirja; ei julkaista sivustolla.**
Tämä on koodin, tuotannon read-only-tarkistusten ja julkisten viranomaisohjeiden perusteella laadittu kartoitus. Se ei ole hyväksytty käsittelytoimien seloste eikä vahvistus lainmukaisuudesta.

## Vastuut ja rajaus

- Rekisterinpitäjä: UraDynamo Oy. Rekisterinpitäjä päättää tarkoitukset, oikeusperusteet, säilytysajat, pyyntöjen ratkaisut, käsittelijöiden valinnan ja loukkausilmoitukset.
- Tekninen toteuttaja: Kytrai Oy. Sopimuksella on vahvistettava, toimiiko se käsittelijänä, sen ohjeet, käyttöoikeudet, alihankkijat, poistaminen ja loukkausilmoitusten viive. Sopimusta ei ole nähty.
- Tuotannon yhteysosoite: johanna.b.ojala@gmail.com (toimeksiannossa annettu; vahvistettava julkiseen selosteeseen).
- Kartoitus koskee verkkosivustoa. Mahdollinen fysioterapian potilasrekisteri vaatii oman käsittelykartoituksensa ja informointinsa.

## Käsittelytoimet ja todennettu tietosisältö

| Toimi | Todetut tiedot ja sijainti | Tarkoitus ja arvioitu oikeusperuste | Säilytys / puute |
| --- | --- | --- | --- |
| Ajanvaraus ja sarjat | D1:n `bookings`-taulu: nimi, sähköposti, valinnainen puhelin, palvelu, ajankohta, vapaa lisätieto, tila, tunnisteet ja aikaleimat. Sarjoille on omat taulunsa. | Varauksen toteutus; GDPR 6(1)(b). Mahdolliset erilliset kirjanpitovelvoitteet arvioidaan 6(1)(c):n mukaan. | Peruutus muuttaa tilan ja vapauttaa ajan, mutta henkilötiedot jäävät. 24 kuukauden julkista väitettä ei toteuta poistotyö. |
| Yhteydenotto | D1:n `contact_requests`: nimi, sähköposti, valinnainen puhelin, viesti, tunnisteet ja aika. | Pyydettyyn yhteydenottoon vastaaminen; sopimusta edeltävät toimet 6(1)(b), muu asiointi erikseen arvioitava oikeutettu etu 6(1)(f). | Käsiteltyä pyyntöä ei merkitä eikä poisteta automaattisesti. |
| Asiakasviestit | D1:n `email_outbox`: vastaanottaja, viestin koko teksti/HTML ja mahdollinen kalenteriliite, toimitustila ja palveluntarjoajan viestitunnus. Cloudflare Queue kuljettaa outbox-tunnisteen; Resend saa toimitettavan viestin. | Varaus- ja vastausviestien lähetys, samat oikeusperusteet kuin alkuperäisellä asioinnilla. | Lähetettyjen asiakasviestien payload säilyy D1:ssä; vain admin-kirjautumisviestin payload tyhjennetään. Resendin omaa säilytystä ei ole vahvistettu. |
| Ylläpito | D1:n `admin_users`, `admin_magic_links`, `admin_sessions`, `audit_log`: käyttäjätunnus, salasanatiiviste, kirjautumisen ja istunnon tunnisteiden tiivisteet, CSRF-arvo, tapahtumat. | Käyttöoikeuksien hallinta ja tietoturva; arvioitu 6(1)(f). | Istunto 8 h, vanhentuneet istunnot poistetaan cronissa vuorokauden viiveellä. Audit-riveille ei ole poistotyötä. |
| Väärinkäytösten torjunta | D1:n `rate_limits`: IP:stä ja salaisesta avaimesta muodostettu pseudonyymi tiiviste, laskuri ja aikaikkuna. Turnstilelle annetaan IP Siteverify-pyynnössä. | Palvelun suojaus; arvioitu 6(1)(f). | Vanhentuneet aikaikkunat siivotaan vuorokauden viiveellä. Tiiviste ei ole anonyymi tieto. |
| Sisältö ja media | D1:n CMS-sisältö ja versiohistoria sekä R2-kuvat/videot; myös henkilön kuva voi olla henkilötieto. | Sivuston julkaisu; kuvan oikeudet ja tarvittava oikeusperuste vahvistettava sisällöittäin. | Julkaistujen ja aiempien R2-versioiden poistotyö ei ole kattava; varmuuskopioiden elinkaarta ei ole vahvistettu. |

Tuotannon read-only D1-lukumäärät 28.10.2026: `bookings=0`, `contact_requests=0`, `email_outbox=5`, `admin_users=1`, `audit_log=23`. Nämä eivät osoita aiempien tai tulevien tietojen puuttumista. Asiakasrivejä ei luettu. D1-info vahvisti tietokannan `jurisdiction=eu`, alue `EEUR`; tuotannon R2-binding on määritetty `jurisdiction=eu`. Sähköpostijonon ja lähetyspalvelun alueita ei ole vahvistettu.

## Evästeet ja päätelaitetekniikat

Playwrightin puhtaissa selainkonteksteissa etusivu, ajanvaraus, yhteystiedot ja admin-kirjautuminen eivät asettaneet evästettä tai localStorage-avainta ennen kirjautumista / lomakkeen käyttöä. Ajanvarauksen keskeneräiset valinnat käyttävät `sessionStorage`-muistia vasta toiminnon aikana. Kirjautunut admin saa välttämättömän `__Host-uradynamo_session`-evästeen (`Secure; HttpOnly; SameSite=Strict`, 8 h); kirjautumistilannetta ei testattu tuotannossa. Turnstile latautuu lomake- ja kirjautumissivulla; mahdollisia haasteen aikaisia tunnisteita ei pystytty kattavasti mittaamaan.

Cloudflare lisää `static.cloudflareinsights.com`-Web Analytics -skriptin HTML:ään. Tuotannon CSP esti sen latauksen Playwright-havainnossa eikä beaconia lähtenyt. Cloudflaren [ohjeen](https://developers.cloudflare.com/web-analytics/get-started/) mukaan automaattisen lisäyksen voi poistaa Web Analyticsin **Manage site → Disable** -asetuksella. Tuo asetus on tarkistettava ja poistettava ennen väitettä, ettei mittausta ole. CSP:n nykyiseen estoon ei pidä nojata pysyvänä hallintana. Evästebanneria ei lisätä ennen kuin toimiva ei-välttämätön päätelaitetallennus tai -käyttö on todettu; jos mittaus sallitaan, arvioidaan Traficomin ohjeen mukainen ennakkosuostumus ja dokumentointi.

## Vastaanottajat ja kansainväliset siirrot

| Taho | Koodista todettu rooli | Vahvistamatta |
| --- | --- | --- |
| Cloudflare | Worker, D1, R2, Queue, Turnstile, tekniset lokit. Todennäköinen käsittelijä verkkopalvelun ja tietovarantojen osalta. | Asiakastilin DPA:n soveltuminen, alihankkijalista, tukikäyttö, lokien ja jonojen sijainti/säilytys, siirtomekanismi. |
| Resend / Plus Five Five, Inc. | Sähköpostien lähetys API:n kautta; saa viestien vastaanottajat ja sisällöt. Todennäköinen käsittelijä toimituksessa. | Asiakastilin DPA:n tila, alihankkijat, viestien sijainti/säilytys ja EU/ETA:n ulkopuolisten siirtojen suojatoimet. |
| Kytrai Oy | Tekninen toteuttaja, mahdollinen ylläpitopääsy. | Kirjallinen käsittelysopimus, tehtävät ja pääsyrajat. |
| YouTube / Vimeo | Soitin latautuu vasta käyttäjän painettua toistoa; tällöin teknisiä tietoja välittyy palveluun. | Käytössä olevat videot, tarjoajan rooli ja mahdolliset päätelaitetunnisteet toistossa. |

EU-jurisdiktio D1/R2:ssa ei yksin todista, että kaikki käsittely tai tuki pysyy EU/ETA:ssa. [EDPB:n siirto-ohjeen](https://www.edpb.europa.eu/system/files/2023-02/edpb_guidelines_05-2021_interplay_between_the_application_of_art3-chapter_v_of_the_gdpr_v2_en_0.pdf) mukaan EU-rekisterinpitäjän oman työntekijän etäkäyttö kolmannesta maasta ei yleensä ole V luvun siirto toiselle taholle, mutta erillisen kolmannen maan käsittelijän tai alihankkijan pääsy voi olla. Molemmat tilanteet vaativat tietoturva-arvion. Julkiset [Cloudflaren DPA](https://www.cloudflare.com/cloudflare-customer-dpa/) ja [Resendin DPA](https://resend.com/legal/dpa) ovat olemassa; asiakastilin sopimusten voimassaoloa ei ole nähty.

## Turvallisuushavainnot

- Tuotannon read-only-smoke läpäisi 9 tarkistusta. Julkinen admin-API kieltäytyi anonyymiltä. HTTPS, HSTS, CSP, `nosniff`, referrer-käytäntö ja `X-Frame-Options` havaittiin selaimessa.
- Adminin palvelinpuolinen istunto- ja CSRF-tarkistus, Turnstilen Siteverify, IP-rajoitus, salasanan lukitus ja parametrisoidut D1-kyselyt ovat koodissa. Näiden koko tuotantopolun läpäisyä ei ole tässä todistettu kirjautumalla tuotantoon.
- CSP sallii `unsafe-inline` skripteille. Sen tiukentaminen vaatii Next/OpenNext-yhteensopivuuden ja regressiotestit; välitöntä XSS-haavoittuvuutta ei tästä yksin todettu.
- `npm audit --omit=dev`: 0 löydöstä. Koko riippuvuuspuussa 2 kohtalaista ilmoitusta `@lhci/cli → uuid`-kehitysketjussa; ei automaattista `--force`-päivitystä ilman yhteensopivuustestausta.
- D1 Time Travel on dokumentoitu palautuskeinona, mutta palautusharjoitusta, palautustavoitteita ja varmuuskopioiden poistumista ei ole todennettu.
- Tuotannon Worker-versio `0392d3c6-4e5d-4622-982d-6310b8993993` on 100 % liikenteestä ja sen julkaisuviesti nimeää SHA:n `ca172e3b0787cf7a470f7f6620ae61996f2df233`, joka vastaa `Kytrai/Uradynamo-webpages`-repon tarkistettua `main`-haaraa. Cloudflare Builds -triggerin lähderepoa ei voitu tarkistaa: nykyinen OAuth saa Builds API:sta 403:n ja erillinen token puuttuu. Älä mergeä tai julkaise, kunnes lähde on vahvistettu.

## Poistaminen ja rekisteröidyn pyynnöt

Varauksen tai sarjan peruutus jättää henkilötiedot D1:een; sarjan peruutus luo myös sähköpostiviestin. Käsitelty yhteydenotto jää D1:een. Toteutuksessa ei ole asiakastietojen automaattista poistotyötä, hakua kaikkien tietoluokkien yli eikä valmista tarkastus-/poistopyyntötyökalua. Manuaalinen pyyntö on teknisesti toteutettavissa yksilöimällä tiedot D1:stä ja huomioimalla outbox, audit-rivit, Resend, varmuuskopiot ja mahdolliset potilastiedot. Tuotannon tietoja ei saa poistaa testiksi.

Pyyntöprosessi hyväksyttäväksi: kirjaa saapumispäivä, varmista henkilöllisyys suhteellisesti, tunnista kaikki järjestelmät, arvioi artiklojen 15–22 oikeus ja poikkeukset, vastaa pääsääntöisesti kuukaudessa, toteuta oikaisu/poisto myös käsittelijöiden ohjeistuksena, dokumentoi päätös ilman tarpeetonta kopiotietoa. Henkilötietoja ei lähetetä suojaamattomaan testiaineistoon.

## Tietoturvaloukkaus

Rajaa ja kirjaa tapahtuma heti, suojaa todisteet, määritä tiedot/henkilöt, todennäköinen riski ja korjaus. Rekisterinpitäjä arvioi GDPR 33 artiklan mukaisen ilmoituksen valvontaviranomaiselle mahdollisuuksien mukaan 72 tunnissa tiedoksisaannista, ellei riski oikeuksille ja vapauksille ole epätodennäköinen. Suuren riskin tapauksessa arvioi myös 34 artiklan mukainen ilmoitus rekisteröidyille. Kaikki loukkaukset ja perustelut dokumentoidaan; Kytrain ja palveluntarjoajien ilmoituskanavat/viiveet sovitaan.

## Asiakkaan hyväksyntälista ennen julkaisua

1. Vahvista rekisterinpitäjän julkaistava yhteysosoite, y-tunnus ja osoite sekä se, että Kytrai toimii käsittelijänä; hyväksy käsittelysopimus ja dokumentoidut ohjeet.
2. Vahvista käsittelytarkoitukset ja oikeusperusteet, erityisesti vapaaehtoisten yhteydenottojen oikeutettu etu ja mahdolliset terveystiedot/potilasrekisteri.
3. Päätä ja toteuta säilytysajat. **Ehdotus, ei nykyinen käytäntö:** tavallinen yhteydenotto 12 kk viimeisestä asioinnista; varaus 24 kk varatusta ajasta, jos reklamaatio-/velvoitearvio tukee sitä; lähetetyn outbox-payloadin poisto 30 päivässä toimituksesta; audit-tiedot 12 kk; poikkeukset dokumentoitava. Arvioi kirjanpito- ja potilasasiakirjavelvoitteet erikseen.
4. Hyväksy poistotyön tekninen toteutus sekä varmuuskopioiden, Resendin ja R2:n poistoketju. Testaa palautus ja poistopyyntö vain eristetyllä datalla.
5. Tarkista Cloudflare-, Resend- ja Kytrai-sopimukset, alihankkijat, sijainnit, EU/ETA:n ulkopuoliset siirrot ja artiklojen 28/44–49 suojatoimet. Älä väitä DPF:n tai SCC:n soveltuvan tähän asiakkuuteen ilman dokumenttia.
6. Poista Cloudflaren Web Analyticsin automaattinen lisäys tai päätä mittauksen käyttöönotosta suostumushallinnan kanssa. Varmista Turnstilen ja videoiden päätelaitetekniikat vielä manuaalisesti.
7. Vahvista Cloudflare Workers Builds -triggerin lähteeksi **Kytrai/Uradynamo-webpages**, haara `main` ja runbookin build/deploy-komennot ennen yhtään mergeä.

Lähteet: [GDPR](https://eur-lex.europa.eu/eli/reg/2016/679/oj), [tietosuojalaki](https://data.finlex.fi/fi/lainsaadanto/2018/1050), [SVPL 205 §](https://www.finlex.fi/fi/lainsaadanto/2014/917), [Traficomin evästeohje](https://www.traficom.fi/files/media/regulation/Ev%C3%A4steohjeistus_palveluntarjoajille.pdf), [EDPB:n päätelaitetekniikkaohje](https://www.edpb.europa.eu/system/files/2024-10/edpb_guidelines_202302_technical_scope_art_53_eprivacydirective_v2_en_0.pdf).
