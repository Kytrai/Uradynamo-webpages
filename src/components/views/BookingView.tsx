import Link from "next/link";
import { BookingFlow, type BookingServiceOption } from "@/components/booking/BookingFlow";
import { buttonClass } from "@/components/ui/ButtonLink";
import type { loadBookingPage } from "@/lib/cms/source";

/** /ajanvaraus: texts from the admin page "Ajanvaraus", services and times live from the database. */
export function BookingView({
  data,
  services,
  initialService,
}: {
  data: Awaited<ReturnType<typeof loadBookingPage>>;
  services: BookingServiceOption[] | null;
  initialService?: string;
}) {
  const { page, texts } = data;
  const available = Boolean(services && services.length > 0);
  return (
    <div className="container-site pb-24 pt-10 sm:pt-16 lg:pb-32 lg:pt-20">
      <header className="max-w-3xl">
        {page.eyebrow && <p className="eyebrow">{page.eyebrow}</p>}
        <h1 className="mt-5 text-headline">{page.heading}</h1>
        {/* The lead promises an emailed confirmation: only shown when booking works. */}
        {available && page.lead && <p className="mt-5 text-lead text-ink-soft">{page.lead}</p>}
      </header>
      <div className="mt-12 lg:mt-16">
        {services && available ? (
          <BookingFlow services={services} initialService={initialService} texts={texts} />
        ) : (
          <div className="max-w-2xl rounded-[1.5rem] border border-line bg-card p-8 sm:p-10">
            <p className="text-lead">{texts.unavailable}</p>
            <Link href="/yhteystiedot" className={buttonClass("primary", "mt-8")}>
              {page.messages.unavailableButton || "Ota yhteyttä"}
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}
