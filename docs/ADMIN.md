# UraDynamo ylläpito – käyttöohje

Ylläpito löytyy osoitteesta **/admin** (esim. https://uradynamo.fi/admin).

## Kirjautuminen

- Kirjaudu **sähköpostilla ja salasanalla**. Kirjautuminen toimii, vaikka sähköpostipalvelua
  (Resend) ei olisi vielä otettu käyttöön. Julkista rekisteröitymistä ei ole.
- **Oletustunnukset** (ensimmäinen kirjautuminen): sähköposti `admin@uradynamo.fi` ja salasana, joka on
  annettu sivuston omistajalle erikseen. Salasanaa ei ole tallennettu koodiin, vaan tietokannassa on vain
  sen tiiviste. Ensimmäisellä kirjautumisella ylläpito avaa **Oma tili** -sivun ja **pyytää vaihtamaan
  salasanan**. Muu ylläpito avautuu vasta, kun oma salasana on asetettu. Samalla kannattaa vaihtaa
  kirjautumissähköpostiksi oma osoite.
- **Oma tili** (valikon alaosassa, *Oma tili (sähköposti ja salasana)*): vaihda kirjautumissähköposti ja/tai
  salasana. **Sähköpostiosoitteen vaihto onnistuu ilman salasanan vaihtoa** – Tallenna-painike aktivoituu jo
  osoitteen muuttamisesta, mutta tallennus pyytää vahvistamaan sen erillisessä kentässä **nykyisellä
  salasanalla** (estää istunnon varastamalla tapahtuvan osoitteen vaihdon). Salasana itse ei muutu eikä
  nollaudu. **Salasanan vaihto** puolestaan vaatii aina nykyisen salasanan.
  Salasanassa on oltava vähintään 12 merkkiä; useamman sanan lause on helppo muistaa. Tallennus kirjaa ulos
  kaikki muut laitteet, ja uusi osoite näkyy sivulla heti sekä uudelleenlatauksen jälkeen.
- **Unohtunut salasana**: kirjautumissivulla *Unohditko salasanan?* → saat kertakäyttöisen
  kirjautumislinkin (voimassa 15 minuuttia) ja voit asettaa uuden salasanan ilman vanhaa. Tämä edellyttää,
  että sähköpostipalvelu on käytössä; sitä ennen salasanan nollaa tekninen ylläpitäjä (docs/DEPLOYMENT.md).
- Viiden väärän salasanan jälkeen tili lukittuu 15 minuutiksi. Lisäksi samasta osoitteesta voi yrittää
  kirjautua enintään 10 kertaa vartissa, ja jokaisessa kirjautumisessa on automaattinen ihmistarkistus.
- Istunto päättyy 8 tunnin kuluttua. Muista **Kirjaudu ulos**, kun käytät yhteistä laitetta.

## Sisällön muokkaus

Valikosta **Sisältö** → valitse sivu (Etusivu, palvelusivut, Kaikki palvelut, Hinnasto, Ajanvaraus, UraDynamo, Yhteystiedot).

- Muokkaa tekstejä kentissä. Muotoilupalkissa: Teksti, Otsikko, Väliotsikko, lihavointi (B),
  kursiivi (K), Linkki, luettelot, Lainaus ja Erotin.
- Muutokset **tallentuvat luonnokseksi automaattisesti** muutaman sekunnin välein. Yläreunassa näkyy
  tila: *Tallentamattomia muutoksia* / *Tallennettu* / *Julkaistu*.
- **Tallenna** tallentaa luonnoksen ja lisää sen versiohistoriaan.
- **Esikatsele** avaa sivun uuteen välilehteen sellaisena kuin se näyttäisi julkaistuna.
- **Julkaise** vie muutokset sivustolle. Ne näkyvät heti, ilman erillistä päivitystä.
- **Versiohistoria** (oikealla tai alhaalla): *Palauta tämä versio* tuo vanhan version luonnokseksi.
  Tarkista ja julkaise sen jälkeen.
- **Hakukoneasetukset** (sivun lopussa, suljettuna): otsikko ja kuvaus hakutuloksiin sekä jakokuva.
- Pienet toistuvat tekstit löytyvät sivuilta, joilla ne näkyvät: etusivun palveluosion yläotsikko ja
  linkit (Etusivu), *Etkö ole varma…* -laatikko sekä palvelusivujen *Varaa aika* -linkki ja *Muut palvelut*
  -otsikko (Kaikki palvelut), palvelusivujen hintaosion otsikot (Hinnasto). Tyhjä linkkiteksti piilottaa linkin.

## Hinnasto

**Sisältö → Hinnasto** muokkaa sivua /hinnasto ja palvelusivujen hintaosioita.

- **Hinnaston osiot**: jokaisella osiolla on otsikko, alaotsikko, esittelyteksti, hintarivit
  (palvelu tai kesto + hinta), lisätiedot, palvelulistat, huomautukset, korostettu merkintä
  (esim. *Tulossa kesällä 2027* tai *Hinta sopimuksen mukaan*) ja linkki (esim. *Pyydä tarjous*
  → /yhteystiedot). Tyhjäksi jätetty kenttä ei näy sivulla.
- Osioita ja rivejä lisätään **+ Lisää**-painikkeella, poistetaan **Poista**-painikkeella ja
  järjestetään nuolilla **↑ ↓**.
- **Näytä myös palvelusivulla**: osio näkyy hinnaston lisäksi valitun palvelualueen sivulla.
- Vihreä **Maksuton tutustumiskeskustelu** -kortti, **Ajanvaraus ja yhteydenotto** -kortti ja
  hinnaston lopun **huomautus** muokataan omista ryhmistään.
- Tarkista **Esikatsele**-painikkeella ja julkaise **Julkaise**-painikkeella. Hinnat eivät vaikuta
  ajanvaraukseen: varattavien palveluiden kestot muokataan kohdassa Ajanvaraus → Palvelut.

## Ajanvaraussivun tekstit

**Sisältö → Ajanvaraus** muokkaa sivun /ajanvaraus tekstejä: yläotsikko, otsikko, ingressi,
vaiheiden nimet, palvelulistan alla oleva huomautus ja sen linkki, ilmoitukset (ajanvaraus ei
käytettävissä, aika juuri varattu) ja hakukoneasetukset. Tyhjäksi jätetty pakollinen teksti
(esim. vaiheen nimi) näyttää oletuksen.

Palvelut, kestot ja aukioloajat muokataan kohdassa **Ajanvaraus**. Peruutusohje (24 tuntia) on
osa ajanvarausehtoja ja muutetaan ehtojen kanssa koodissa, jotta sivu, sähköpostit ja ehdot
pysyvät samoina.

## Kuvat

Kuvia voi lisätä kolmella tavalla, ja kaikki toimivat myös puhelimella:

- **Vedä ja pudota**: vedä kuva tietokoneen kansiosta suoraan sivun kuvapaikkaan, galleriaan tai
  Kuvat-sivun latausalueelle. Useita kuvia voi vetää kerralla.
- **Valitse koneelta**: painikkeesta (puhelimessa myös kameralla tai kuvagalleriasta).
- **Liitä leikepöydältä** (Ctrl+V / Cmd+V) Kuvat-sivulla ja kuvan valintaikkunassa.

Jokaisella kuvalla näkyy latauspalkki. Väärän tyyppiset tiedostot ohitetaan, ja niistä näytetään ilmoitus.
Sallitut tyypit ovat JPEG, PNG ja WebP (enintään 10 Mt). Kuvat pienennetään ja optimoidaan automaattisesti,
ja niistä poistetaan sijaintitiedot.

### Kuva sivulle

Avaa sivu Sisällössä. Kuvapaikassa on kolme vaihtoehtoa:

- **Pudota uusi kuva** esikatselun päälle: se vaihtuu sivulle heti (luonnokseen).
- **Vaihda kuva**: avaa kuvakirjaston (*Omat kuvat* / *Oletuskuvat*), jossa voit hakea, valita tai ladata uuden kuvan.
- **Palauta oletuskuva**: palauttaa alkuperäisen kuvan.

Lopuksi paina **Julkaise**.

### Kuvagalleria (lisää kuvia sivulle)

Etusivulla, palvelusivuilla ja UraDynamo-sivulla on **Kuvagalleria**-osio, johon voi lisätä enintään 24 kuvaa.

- Vedä kuvat galleriaan tai valitse ne kirjastosta (**Valitse kirjastosta**, voit valita useita kuvia).
- Kirjoita halutessasi kuvateksti kuvan alle.
- Järjestä kuvia vetämällä tai nuolipainikkeilla (← →). Poista kuva painikkeella ✕.
- Tyhjä galleria ei näy sivustolla. Kun kuvia on vähintään kolme, ensimmäinen näytetään isompana.

### Kuvaus ja rajaus

**Rajaa ja kuvaa** (sivulla) tai **Muokkaa** (Kuvat-sivulla) avaa kuvan asetukset:

- **Tärkein kohta**: klikkaa tai vedä kuvasta kohta, joka pidetään aina näkyvissä (esim. kasvot).
  Esikatselu näyttää, miten kuva rajautuu leveänä, vaakana ja pystynä. Näppäimistöllä onnistuu nuolinäppäimillä.
- **Kuvan kuvaus (alt-teksti)**: lyhyt kuvaus näkövammaisille ja hakukoneille. Kuvat, joilta kuvaus
  puuttuu, on merkitty (*Kuvaus puuttuu*). Kuvat-sivulla voit näyttää vain ne.
- **Vaihda kuvatiedosto**: uusi tiedosto korvaa kuvan kaikilla sivuilla, joilla se on käytössä.
  Muutos näkyy sivustolla heti, eikä erillistä julkaisua tarvita.
- **Poista kuva**: onnistuu vain, jos kuva ei ole käytössä millään sivulla.

## Videot

Etusivulla, palvelusivuilla ja UraDynamo-sivulla on **Videot**-osio (enintään 6 videota, kuvagallerian jälkeen).
Tyhjä osio ei näy sivustolla.

- **Oma video**: vedä videotiedosto osioon tai paina **Valitse video**. MP4, WebM tai MOV, enintään 50 Mt.
  Latauspalkki näyttää edistymisen. Video tallennetaan sivuston omaan palveluun.
- **YouTube tai Vimeo**: liitä videon osoite kenttään **Tai lisää YouTube- tai Vimeo-linkki** ja paina
  **Lisää linkki** (tai Enter). Pidemmät videot kannattaa lisätä näin: ne eivät kuluta sivuston tallennustilaa.
- **Videon nimi** näkyy videon alla ja ruudunlukijoille. Se on pakollinen.
- **Kansikuva** (valinnainen): kuva, joka näkyy ennen toistoa.
- Järjestä videoita nuolilla (← →), ja poista video sivulta painikkeella ✕. Lopuksi paina **Julkaise**.
- **Media → Videot**: kaikki ladatut videot, niiden koko ja kesto sekä sivut, joilla niitä käytetään.
  Täältä voi myös ladata videoita etukäteen (sivulla *Valitse aiemmin ladattu video*) ja poistaa
  videon, jota ei käytetä millään sivulla.

Vinkkejä:

- MP4 toimii kaikissa selaimissa. iPhonen MOV-videot toimivat yleensä, mutta HEVC-muotoiset videot eivät
  näy kaikissa selaimissa. Valitse iPhonessa tarvittaessa *Asetukset → Kamera → Formaatit → Yhteensopivin*,
  tai lisää video YouTubeen.
- YouTube- ja Vimeo-videoista ei ladata mitään ennen kuin kävijä painaa toistopainiketta, joten
  sivusto ei aseta niiden evästeitä etukäteen (ks. tietosuojaseloste).

## Palveluiden tila: Saatavilla, Tulossa, Piilotettu

Jokaisella palvelulla on palvelualueen sivulla (Sisältö → esim. *Ura & osaaminen* → Palvelut) kolme
asetusta:

- **Tila**
  - *Saatavilla*: näkyy normaalisti ja on varattavissa (jos ajanvaraus on päällä, ks. alla).
  - *Tulossa*: näkyy merkinnällä "Tulossa …". **Ei voi varata** – ei sivustolta eikä suoraan
    ajanvarausjärjestelmän kautta.
  - *Piilotettu*: ei näy sivustolla eikä hakukoneille. Ei voi varata.
- **Arvioitu aloitus**: esim. "kesällä 2027" → merkintä *Tulossa kesällä 2027*. Tyhjä → *Tulossa pian*.
- **Ajanvaraus**: mihin ajanvarauspalveluun palvelun *Varaa aika* -linkki vie. "Ei ajanvarausta" =
  palvelusta kysytään yhteydenottolomakkeella.

Nimen ja kuvauksen voi muokata samassa kohdassa. Muutokset näkyvät, kun painat **Julkaise**.

### Tulossa olevan palvelun käyttöönotto (esim. uraohjaus kesällä 2027)

1. **Sisältö → Ura & osaaminen** → palvelu *Uraohjaus*: vaihda **Tila** → *Saatavilla*,
   tarkista nimi ja kuvaus, paina **Julkaise**.
2. **Ajanvaraus → Palvelut** → *Uraohjaus*: rastita **Ajanvarauksessa**, tarkista kesto ja tallenna.

Palvelu on varattavissa vasta, kun molemmat on tehty. Jos ajanvaraus on päällä mutta palvelu on vielä
*Tulossa*, Palvelut-sivulla lukee "Ei vielä varattavissa". Koodia tai uutta julkaisua ei tarvita.

Kaikki palvelut näkyvät myös sivulla **/palvelut** (Kaikki palvelut), jonka otsikkoa ja ingressiä
muokataan kohdassa Sisältö → *Kaikki palvelut*.

## Ajanvaraus

- **Kalenteri**: viikon varaukset, aukioloajat ja estot. Selaa viikkoja painikkeilla.
  - *Estä aika tai koko päivä*: valitse päivä ja aika (tai "Koko päivä"). Esto poistaa ajan heti
    julkisesta ajanvarauksesta. Jo tehtyjä varauksia esto ei peru; saat siitä ilmoituksen.
  - Eston voi poistaa kalenterista (*Poista esto*).
- **Varaukset**: tulevat, menneet ja perutut varaukset. Avaa varaus nähdäksesi asiakkaan tiedot,
  viestien tilan ja tapahtumahistorian.
  - **Peru varaus**: kirjoita halutessasi syy ja valitse, lähetetäänkö asiakkaalle peruutusilmoitus.
  - Jos viesti on jäänyt lähettämättä, paina **Lähetä nyt**.
- **Palvelut**: palvelun nimi, kuvaus ja kesto. Muutos koskee vain uusia varauksia. Ota palvelu
  ajanvaraukseen tai pois rastilla **Ajanvarauksessa**. Tulossa- tai Piilotettu-tilassa olevaa palvelua
  ei voi varata, vaikka rasti olisi päällä (ks. *Palveluiden tila* yllä).
  - **Sallitut tapaamistavat**: rastita palvelulle ne tavat, joita asiakas voi valita. Yhdellä
    tavalla varaus etenee suoraan; usealla tavalla asiakas valitsee tavan varatessaan.
    Puhelu ja WhatsApp edellyttävät asiakkaan puhelinnumeroa.
- **Aukioloajat**: viikoittaiset ajat. Lounastauon saat lisäämällä samalle päivälle kaksi aikaa (esim. 9–12 ja 13–17).
- **Poikkeuspäivät**: lomat ja estetyt päivät sekä *poikkeusaukiolot* (esim. lauantain erityisaika).
  Poikkeusaukiolo korvaa kyseisen päivän normaalit aukioloajat.
- **Asetukset → Ajanvarauksen säännöt**: kuinka monta tuntia etukäteen viimeistään voi varata,
  kuinka pitkälle eteenpäin voi varata ja aloitusaikojen väli.

Kaikki ajat ovat Suomen aikaa.

## Yleiskatsaus

Näyttää tämän päivän ja viikon varaukset, uudet varaukset, julkaisemattomat sivut sekä
mahdolliset lähettämättä jääneet viestit. Varaukset ovat voimassa, vaikka viesti olisi jäänyt lähettämättä.

## Asetukset → Perustiedot, valikot ja some

Iskulause, motto, alatunnisteen käsinkirjoitettu rivi, Y-tunnus, osoite, julkinen puhelinnumero,
tietosuoja-asioiden sähköposti ja Instagram-osoite. Julkaise muutokset kuten sivut.

**Valikot ja alatunniste**: linkkien nimet ylävalikossa, mobiilivalikossa ja alatunnisteessa
(Palvelut-valikko, palvelusivut, UraDynamo, Hinnasto, Ajanvaraus, Yhteystiedot, *Varaa aika* -painike)
sekä alatunnisteen sarakeotsikot. Linkkien osoitteet ovat kiinteät. Tyhjä kenttä palauttaa
oletusnimen. Tietosuoja- ja Ajanvarausehdot-linkit pysyvät koodissa sivujen tavoin.

## Asetukset → Tapaamistavat

Tapaamistavat, joita asiakas voi valita: nimi, tyyppi (Puhelu, WhatsApp, Videopuhelu,
Paikan päällä tai Muu), järjestys ja *Käytössä*-rasti. Jokaiselle tavalle voi kirjoittaa ohjeet
asiakkaalle, osoitteen (Paikan päällä) ja pysyvän linkin (Videopuhelu) sekä valita, soittaako
asiakas teille vai te asiakkaalle.

- Linkki-kenttä tyhjänä: viestissä lukee "Kokouslinkki lähetetään erikseen".
- Uuden tavan voi lisätä ilman koodimuutoksia, esimerkiksi *Google Meet* (tyyppi Videopuhelu).
- **Palveluiden sallitut tapaamistavat**: valitse jokaiselle palvelulle vähintään yksi tapa.
  Usealla tavalla asiakas valitsee tavan varatessaan; yhdellä tavalla tapa valitaan
  automaattisesti ja näytetään asiakkaalle tietona.
- Valittu tapa ja sen ohjeet näkyvät varausvahvistuksessa, muistutuksessa, ylläpidon
  ilmoituksessa ja varausten listassa. Tapaamistapoja ei poisteta, jotta vanhojen varausten
  tiedot säilyvät; voit piilottaa tavan poistamalla *Käytössä*-rastin.

## Asetukset → Asiakkaan sähköpostit

Asiakkaalle lähtevän **varausvahvistuksen**, **muistutuksen** (noin vuorokausi ennen varausta)
ja **peruutusilmoituksen** tekstit: aiheen alku, otsikko, tervehdys ja lopetus. Paikkamerkit:
`{nimi}` (asiakkaan nimi), `{tapa}` (valittu tapaamistapa), `{tapaohjeet}` (tapaamisen ohjeet),
`{aikoja}` (varattujen aikojen määrä), `{ajanvaraus}` ja `{yhteystiedot}` (sivujen osoitteet).
Tyhjä kenttä palauttaa oletustekstin.

Varauksen tiedot, peruutusohje (ajanvarausehdoista) ja ylläpidon omat ilmoitukset pysyvät koodissa.
Viesti muodostetaan varaus- tai peruutushetkellä, joten muutos koskee julkaisun jälkeen lähteviä
viestejä. **Esikatsele** näyttää esimerkkiviestit luonnoksen teksteillä.
