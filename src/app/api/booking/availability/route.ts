import { getAvailability } from "@/lib/booking/booking-service";
import { getActiveServiceBySlug } from "@/lib/booking/repository";
import { getDb } from "@/lib/db";
import { json } from "@/lib/http";
import { clientIp, rateLimit } from "@/lib/security/rate-limit";

/** GET /api/booking/availability?service=<slug> → bookable days and start times. */
export async function GET(request: Request) {
  const sql = getDb();
  if (!sql) return json({ error: "unavailable" }, 503);

  if (!(await rateLimit("availability", clientIp(request.headers), { persistent: false }))) {
    return json({ error: "rate_limited" }, 429);
  }

  const slug = new URL(request.url).searchParams.get("service") ?? "";
  if (!/^[a-z0-9-]{1,60}$/.test(slug)) return json({ error: "invalid_service" }, 400);

  try {
    const service = await getActiveServiceBySlug(sql, slug);
    if (!service) return json({ error: "invalid_service" }, 404);
    const days = await getAvailability(sql, service);
    return json({ service: { slug: service.slug, duration: service.duration }, days });
  } catch (error) {
    console.error("[availability] failed:", (error as Error).message);
    return json({ error: "server_error" }, 500);
  }
}
