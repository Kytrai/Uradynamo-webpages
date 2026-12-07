import "server-only";
import { cloudflareEnv } from "@/lib/cloudflare/context";
import { loadContent } from "@/lib/cloudflare/content";
import { bookableServices, bookableServiceOptions } from "@/lib/cloudflare/booking";
import { emailConfigured } from "@/lib/cloudflare/types";
import type { BookingServiceOption } from "@/components/booking/BookingFlow";
import { serviceAreas } from "@/content/services";
import { getPageDefinition } from "./pages";
import { getPublished, imageResolver, videoResolver, type ImageResolver } from "./public";
import type { AboutContent, ContactContent, HomeContent, ServiceContent, ServicesIndexContent, SettingsContent } from "./pages";
import { toPricingData, type PricingContent } from "./pricing";
import { bookingFlowTexts, type BookingPageContent } from "./booking-page";
import type { EmailContent } from "./emails";
import { bookingCancellationEmail, bookingConfirmationEmail, bookingGroupConfirmationEmail, bookingReminderEmail } from "@/lib/email/templates";

/**
 * Where page content comes from: the published version (public site) or, for
 * one page, the current draft (admin preview).
 */
export type ContentMode = { previewKey?: string };

async function load<T>(key: string, mode: ContentMode): Promise<T> {
  if (mode.previewKey === key) {
    const cf = cloudflareEnv();
    if (cf) return (await loadContent(cf.DB,key,true)).content as T;
  }
  return getPublished(key as never) as Promise<T>;
}

export type ServiceArea = { slug: string; href: string; content: ServiceContent };

/**
 * Site settings for the header/footer. Falls back to defaults if the database
 * is unreachable, so dynamic pages (booking, contact) still render and can
 * show their own clear status instead of an error page.
 */
export async function loadSettings(mode: ContentMode = {}): Promise<SettingsContent> {
  try {
    return await load<SettingsContent>("asetukset", mode);
  } catch {
    return structuredClone(getPageDefinition("asetukset")!.defaults) as SettingsContent;
  }
}

export async function loadHome(mode: ContentMode = {}) {
  const [home, about, ...services] = await Promise.all([
    load<HomeContent>("etusivu", mode),
    load<AboutContent>("uradynamo", mode),
    ...serviceAreas.map((a) => load<ServiceContent>(a.slug, mode)),
  ]);
  const areas: ServiceArea[] = serviceAreas.map((a, i) => ({ slug: a.slug, href: a.href, content: services[i] }));
  const [img, vid] = await Promise.all([imageResolver(), videoResolver()]);
  return { home, about, areas, img, vid };
}

/**
 * Booking services that can be booked right now, for the "Varaa aika" links
 * next to individual services. Empty without bindings or if the check fails:
 * the link is a convenience, the booking API enforces the rule itself.
 */
async function bookableSlugs(): Promise<Set<string>> {
  const cf = cloudflareEnv();
  if (!cf) return new Set();
  try {
    return new Set((await bookableServices(cf.DB)).map((s) => s.slug));
  } catch {
    return new Set();
  }
}

/**
 * Booking page texts. Falls back to the defaults if the database is
 * unreachable, so the page can still show its own "not available" state.
 */
export async function loadBookingPage(mode: ContentMode = {}) {
  let page: BookingPageContent;
  try {
    page = await load<BookingPageContent>("ajanvaraus", mode);
  } catch {
    page = structuredClone(getPageDefinition("ajanvaraus")!.defaults) as BookingPageContent;
  }
  const img = await imageResolver().catch(() => undefined);
  return { page, texts: bookingFlowTexts(page), img };
}

/** Services offered on /ajanvaraus, or null when online booking is unavailable. */
export async function loadBookingServices(): Promise<BookingServiceOption[] | null> {
  const cf = cloudflareEnv();
  // Closed until email works: see the public booking gate in cloudflare/api.ts.
  if (!cf || !emailConfigured(cf)) return null;
  try {
    // The same list the booking API accepts: services marked Tulossa or
    // Piilotettu on their service page are not offered for booking.
    return (await bookableServiceOptions(cf.DB)).map((s) => ({ slug: s.slug, name: s.name, description: s.description, duration: s.duration_minutes, methods: s.methods }));
  } catch {
    return null;
  }
}

