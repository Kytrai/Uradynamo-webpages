# Yhden tuotantotestivarauksen suunnitelma

Päivä: 11.10.2026. Tila: **REQUIRES HUMAN ACCEPTANCE / NOT SENT**.

Omistaja hyväksyi yhden oikean testivarauksen ehdollisesti. Ennen lähettämistä
omistajalle näytetään tarkka palvelu, päivä ja Suomen aikavyöhykkeen kellonaika.
Omistaja vahvistaa erikseen testisähköpostin ja ajankohdan. Lupa ei kata
testipalvelun luomista, asiakkaiden aikojen käyttämistä, ajan avaamista tai
sulkemista, migraatioita eikä muita tuotannon muutoksia.

## Valittavan varauksen tila

- Palvelu: ei vielä valittu; olemassa oleva erillinen TESTI-palvelu tai turvallisesti
  testiin varattu palvelu on todennettava tuotannon ylläpidosta.
- Päivä ja kellonaika: ei vielä valittu; testikäyttöön eristetty aika on todennettava.
- Aikavyöhyke: Europe/Helsinki. Päivä, paikallinen kellonaika ja UTC-aika kirjataan
  yksiselitteisesti ennen hyväksyntää.
- Vastaanottaja: omistajan myöhemmin antama, hänen hallitsemansa testiosoite.
- Idempotenssiavain: yksi uusi avain yhtä hyväksyttyä varausta varten; sama avain
  säilytetään verkkovirheen ja tilakyselyn yli.

Nykyinen sovellus estää suljetun ajan varaamisen tietokannan triggereillä myös
ylläpidossa. Suljettua asiakasaikaa ei voi ohittaa pelkällä TESTI-palvelun nimellä.
Ennen ajan valintaa täytyy osoittaa, että olemassa oleva järjestely eristää ajan
asiakkaiden normaalista saatavuudesta ja sallii hyväksytyn testivarauksen. Jos
sellaista järjestelyä ei ole, testi jää odottamaan omistajan erillistä ratkaisua.

## Esitarkistus, lukutoiminnot

1. Todennetaan live-SHA ja Worker-versio juuri ennen testiä.
2. Ylläpidosta todetaan palvelun tunniste, kesto ja testiajan eristys. Tarkistetaan
   palvelinpuolen saatavuus. Asiakkaiden varauksia tai henkilötietoja ei kopioida.
3. Todennetaan oikea Turnstile-host/action ja sähköpostin lähettäjäasetukset.
4. Näytetään omistajalle tarkka palvelu, päivä, kellonaika ja aikavyöhyke.
5. Odotetaan testisähköpostin ja ajan vahvistus. Epäselvyys jättää testin odottamaan.

## Vahvistetun testin suoritus

1. Asiakkaan selaimessa palvelu → päivä → aika → synteettiset testiyhteystiedot →
   yhteenveto → oikea Turnstile → yksi lähetys.
2. Tallennetaan varauksen tunniste yksityiseen testinäyttöön. Onnistumisnäkymän
   pitää ilmestyä vasta palvelimen tallennuksen jälkeen.
3. Todennetaan ylläpidosta/D1:n rajatulla lukukyselyllä yksi vahvistettu varaus,
   oikea palvelu ja aika sekä varauksen aikavarauslukot. Asiakasdataa ei tulosteta
   yhteiseen raporttiin.
4. Uusi saatavuushaku toisesta selainistunnosta: valittu aika ei ole saatavilla.
5. Todennetaan yksi asiakasvahvistuksen outbox-tapahtuma, Queue-käsittely ja
   Resend-lähetyksen tila. Lähetyksen tila yksin ei todista inbox-toimitusta.
6. Omistaja vahvistaa sähköpostin saapumisen testiosoitetta hallitsevasta inboxista,
   sisällön, Suomen ajan ja mahdollisen kalenteriliitteen.
7. Todennetaan varauksen näkyminen ja tietojen oikeellisuus admin-paneelissa.
8. Raportoidaan jokainen vaihe erikseen: TESTED / VERIFIED IN PRODUCTION / BLOCKED.

Jos lähetyksen vastaus katoaa, selvitetään saman idempotenssiavaimen tila ennen
uutta lähetysyritystä. Uutta varausta tai uutta avainta ei luoda epäselvän tuloksen
ratkaisemiseksi. Tuotannossa ei tehdä kilpailu-, häiriö- tai kuormitustestejä.

## Lopetus ja jälkitoimet

Testivarauksen mahdollinen peruutus ja siitä syntyvä sähköposti edellyttävät
omistajan erillistä vahvistusta tämän rajatun luvan lisäksi. Testi ei muuta
tuotannon migraatioita, palveluita, saatavuutta, tokeneita tai release-asetuksia.

Tässä sessiossa automaattisen hyväksyntätarkistuksen käyttöraja esti tuotannon
D1-migraatiotason lukukomennon. Etätarkistukset jatkuvat vasta, kun hyväksyntäpolku
toimii tai omistaja antaa hyväksytyn etenemistavan. Estettä ei kierretä.
