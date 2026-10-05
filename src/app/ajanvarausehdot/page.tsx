import Link from "next/link";
import { legal } from "@/content/legal";
import { site } from "@/content/site";
import { pageMetadata } from "@/lib/seo";

export const metadata = pageMetadata({
  title: "Ajanvarausehdot",
  description: "UraDynamon verkkoajanvarauksen ehdot: vahvistus, peruutus ja muutokset.",
  path: "/ajanvarausehdot",
});

export default function TermsPage() {
  return (
    <article className="container-site pb-24 pt-10 sm:pt-16 lg:pb-32 lg:pt-20">
      <header className="max-w-3xl">
        <p className="eyebrow">Ehdot</p>
        <h1 className="mt-5 text-headline">Ajanvarausehdot</h1>
        <p className="mt-5 text-ink-soft">Päivitetty {legal.termsUpdated}.</p>
      </header>
      <div className="prose-legal mt-12 max-w-3xl">
        <h2>Varauksen vahvistuminen</h2>
        <p>
          Varaus on voimassa, kun olet saanut vahvistuksen sähköpostiisi. Jos vahvistusta ei kuulu, tarkista
          roskapostikansio tai <Link href="/yhteystiedot">ota yhteyttä</Link>.
        </p>
        <h2>Peruutus ja ajan siirtäminen</h2>
        <p>
          Peru tai siirrä aikasi viimeistään {legal.cancellationHours} tuntia ennen varattua aikaa
          yhteydenottolomakkeella tai vastaamalla vahvistusviestiin.
        </p>
        <h2>Hinnat ja maksaminen</h2>
        <p>Palveluiden hinnat ja maksutavat kerrotaan tarvittaessa ennen tapaamista.</p>
        <h2>Muutokset {site.name}n puolelta</h2>
        <p>
          Jos joudumme esimerkiksi sairastumisen vuoksi siirtämään tapaamista, ilmoitamme siitä mahdollisimman
          pian ja sovimme uuden ajan.
        </p>
        <h2>Henkilötiedot</h2>
        <p>
          Varauksen tietoja käsitellään <Link href="/tietosuoja">tietosuojaselosteen</Link> mukaisesti.
        </p>
      </div>
    </article>
  );
}
