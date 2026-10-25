import Link from "next/link";
import { legal } from "@/content/legal";
import { site } from "@/content/site";
import { loadSettings } from "@/lib/cms/source";
import { pageMetadata } from "@/lib/seo";

export const metadata = pageMetadata({
  title: "Tietosuojaseloste",
  description: "Miten UraDynamo Oy käsittelee yhteydenottojen ja ajanvarausten henkilötietoja.",
  path: "/tietosuoja",
});

export const revalidate = 3600;

export default async function PrivacyPage() {
  const { company } = await loadSettings();
  const privacyContact = site.contact.privacyEmail;
  return (
    <article className="container-site pb-24 pt-10 sm:pt-16 lg:pb-32 lg:pt-20">
      <header className="max-w-3xl">
        <p className="eyebrow">Tietosuoja</p>
        <h1 className="mt-5 text-headline">Tietosuojaseloste</h1>
        <p className="mt-5 text-ink-soft">
          EU:n yleisen tietosuoja-asetuksen (2016/679) mukainen informointi. Päivitetty {legal.privacyUpdated}.
        </p>
      </header>

      <div className="prose-legal mt-12 max-w-3xl">
        <h2>1. Rekisterinpitäjä</h2>
        <p>
          {site.legalName}
          {company.businessId && (
            <>
              <br />
              Y-tunnus {company.businessId}
            </>
          )}
          {company.street && (
            <>
              <br />
              {company.street}, {company.postalCode} {company.city}
            </>
          )}
        </p>

        <h2>2. Yhteydet tietosuoja-asioissa</h2>
        <p>
          {privacyContact ? (
            <>
              Tietosuojaan liittyvät pyynnöt ja kysymykset: <a href={`mailto:${privacyContact}`}>{privacyContact}</a>.
            </>
          ) : (
            <>
              Tietosuojaan liittyvät pyynnöt ja kysymykset voit lähettää{" "}
              <Link href="/yhteystiedot">yhteydenottolomakkeella</Link>. Mainitse viestissä, että asia koskee tietosuojaa.
            </>
          )}
        </p>

        <h2>3. Mitä tietoja käsittelemme ja miksi</h2>
        <p>
          <strong>Yhteydenotot.</strong> Kun lähetät viestin yhteydenottolomakkeella, käsittelemme nimeäsi,
          sähköpostiosoitettasi, puhelinnumeroasi (jos annat sen) ja viestisi sisältöä. Tarkoitus on vastata
          yhteydenottoosi ja hoitaa siihen liittyvä asia, esimerkiksi tarjouspyyntö. Oikeusperuste on
          oikeutettu etu vastata saatuun yhteydenottoon sekä tarjouspyynnöissä sopimusta edeltävät toimet.
        </p>
        <p>
          <strong>Ajanvaraukset.</strong> Kun varaat ajan, käsittelemme nimeäsi, sähköpostiosoitettasi,
          puhelinnumeroasi (valinnainen), valitsemaasi palvelua ja aikaa sekä antamiasi lisätietoja.
          Tarkoitus on varauksen toteuttaminen, vahvistuksen lähettäminen ja tarvittava yhteydenpito varaukseen
          liittyen. Oikeusperuste on sopimuksen täytäntöönpano ja sitä edeltävät toimet.
        </p>
        <p>
          Pyydämme, ettet kirjoita lomakkeisiin arkaluonteisia terveystietoja. Verkkosivujen kautta ei kerätä
          terveystietoja. Jos asiakassuhteessa kirjataan potilastietoja, niiden käsittelystä kerrotaan
          erikseen.
        </p>
        <p>
          <strong>Väärinkäytösten estäminen.</strong> Lomakkeiden roskapostin ja väärinkäytön estämiseksi
          IP-osoitteesta muodostetaan tunnistamaton tiiviste, jota säilytetään enintään 24 tuntia.
          Oikeusperuste on oikeutettu etu suojata palvelua.
        </p>
        <p>
          <strong>Palvelimen lokitiedot.</strong> Sivuston ylläpitopalvelu kirjaa teknisiä lokitietoja (kuten
          IP-osoite, selaintiedot ja pyyntöjen ajankohta) tietoturvan ja toimivuuden varmistamiseksi.
          Oikeusperuste on oikeutettu etu.
        </p>

        <h2>4. Evästeet ja analytiikka</h2>
        <p>
          Sivusto ei käytä seuranta-, mainos- tai analytiikkaevästeitä, eikä käyttäjiä profiloida. Sivusto
          toimii ilman evästeitä, joten evästesuostumusta ei kysytä. Jos käyttöön otetaan myöhemmin
          analytiikkaa, joka vaatii suostumuksen, siitä kerrotaan tässä selosteessa ja suostumus pyydetään
          ennen käyttöä.
        </p>
        <p>
          Jos sivulla on YouTube- tai Vimeo-video, palvelusta ei ladata mitään ennen kuin painat videon
          toistopainiketta. Toiston aikana video toistetaan kyseisen palvelun soittimella (YouTube
          evästeettömässä tilassa youtube-nocookie.com-osoitteesta, Vimeo seurannan estävällä
          asetuksella), ja palvelu vastaanottaa laitteesi teknisiä tietoja, kuten IP-osoitteen. Palvelu
          voi tällöin tallentaa laitteellesi tietoja oman tietosuojaselosteensa mukaisesti. Sivuston omat
          videot toistetaan sivuston omalta palvelimelta.
        </p>

        <h2>5. Säilytysajat</h2>
        <ul>
          <li>Ajanvaraukset: {legal.bookingRetention}, ellei laki edellytä pidempää säilytystä.</li>
          <li>Yhteydenotot: {legal.contactRetention}.</li>
          <li>Väärinkäytösten eston tiivisteet: enintään 24 tuntia.</li>
          <li>Ylläpidon kirjautumistiedot (vain UraDynamon ylläpitäjät): käyttöoikeuden voimassaoloajan.</li>
        </ul>

        <h2>6. Käsittelijät ja tietojen siirrot</h2>
        <p>Käytämme luotettavia palveluntarjoajia, jotka käsittelevät tietoja puolestamme:</p>
        <ul>
          <li>
            <strong>Cloudflare, Inc.</strong> – verkkosivuston ylläpito ja palvelinympäristö, ajanvarausten,
            yhteydenottojen ja sivuston sisällön tietokanta sekä kuvien ja videoiden tallennus. Tietojen
            sijainti: {legal.databaseRegion}. Lomakkeiden väärinkäytön estossa käytetään Cloudflare
            Turnstile -palvelua, joka käsittelee selaimen teknisiä tietoja.
          </li>
          <li>
            <strong>Resend (Plus Five Five, Inc.)</strong> – sähköpostien, kuten varausvahvistusten ja
            yhteydenottoilmoitusten, lähettäminen.
          </li>
        </ul>
        <p>
          Osa palveluntarjoajista on Yhdysvalloissa toimivia yrityksiä, joten tietoja voidaan siirtää tai
          käsitellä EU:n ja ETA:n ulkopuolella. Siirroissa käytetään EU:n tietosuojalainsäädännön mukaisia
          suojatoimia, kuten EU–USA-tietosuojakehystä (Data Privacy Framework) tai Euroopan komission
          hyväksymiä vakiosopimuslausekkeita.
        </p>
        <p>Tietoja ei myydä eikä luovuteta markkinointitarkoituksiin.</p>

        <h2>7. Tietoturva</h2>
        <p>
          Tiedot siirretään salattua yhteyttä (HTTPS) käyttäen. Tietokantaan pääsy on rajattu: julkinen
          rajapinta ei näe varaustietoja, ja käyttöoikeudet on rajattu vain niitä tarvitseville.
        </p>

        <h2>8. Oikeutesi</h2>
        <p>Sinulla on oikeus:</p>
        <ul>
          <li>saada pääsy tietoihisi ja tarkastaa ne</li>
          <li>vaatia virheellisten tietojen oikaisemista</li>
          <li>vaatia tietojesi poistamista, jos niiden käsittelylle ei ole enää perustetta</li>
          <li>vaatia käsittelyn rajoittamista</li>
          <li>vastustaa oikeutettuun etuun perustuvaa käsittelyä</li>
          <li>siirtää itse toimittamasi tiedot järjestelmästä toiseen</li>
          <li>
            tehdä valitus valvontaviranomaiselle, Suomessa{" "}
            <a href="https://tietosuoja.fi" rel="noopener noreferrer">
              tietosuojavaltuutetun toimistolle
            </a>
          </li>
        </ul>

        <h2>9. Muutokset</h2>
        <p>
          Voimme päivittää tätä selostetta palveluiden tai lainsäädännön muuttuessa. Ajantasainen versio on aina
          tällä sivulla.
        </p>
      </div>
    </article>
  );
}