/** The price list (/hinnasto), also used for the price boxes on service pages. */
export async function loadPricing(mode: ContentMode = {}) {
  const [content, img] = await Promise.all([load<PricingContent>("hinnasto", mode), imageResolver()]);
  return { pricing: toPricingData(content), img };
}

export async function loadService(slug: string, mode: ContentMode = {}) {
  const [contents, bookable, { pricing }, directory] = await Promise.all([
    Promise.all(serviceAreas.map((a) => load<ServiceContent>(a.slug, mode))),
    bookableSlugs(),
    loadPricing(mode),
    load<ServicesIndexContent>("palvelut", mode),
  ]);
  const index = serviceAreas.findIndex((a) => a.slug === slug);
  const content = contents[index];
  const others = serviceAreas
    .map((a, i) => ({ slug: a.slug, href: a.href, title: contents[i].title }))
    .filter((o) => o.slug !== slug);
  const [img, vid] = await Promise.all([imageResolver(), videoResolver()]);
  const shared = directory.servicePages;
  const labels = { book: shared.bookLabel || "Varaa aika", others: shared.othersHeading || "Muut palvelut" };
  return { area: serviceAreas[index], content, others, bookable, pricing, labels, img: img as ImageResolver, vid };
}

/** The services directory (/palvelut): every service area with its services. */
export async function loadServiceDirectory(mode: ContentMode = {}) {
  const [page, ...services] = await Promise.all([
    load<ServicesIndexContent>("palvelut", mode),
    ...serviceAreas.map((a) => load<ServiceContent>(a.slug, mode)),
  ]);
  const areas: ServiceArea[] = serviceAreas.map((a, i) => ({ slug: a.slug, href: a.href, content: services[i] }));
  return { page, areas, img: await imageResolver() };
}

export async function loadAbout(mode: ContentMode = {}) {
  const [about, home] = await Promise.all([load<AboutContent>("uradynamo", mode), load<HomeContent>("etusivu", mode)]);
  const [img, vid] = await Promise.all([imageResolver(), videoResolver()]);
  return { about, home, img, vid };
}

/** The contact form keeps working during a database outage (it only sends email). */
export async function loadContact(mode: ContentMode = {}) {
  const [contact, settings] = await Promise.all([
    load<ContactContent>("yhteystiedot", mode).catch(
      () => structuredClone(getPageDefinition("yhteystiedot")!.defaults) as ContactContent,
    ),
    loadSettings(mode),
  ]);
  return { contact, settings };
}

/** Sample customer emails with the given texts, for the admin preview. */
export async function loadEmailPreview(mode: ContentMode = {}) {
  const content = await load<EmailContent>("sahkopostit", mode);
  const siteUrl = "https://uradynamo.fi";
  const sample = {
    bookingId: "esimerkki",
    serviceName: "Fysioterapia",
    date: "2027-03-08",
    startTime: "10:00",
    endTime: "11:00",
    name: "Maija Meikäläinen",
    email: "maija@example.com",
    siteUrl,
    meetingMethod: "Teams",
    meetingMethodDetails: "Kokouslinkki lähetetään erikseen.",
  };
  return [
    { label: "Varausvahvistus", mail: bookingConfirmationEmail(sample, content) },
    {
      label: "Varausvahvistus, useampi aika",
      mail: bookingGroupConfirmationEmail(
        {
          ...sample,
          groupId: "esimerkki",
          occurrences: [
            { date: "2027-03-08", startTime: "10:00", endTime: "11:00" },
            { date: "2027-03-15", startTime: "10:00", endTime: "11:00" },
          ],
        },
        content,
      ),
    },
    { label: "Peruutusilmoitus", mail: bookingCancellationEmail({ ...sample, cancelReason: "Esimerkki lisätiedosta." }, content) },
    { label: "Muistutusviesti", mail: bookingReminderEmail(sample, content) },
  ].map(({ label, mail }) => ({ label, subject: mail.subject, html: mail.html }));
}
