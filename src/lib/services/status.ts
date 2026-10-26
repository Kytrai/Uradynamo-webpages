/**
 * Service status: the single rule set that decides how a service is shown on
 * the site and whether it can be booked. Pure functions, shared by the public
 * pages, the admin panel and the booking API (server-side gate).
 *
 *   available  shown normally; bookable when linked to an active booking service
 *   coming     shown with a "Tulossa …" badge; never bookable
 *   hidden     not shown anywhere on the site; never bookable
 */

export const SERVICE_STATUSES = [
  { value: "available", label: "Saatavilla" },
  { value: "coming", label: "Tulossa" },
  { value: "hidden", label: "Piilotettu" },
] as const;

export type ServiceStatus = (typeof SERVICE_STATUSES)[number]["value"];

/**
 * Booking services (D1 `services.slug`) a service on the site can link to.
 * The list is fixed: booking services are created by database migrations, the
 * owner only edits their names, durations and whether they are bookable.
 */
export const BOOKING_LINKS = [
  { value: "", label: "Ei ajanvarausta (yhteydenotto)" },
  { value: "tutustumiskeskustelu", label: "Tutustumiskeskustelu" },
  { value: "uraohjaus", label: "Uraohjaus" },
  { value: "opinto-ohjaus", label: "Uraohjaus opintojen tueksi" },
  { value: "erityinen-tuki", label: "Erityinen tuki" },
  { value: "fysioterapia", label: "Fysioterapia" },
  { value: "hieronta", label: "Hieronta" },
  { value: "urheiluhieronta", label: "Urheiluhieronta" },
  { value: "personal-training", label: "Yksilövalmennus" },
] as const;

export type BookingLink = (typeof BOOKING_LINKS)[number]["value"];

export type ServiceItemState = { title: string; status: string; availableFrom: string; booking: string };

export const isListed = (item: Pick<ServiceItemState, "status">) => item.status !== "hidden";
export const isAvailable = (item: Pick<ServiceItemState, "status">) => item.status === "available";

/** Badge text for a service that is not yet available, e.g. "Tulossa keväällä 2027". */
export function comingLabel(item: Pick<ServiceItemState, "status" | "availableFrom">): string | null {
  if (item.status !== "coming") return null;
  const when = item.availableFrom.trim();
  return when ? `Tulossa ${when}` : "Tulossa pian";
}

/**
 * Booking services that must stay closed because a published service linking
 * to them is "coming" or "hidden". A booking service linked from several
 * places stays closed while any of them is unreleased: opening booking is a
 * deliberate step (status → Saatavilla everywhere it is offered).
 */
export function unreleasedBookingSlugs(items: Iterable<Pick<ServiceItemState, "status" | "booking">>): Set<string> {
  const blocked = new Set<string>();
  for (const item of items) if (item.booking && !isAvailable(item)) blocked.add(item.booking);
  return blocked;
}

/**
 * Status and booking link of each service in a service page's stored content.
 * Published content was validated when it was saved; a value missing from
 * content saved before these fields existed means "available", no booking link.
 */
export function bookingStatesOf(content: unknown): Pick<ServiceItemState, "status" | "booking">[] {
  const items = content && typeof content === "object" ? (content as { items?: unknown }).items : undefined;
  if (!Array.isArray(items)) return [];
  return items.map((raw) => {
    const item = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
    return {
      status: typeof item.status === "string" && item.status ? item.status : "available",
      booking: typeof item.booking === "string" ? item.booking : "",
    };
  });
}

/**
 * Whether a booking service can be booked: it must be switched on for booking
 * (D1 `active`) and not held back by an unreleased service on the site.
 */
export function isBookable(service: { slug: string; active: number | boolean }, unreleased: Set<string>): boolean {
  return !!service.active && !unreleased.has(service.slug);
}

/** Stable in-page anchor for a service, e.g. "Erityinen tuki" → "palvelu-erityinen-tuki". */
export function serviceAnchor(title: string): string {
  const slug = title
    .toLowerCase()
    .replace(/[äå]/g, "a")
    .replace(/ö/g, "o")
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return `palvelu-${slug || "x"}`;
}
