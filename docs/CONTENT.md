# Sisällön ja kuvien muokkaus

**Tekstit, kuvat, yhteystiedot ja some-linkit muokataan ylläpitopaneelissa (/admin), ks. `docs/ADMIN.md`.**
Muutos julkaistaan napilla, eikä se vaadi uutta deployta.

Hakemiston `src/content/` tiedostot ovat **oletussisältö**: sitä käytetään, kunnes sivu on julkaistu
ylläpidosta, ja se toimii varmistuksena virhetilanteissa:

| Tiedosto | Sisältö |
| --- | --- |
| `site.ts` | yritystiedot, tagline, motto, Instagram, navigaatio |
| `home.ts` | etusivun hero, UraDynamo-ajatus, CTA:t |
| `services.ts` | neljä palvelualuetta: otsikot, tekstit, palvelut ja niiden tila (Saatavilla/Tulossa/Piilotettu), CTA:t, metatiedot |
| `about.ts` | asiantuntijaesittely ja toimintafilosofia |
| `booking.ts` | ajanvarauksen säännöt (ennakkoaika, aikaikkuna) ja tekstit |
| `legal.ts` | tietosuojaselosteen ja ajanvarausehtojen asetukset |
| `images.ts` | kaikki kuvat yhdessä paikassa |

Bookattavat palvelut ja aukioloajat ovat tietokannassa (ks. `docs/DEPLOYMENT.md`).

## Brändi

- **Logo**: `src/components/brand/BrandMark.tsx` (vektorina piirretty virallisesta logosta:
  vihreä hahmo + ruusukultainen kuunsirppi). Erillinen tiedosto: `public/brand/uradynamo-mark.svg`.
  Tekstiosa "UraDynamo" on Playfair Display -fontilla, motto Montserratilla.
- **Värit** (`src/app/globals.css`): kerma `#f6efe8`, tummanvihreä `#1a352f`,
  ruusukulta `#be8c7e` / `#ddb3a5`.
- **Fontit**: Playfair Display (otsikot), Montserrat (teksti), Allura (käsinkirjoitettu korostus).
- Jos alkuperäinen logo on saatavilla vektorina (SVG/PDF/AI), sen voi vaihtaa
  `BrandMark.tsx`:n polkuihin suoraan.

## Kuvien vaihtaminen

Suositus: ylläpito → sivu Sisällössä → vedä kuva kuvapaikkaan tai galleriaan → Julkaise (ks. `docs/ADMIN.md`).

Oletuskuvien vaihtaminen koodissa:

1. Lisää kuva kansioon `public/images/` (JPG, vähintään 2000 px leveä vaakakuville,
   1200 px leveä pystykuville).
2. Vaihda `src/content/images.ts`:ssä `src` (esim. `"/images/fysioterapia.jpg"`),
   `width`, `height` ja `alt`.
3. `position` säätää rajausta (esim. `"50% 30%"`).

Kuvakoot: Unsplash-stock-kuvat haetaan laitteen tarvitsemassa koossa ja WebP/AVIF-muodossa
(`src/lib/image-loader.ts`, responsiivinen `srcset`). Ylläpidosta ladatut kuvat pienennetään
selaimessa ennen latausta (enintään 2400 px) ja tarjoillaan sellaisenaan. Rajaus säilyy
kohdepisteen (focal point) avulla kaikissa leikkauksissa. Jos kuvaa ei saada ladattua, tilalla
näkyy brändätty placeholder.

**Nykytila:** palvelualueiden ja yleiskuvien paikalla on Unsplash-stock-kuvat
(väliaikaisia). Asiantuntijaosioissa on Johannan omat kuvat brändimateriaalista
(`johanna-muotokuva.jpg`, `johanna-sali.jpg`, josta päälle kirjoitettu teksti on poistettu).
Ne ovat resoluutioltaan kohtuullisia, ja ne kannattaa korvata ammattikuvilla.
Brändimateriaalin somekuvia ei käytetty, koska niissä on tekstiä ja ne ovat liian pienikokoisia.

## Vahvistettavat tiedot

Palvelut (asiakaspalaute 2026-10), vahvistettava asiakkaalta ennen julkaisua:

- [ ] Opinto-ohjaus näkyy varattavana – onko siihen tarvittava pätevyys vai siirretäänkö *Tulossa*-tilaan?
- [ ] Ryhmäohjauksen sijoitus (Ura & osaaminen) ja kuvaus
- [ ] Hieronta / urheiluhieronta: milloin ajanvaraus avataan ja millä ammattinimikkeellä
- [ ] Asiantuntijan "Ohjaus"-rivi (UraDynamo-sivu): "Opinto- ja työelämäohjauksen kokemus"

Nämä puuttuvat tai on päätelty annetusta materiaalista. Täydennä ylläpidossa (Asetukset → Perustiedot ja some,
UraDynamo-sivu) tai `src/content/`-tiedostoihin:

- [ ] Y-tunnus (`site.businessId`): näkyy footerissa ja tietosuojaselosteessa, kun asetettu
- [ ] Osoite / toiminta-alue (`site.address`)
- [ ] Tietosuoja-asioiden sähköposti (`site.contact.privacyEmail`), muuten ohjataan lomakkeelle
- [ ] Asiantuntijan nimi ja titteli (`about.ts`): *Johanna Ojala* on päätelty
      brändimateriaalista, joten vahvista nimi ja tittelit
- [ ] Varausten ja yhteydenottojen säilytysajat (`legal.ts`)
- [ ] Palveluiden kestot ja nimet (tietokanta `services`)
- [ ] Hinnat (ei vielä sivustolla)
