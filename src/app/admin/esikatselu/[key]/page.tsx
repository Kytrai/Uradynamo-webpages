import { notFound } from "next/navigation";
import { SiteChrome } from "@/components/layout/SiteChrome";
import { AboutView } from "@/components/views/AboutView";
import { BookingView } from "@/components/views/BookingView";
import { ContactView } from "@/components/views/ContactView";
import { HomeView } from "@/components/views/HomeView";
import { PricingView } from "@/components/views/PricingView";
import { ServiceView } from "@/components/views/ServiceView";
import { ServicesIndexView } from "@/components/views/ServicesIndexView";
import { requireAdmin } from "@/lib/admin/auth";
import { getPageDefinition, serviceKeys } from "@/lib/cms/pages";
import { loadAbout, loadBookingPage, loadBookingServices, loadContact, loadEmailPreview, loadHome, loadPricing, loadService, loadServiceDirectory } from "@/lib/cms/source";

export const dynamic = "force-dynamic";
export const metadata = { title: "Esikatselu", robots: { index: false, follow: false } };

/** Draft preview: the real page layout with this page's unpublished draft. Admin only. */
export default async function PreviewPage({ params }: PageProps<"/admin/esikatselu/[key]">) {
  await requireAdmin();
  const { key } = await params;
  const def = getPageDefinition(key);
  if (!def) notFound();
  const mode = { previewKey: key };
  const banner = (
    <div role="status" className="sticky top-0 z-50 flex flex-wrap items-center justify-center gap-3 bg-rose px-4 py-2 text-center text-sm font-semibold text-white">
      Esikatselu: {def.label} – luonnos, ei vielä julkaistu.
      <a href={`/admin/sisalto/${key}`} className="underline">
        Takaisin muokkaukseen
      </a>
    </div>
  );

  if (key === "sahkopostit") {
    const mails = await loadEmailPreview(mode);
    return (
      <>
        {banner}
        <div className="container-site space-y-12 py-10">
          <p className="max-w-2xl text-ink-soft">Esimerkkiviestit keksityillä varaustiedoilla. Oikeissa viesteissä ovat asiakkaan omat tiedot.</p>
          {mails.map((m) => (
            <section key={m.label} className="space-y-3">
              <h2 className="text-xl font-semibold">{m.label}</h2>
              <p className="text-sm text-ink-soft">Aihe: {m.subject}</p>
              <iframe title={m.label} srcDoc={m.html} sandbox="" className="h-[44rem] w-full max-w-3xl rounded-2xl border border-line bg-white" />
            </section>
          ))}
        </div>
      </>
    );
  }

  let body: React.ReactNode;
  if (key === "etusivu" || key === "asetukset") body = <HomeView data={await loadHome(mode)} />;
  else if (serviceKeys.includes(key)) body = <ServiceView data={await loadService(key, mode)} />;
  else if (key === "palvelut") body = <ServicesIndexView data={await loadServiceDirectory(mode)} />;
  else if (key === "ajanvaraus") body = <BookingView data={await loadBookingPage(mode)} services={await loadBookingServices()} />;
  else if (key === "hinnasto") body = <PricingView data={await loadPricing(mode)} />;
  else if (key === "uradynamo") body = <AboutView data={await loadAbout(mode)} />;
  else if (key === "yhteystiedot") body = <ContactView data={await loadContact(mode)} />;
  else notFound();

  return (
    <>
      {banner}
      <SiteChrome mode={mode}>{body}</SiteChrome>
    </>
  );
}
