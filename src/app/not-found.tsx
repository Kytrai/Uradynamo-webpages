import { SiteChrome } from "@/components/layout/SiteChrome";
import { ButtonLink } from "@/components/ui/ButtonLink";

export default function NotFound() {
  return (
    <SiteChrome>
    <div className="container-site py-24 sm:py-32">
      <p className="eyebrow">404</p>
      <h1 className="mt-5 max-w-2xl text-headline">Sivua ei löytynyt.</h1>
      <p className="mt-6 max-w-lg text-lead text-ink-soft">
        Sivu on voinut siirtyä uuteen osoitteeseen. Aloita etusivulta tai varaa aika suoraan.
      </p>
      <div className="mt-10 flex flex-col gap-3 sm:flex-row">
        <ButtonLink href="/">Etusivulle</ButtonLink>
        <ButtonLink href="/ajanvaraus" variant="secondary">
          Varaa aika
        </ButtonLink>
      </div>
    </div>
    </SiteChrome>
  );
}
