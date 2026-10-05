import { findBookingByIdempotencyKey } from "@/lib/booking/repository";
import { getDb } from "@/lib/db";
import { json } from "@/lib/http";
import { errorInfo, logEvent } from "@/lib/log";
import { clientIp, rateLimit } from "@/lib/security/rate-limit";
import { idempotencyKeySchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

/**
 * GET /api/booking/status?key=<idempotency key>
 * Lets the browser find out whether a request whose response was lost (network
 * drop, timeout, page reload) created a booking. The key is a random UUID known
 * only to that browser; the response contains no personal data.
 */
export async function GET(request: Request) {
  const sql = getDb();
  if (!sql) return json({ error: "unavailable" }, 503);
  if (!(await rateLimit("bookingStatus", clientIp(request.headers), { persistent: false }))) {
    return json({ error: "rate_limited" }, 429);
  }
  const key = idempotencyKeySchema.safeParse(new URL(request.url).searchParams.get("key"));
  if (!key.success) return json({ error: "invalid_key" }, 400);
  try {
    const booking = await findBookingByIdempotencyKey(sql, key.data);
    if (!booking) return json({ status: "not_found" });
    return json({
      status: booking.status,
      booking: {
        id: booking.id,
        service: booking.serviceName,
        date: booking.date,
        startTime: booking.startTime,
        endTime: booking.endTime,
        status: booking.status,
      },
    });
  } catch (error) {
    logEvent("error", "booking.status_error", errorInfo(error));
    return json({ error: "unavailable" }, 503);
  }
}
