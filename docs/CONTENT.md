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
Tietokannan ajanvarauspalveluissa ei ole hintakenttää: hinnasto muokataan ylläpidossa
(Sisältö → Hinnasto, ks. `docs/ADMIN.md`). `src/content/pricing.ts` sisältää oletukset, jotka
näkyvät, kunnes ylläpidosta julkaistaan jotain. Migraatio `0007_pricing_service_updates.sql` asettaa
tutustumiskeskustelun kestoksi 15 minuuttia ja pitää uraohjauksen ajanvarauksen suljettuna.
Ennen julkaisua tarkista ylläpidossa myös mahdollinen julkaistu Ura & osaaminen -CMS-sisältö:
vanha julkaistu sisältö voi ohittaa `src/content/services.ts`-oletukset.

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

1. Tallenna alkuperäinen kuva kansioon `assets/photos/<nimi>.jpg` (mahdollisimman suuri:
   vähintään 2400 px leveä vaakakuville, 1600 px leveä pystykuville).
2. Lisää kuva listaan `scripts/build-photos.mjs` ja aja `node scripts/build-photos.mjs`.
   Skripti tekee kansioon `public/images/` AVIF-, WebP- ja JPEG-versiot leveyksillä
   640, 1080, 1600 ja 2400 px, mutta ei koskaan alkuperäistä leveämpiä (kuvaa ei skaalata
   ylöspäin; suurin versio on alkuperäisen levyinen). Skripti tulostaa tehdyt leveydet.
3. Lisää `src/content/images.ts`:ään `own("<nimi>", [leveydet], { alt, height, position })`.
   `position` säätää rajausta (esim. `"50% 30%"`), jotta kasvot ja pääkohde pysyvät kuvassa.

Kuvakoot: omat kuvat näytetään `<picture>`-elementtinä (AVIF → WebP → JPEG) ja selain
valitsee `srcset`/`sizes`-tietojen perusteella pienimmän riittävän version. Pääkuvat
ladataan heti, muut laiskasti (`loading="lazy"`). Kuvat rajataan `object-fit: cover`
-tavalla, eli niitä ei koskaan venytetä. Unsplash-stock-kuvat haetaan laitteen
tarvitsemassa koossa ja WebP/AVIF-muodossa (`src/lib/image-loader.ts`). Ylläpidosta ladatut kuvat pienennetään
selaimessa ennen latausta (enintään 2400 px) ja tarjoillaan sellaisenaan. Rajaus säilyy
kohdepisteen (focal point) avulla kaikissa leikkauksissa. Jos kuvaa ei saada ladattua, tilalla
näkyy brändätty placeholder.

**Nykytila (2026-12):** Johannan omat kuvat ovat käytössä näissä paikoissa:

| Avain | Kuva | Missä | Alkuperäinen |
| --- | --- | --- | --- |
| `hero` | `studio-sivuvenytys` | Etusivun pääkuva | 1068 × 738 |
| `physio` | `studio-tasapaino` | Fysioterapia ja toimintakyky: pääkuva; etusivun ja palvelusivun palvelukortit | 1068 × 735 |
| `movement` | `studio-venytys` | Liike ja hyvinvointi: pääkuva; etusivun ja palvelusivun palvelukortit | 1068 × 711 |
| `expert` | `johanna-muotokuva` | UraDynamo-sivun muotokuva | 876 × 838 |
| `expertActive` | `johanna-koysi` | Etusivun asiantuntijaosio | 1068 × 1210 |

Muissa paikoissa (ura, opetus, keskustelu ja palvelusivujen toiset kuvat) on vielä
väliaikaiset Unsplash-stock-kuvat.

**Liian pienet kuvat (pyydä kuvaajalta suuremmat):** saadut kuvat ovat todennäköisesti
pienennettyjä kopioita, alle 1100 px leveitä. Palvelusivujen leveä pääkuva (enintään 1312 px
leveä, 21:9) on suurempi kuin `studio-tasapaino` ja `studio-venytys`, joten ne näkyvät
pehmeinä jo tavallisella näytöllä. `studio-sivuvenytys` riittää etusivun pääkuvaksi
tavallisella näytöllä, mutta ei tarkkuusnäytöillä. `johanna-muotokuva` riittää vain
juuri ja juuri tarkkuusnäytöille. Tarvitaan vähintään 2400 px leveät alkuperäiset.

## Vahvistettavat tiedot

Palvelut (asiakaspalaute 2026-10), vahvistettava asiakkaalta ennen julkaisua:

- [ ] Uraohjauspalvelut (myös opinto-ohjaus) tulossa kesällä 2027; vahvista palveluiden lopullinen saatavuus ennen julkaisua.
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
- [ ] Alustavan hinnaston lopulliset hinnat, arvonlisäverokäsittely, saatavuus ja varausehdot (ylläpito: Sisältö → Hinnasto)
