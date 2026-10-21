import Link from "next/link";
import { connection } from "next/server";
import { BookingFlow, type BookingServiceOption } from "@/components/booking/BookingFlow";
import { buttonClass } from "@/components/ui/ButtonLink";
import { bookingTexts } from "@/content/booking";
import { pageMetadata } from "@/lib/seo";
import { cloudflareEnv } from "@/lib/cloudflare/context";
import { services as d1Services } from "@/lib/cloudflare/booking";
import { emailConfigured } from "@/lib/cloudflare/types";
import { LiveBooking } from '@/components/booking/LiveBooking';

export const metadata = pageMetadata({
  title: bookingTexts.meta.title,
  description: bookingTexts.meta.description,
  path: "/ajanvaraus",
});

async function loadServices(): Promise<BookingServiceOption[] | null> {
  const cf = cloudflareEnv();
  // Closed until email works: see the public booking gate in cloudflare/api.ts.
  if (!cf || !emailConfigured(cf)) return null;
  try { return (await d1Services(cf.DB)).map(s => ({slug:s.slug,name:s.name,description:s.description,duration:s.duration_minutes})); }
  catch { return null; }
}

export default async function BookingPage({ searchParams }: PageProps<"/ajanvaraus">) {
  if(process.env.URADYNAMO_STATIC_PUBLICATION==='1')return <div className="container-site pb-24 pt-10 sm:pt-16 lg:pb-32 lg:pt-20"><header className="max-w-3xl"><p className="eyebrow">Ajanvaraus</p><h1 className="mt-5 text-headline">{bookingTexts.heading}</h1></header><LiveBooking/></div>;
  await connection(); // Always render at request time: services and times are live data.
  const { palvelu } = await searchParams;
  const services = await loadServices();
  const available = Boolean(services && services.length > 0);

  return (
    <div className="container-site pb-24 pt-10 sm:pt-16 lg:pb-32 lg:pt-20">
      <header className="max-w-3xl">
        <p className="eyebrow">Ajanvaraus</p>
        <h1 className="mt-5 text-headline">{bookingTexts.heading}</h1>
        {/* The lead promises an emailed confirmation: only shown when booking works. */}
        {available && <p className="mt-5 text-lead text-ink-soft">{bookingTexts.lead}</p>}
      </header>
      <div className="mt-12 lg:mt-16">
        {services && available ? (
          <BookingFlow services={services} initialService={typeof palvelu === "string" ? palvelu : undefined} />
        ) : (
          <div className="max-w-2xl rounded-[1.5rem] bg-paper-deep p-8 sm:p-10">
            <p className="text-lead">{bookingTexts.unavailable}</p>
            <Link href="/yhteystiedot" className={buttonClass("primary", "mt-8")}>
              Ota yhteyttä
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}
