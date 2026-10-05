import { getActiveServiceBySlug, getAvailability, getBookingWindow } from "@/lib/booking/repository";
import { isValidDateString } from "@/lib/booking/time";
import { getDb } from "@/lib/db";
import { json } from "@/lib/http";
import { errorInfo, logEvent } from "@/lib/log";
import { clientIp, rateLimit } from "@/lib/security/rate-limit";

export const dynamic = "force-dynamic";

/**
 * GET /api/booking/availability?service=<slug>[&from=YYYY-MM-DD&to=YYYY-MM-DD]
 * Bookable days and start times, computed by the database on every request
 * (never cached: availability must always reflect canonical data).
 */
export async function GET(request: Request) {
  const sql = getDb();
  if (!sql) return json({ error: "unavailable" }, 503);

  if (!(await rateLimit("availability", clientIp(request.headers), { persistent: false }))) {
    return json({ error: "rate_limited" }, 429);
  }

  const params = new URL(request.url).searchParams;
  const slug = params.get("service") ?? "";
  if (!/^[a-z0-9-]{1,60}$/.test(slug)) return json({ error: "invalid_service" }, 400);
  const from = params.get("from");
  const to = params.get("to");
  if ((from && !isValidDateString(from)) || (to && !isValidDateString(to))) {
    return json({ error: "invalid_date" }, 400);
  }

  try {
    const service = await getActiveServiceBySlug(sql, slug);
    if (!service) return json({ error: "invalid_service" }, 404);
    const window = await getBookingWindow(sql);
    const days = await getAvailability(sql, service.id, from ?? window.today, to ?? window.lastDate);
    return json({ service: { slug: service.slug, duration: service.duration }, window, days });
  } catch (error) {
    logEvent("error", "availability.error", errorInfo(error));
    return json({ error: "unavailable" }, 503);
  }
}
