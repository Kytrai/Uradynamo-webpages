# UraDynamo ylläpito – käyttöohje

Ylläpito löytyy osoitteesta **/admin** (esim. https://uradynamo.fi/admin).

## Kirjautuminen

- Kirjaudu sähköpostilla ja salasanalla. Tunnuksen luo sivuston tekninen ylläpitäjä
  (`npm run admin:create`); sivustolla ei ole julkista rekisteröitymistä.
- Istunto päättyy 12 tunnin kuluttua. Muista **Kirjaudu ulos**, kun käytät yhteistä laitetta.

## Sisällön muokkaus

Valikosta **Sisältö** → valitse sivu (Etusivu, palvelusivut, UraDynamo, Yhteystiedot).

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

## Kuvat

- **Media → Kuvat**: lataa uusi kuva (JPEG, PNG tai WebP). Kirjoita kuvalle lyhyt kuvaus
  (alt-teksti) näkövammaisia varten.
- Kuvat pienennetään ja optimoidaan automaattisesti, ja niistä poistetaan sijaintitiedot.
- Kuvan vaihtaminen sivulle: avaa sivu Sisällössä → **Vaihda kuva** → valitse kirjastosta tai lataa uusi →
  **Julkaise**.
- Kuvaa, joka on käytössä jollain sivulla, ei voi poistaa.

## Ajanvaraus

- **Kalenteri**: viikon varaukset, aukioloajat ja estot. Selaa viikkoja painikkeilla.
  - *Estä aika tai koko päivä*: valitse päivä ja aika (tai "Koko päivä"). Esto poistaa ajan heti
    julkisesta ajanvarauksesta. Jo tehtyjä varauksia esto ei peru; saat siitä ilmoituksen.
  - Eston voi poistaa kalenterista (*Poista esto*).
- **Varaukset**: tulevat, menneet ja perutut varaukset. Avaa varaus nähdäksesi asiakkaan tiedot,
  viestien tilan ja tapahtumahistorian.
  - **Peru varaus**: kirjoita halutessasi syy ja valitse, lähetetäänkö asiakkaalle peruutusilmoitus.
  - Jos viesti on jäänyt lähettämättä, paina **Lähetä nyt**.
- **Palvelut**: palvelun nimi, kuvaus, kesto ja tauot ennen/jälkeen. Muutos koskee vain uusia
  varauksia. Poista palvelu käytöstä poistamalla valinta "Varattavissa verkossa".
- **Aukioloajat**: viikoittaiset ajat. Lounastauon saat lisäämällä samalle päivälle kaksi aikaa (esim. 9–12 ja 13–17).
- **Poikkeuspäivät**: lomat ja estetyt päivät sekä *poikkeusaukiolot* (esim. lauantain erityisaika).
  Poikkeusaukiolo korvaa kyseisen päivän normaalit aukioloajat.
- **Asetukset → Ajanvarauksen säännöt**: kuinka monta tuntia etukäteen viimeistään voi varata,
  kuinka pitkälle eteenpäin voi varata ja aloitusaikojen väli.

Kaikki ajat ovat Suomen aikaa.

## Yleiskatsaus

Näyttää tämän päivän ja viikon varaukset, uudet varaukset, julkaisemattomat sivut sekä
mahdolliset lähettämättä jääneet viestit. Varaukset ovat voimassa, vaikka viesti olisi jäänyt lähettämättä.

## Asetukset → Perustiedot ja some

Iskulause, motto, alatunnisteen käsinkirjoitettu rivi, Y-tunnus, osoite, julkinen puhelinnumero,
tietosuoja-asioiden sähköposti ja Instagram-osoite. Julkaise muutokset kuten sivut.
