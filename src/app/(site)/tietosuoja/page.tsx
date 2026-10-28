import Link from "next/link";
import { legal } from "@/content/legal";
import { site } from "@/content/site";
import { loadSettings } from "@/lib/cms/source";
import { pageMetadata } from "@/lib/seo";

export const metadata = pageMetadata({
  title: "Tietosuoja ja tietoturva",
  description: "Miten UraDynamo Oy käsittelee yhteydenottojen ja ajanvarausten henkilötietoja.",
  path: "/tietosuoja",
});

export const revalidate = 3600;

export default async function PrivacyPage() {
  const { company } = await loadSettings();
  const privacyContact = company.privacyEmail || "johanna.b.ojala@gmail.com";
  return (
    <article className="container-site pb-24 pt-10 sm:pt-16 lg:pb-32 lg:pt-20">
      <header className="max-w-3xl">
        <p className="eyebrow">Tietosuoja</p>
        <h1 className="mt-5 text-headline">Tietosuoja ja tietoturva</h1>
        <p className="mt-5 text-ink-soft">
          Näin käsittelemme sivuston kautta saatuja tietoja. Päivitetty {legal.privacyUpdated}.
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
          <strong>Asiakasviestit.</strong> Varausvahvistukset, peruutusviestit ja yhteydenottoilmoitukset
          muodostetaan asioinnin yhteydessä ja toimitetaan sähköpostipalvelun kautta. Viestin
          vastaanottaja, sisältö ja toimitustila tallentuvat lähetysjonoon. Käsittelyn oikeusperuste
          on sama kuin viestin aiheena olevan varauksen tai yhteydenoton.
        </p>
        <p>
          Älä kirjoita lomakkeisiin terveystietoja tai muita arkaluonteisia tietoja. Vapaaseen tekstikenttään
          kirjoittamasi tieto tallentuu viestin tai varauksen mukana. Mahdollisen potilasasiakirjan käsittelystä
          kerrotaan erikseen.
        </p>
        <p>
          <strong>Väärinkäytösten estäminen.</strong> Lomakkeiden roskapostin ja väärinkäytön estämiseksi
          IP-osoitteesta muodostetaan salaisen avaimen avulla pseudonyymi tiiviste lyhytaikaista
          käyttörajoitusta varten. Tiiviste poistetaan vanhentuneen aikaikkunan jälkeen.
          Oikeusperuste on oikeutettu etu suojata palvelua.
        </p>
        <p>
          <strong>Palvelimen lokitiedot.</strong> Sivuston ylläpitopalvelu kirjaa teknisiä lokitietoja (kuten
          IP-osoite, selaintiedot ja pyyntöjen ajankohta) tietoturvan ja toimivuuden varmistamiseksi.
          Oikeusperuste on oikeutettu etu.
        </p>
        <p>
          <strong>Ylläpidon käyttöoikeudet.</strong> Ylläpitäjien tunnukset, salasanatiivisteet,
          kirjautumistapahtumat ja istuntotiedot käsitellään palvelun suojaamiseksi. Oikeusperuste
          on oikeutettu etu. Julkista käyttäjärekisteröintiä ei ole.
        </p>

        <h2>4. Evästeet ja analytiikka</h2>
        <p>
          Tavallinen sivuston selaaminen ei aseta sivuston omia evästeitä. Ylläpidon kirjautuminen
          käyttää välttämätöntä, suojattua istuntoevästettä. Ajanvarauksen keskeneräiset valinnat
          tallennetaan selaimen istuntomuistiin, jotta voit jatkaa varausta samassa välilehdessä.
          Lomakkeiden ja ylläpidon kirjautumisen väärinkäytön torjunnassa käytetään Cloudflare
          Turnstileä, joka voi käsitellä selaimen teknisiä tietoja ja käyttää toiminnalle välttämättömiä
          päätelaitteen tunnisteita. Sivustolla ei käytetä mainosevästeitä.
        </p>
        <p>
          Jos sivulla on YouTube- tai Vimeo-video, palvelusta ei ladata mitään ennen kuin painat videon
          toistopainiketta. Toiston aikana video toistetaan kyseisen palvelun soittimella (YouTube
          evästeettömässä tilassa youtube-nocookie.com-osoitteesta, Vimeo seurannan estävällä
          asetuksella), ja palvelu vastaanottaa laitteesi teknisiä tietoja, kuten IP-osoitteen. Palvelu
          voi tällöin tallentaa laitteellesi tietoja oman tietosuojaselosteensa mukaisesti. Sivuston omat
          videot toistetaan sivuston omalta palvelimelta.
        </p>

        <h2>5. Säilytyksen perusteet ja poistaminen</h2>
        <ul>
          <li>Ajanvaraukset: {legal.bookingRetention}, ellei laki edellytä pidempää säilytystä.</li>
          <li>Yhteydenotot: {legal.contactRetention}.</li>
          <li>Sähköpostin lähetysjonon viestit: toimituksen seurannan ja mahdollisten virheiden selvittämisen edellyttämän ajan.</li>
          <li>Väärinkäytösten eston tiivisteet: vanhentunut aikaikkuna siivotaan vuorokauden viiveellä.</li>
          <li>Ylläpidon istunto: enintään kahdeksan tuntia; vanhentuneet istunnot siivotaan vuorokauden viiveellä. Käyttäjätili säilyy käyttöoikeuden ajan.</li>
        </ul>
        <p>
          Peruutettu varaus jää tietokantaan peruutusmerkinnällä; peruutus ei yksin poista
          henkilötietoja. Poistopyynnön yhteydessä on arvioitava myös lähetysjonon, sähköpostipalvelun
          ja varmuuskopioiden tietoja. Varmuuskopioiden palautuminen voi vaikuttaa
          lopullisen poistumisen ajankohtaan.
        </p>

        <h2>6. Käsittelijät ja tietojen siirrot</h2>
        <p>Seuraavat palvelut osallistuvat sivuston tietojen käsittelyyn:</p>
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
          Cloudflaren tietokanta ja mediatallennus on määritetty EU-lainkäyttöalueelle. Sähköpostin
          toimituksessa sekä palveluntarjoajien tuki- ja alihankintatyössä tietoja voi käsitellä
          myös EU:n ja ETA:n ulkopuolella. Näihin tilanteisiin sovellettavat siirtoperusteet ja
          suojatoimet varmistetaan palveluntarjoajien sopimuksista.
        </p>
        <p>Tietoja ei myydä eikä luovuteta markkinointitarkoituksiin.</p>

        <h2>7. Tietoturva</h2>
        <p>
          Tiedot siirretään salattua HTTPS-yhteyttä käyttäen. Ylläpidon tiedot edellyttävät
          kirjautumista; julkisesta rajapinnasta ei näytetä varausten asiakastietoja.
        </p>

        <h2>8. Oikeutesi</h2>
        <p>Sinulla on oikeus:</p>
        <ul>
          <li>saada pääsy tietoihisi ja tarkastaa ne</li>
          <li>vaatia virheellisten tietojen oikaisemista</li>
          <li>vaatia tietojesi poistamista, jos niiden käsittelylle ei ole enää perustetta</li>
          <li>vaatia käsittelyn rajoittamista</li>
          <li>vastustaa oikeutettuun etuun perustuvaa käsittelyä</li>
          <li>saada itse toimittamasi tiedot siirrettävässä muodossa, kun lain edellytykset täyttyvät</li>
          <li>
            tehdä valitus valvontaviranomaiselle, Suomessa{" "}
            <a href="https://tietosuoja.fi" rel="noopener noreferrer">
              tietosuojavaltuutetun toimistolle
            </a>
          </li>
        </ul>
        <p>
          Lähetä tarkastus-, oikaisu- tai poistopyyntö yllä olevaan tietosuojaosoitteeseen.
          Varmistamme henkilöllisyytesi tarvittaessa ennen tietojen luovuttamista. Vastaamme
          yleensä kuukauden kuluessa. Poistaminen tai muu oikeus voi olla rajattu, jos laki
          edellyttää tietojen säilyttämistä tai käsittelylle on muu voimassa oleva peruste.
        </p>
        <p>Sivuston lomakkeiden perusteella ei tehdä automaattisia yksilöön kohdistuvia päätöksiä.</p>

        <h2>9. Muutokset</h2>
        <p>
          Voimme päivittää tätä selostetta palveluiden tai lainsäädännön muuttuessa. Ajantasainen versio on aina
          tällä sivulla.
        </p>
      </div>
    </article>
  );
}
