import { after } from "next/server";
import { BookingRequestError, createBooking, isConnectionError } from "@/lib/booking/booking-service";
import { processOutbox } from "@/lib/booking/outbox";
import { recordBookingEvent } from "@/lib/booking/repository";
import { getDb } from "@/lib/db";
import { isSameOrigin, json, readJson } from "@/lib/http";
import { errorInfo, logEvent } from "@/lib/log";
import { clientIp, rateLimit } from "@/lib/security/rate-limit";
import { antiSpamSchema, bookingSchema, fieldErrors, idempotencyKeySchema, isLikelyBot } from "@/lib/validation";

export const dynamic = "force-dynamic";

const messages = {
  unavailable: "Ajanvaraus ei ole juuri nyt käytettävissä. Yritä hetken kuluttua uudelleen.",
  slot_taken: "Tämä aika varattiin juuri. Valitse toinen aika.",
  slot_not_open: "Tämä aika ei ole enää vapaa. Valitse toinen aika.",
  unknown_service: "Palvelua ei löytynyt. Valitse palvelu uudelleen.",
  idempotency_mismatch: "Varauspyyntö oli ristiriitainen. Lataa sivu ja yritä uudelleen.",
};

/**
 * POST /api/booking — creates a booking.
 * 201 created · 200 same request replayed (idempotency) · 409 slot taken/closed
 * · 422 invalid fields · 429 rate limited · 503 temporarily unavailable.
 * A success response is only ever sent after the database commit.
 */
export async function POST(request: Request) {
  if (!isSameOrigin(request)) return json({ error: "forbidden" }, 403);

  const sql = getDb();
  if (!sql) return json({ error: "unavailable", message: messages.unavailable }, 503);

  const body = await readJson(request);
  if (!body || typeof body !== "object") return json({ error: "invalid_request" }, 400);

  const spam = antiSpamSchema.safeParse(body);
  if (!spam.success || isLikelyBot(spam.data)) return json({ error: "invalid_request" }, 400);

  const key = idempotencyKeySchema.safeParse((body as { idempotencyKey?: unknown }).idempotencyKey);
  if (!key.success) return json({ error: "invalid_request" }, 400);

  const parsed = bookingSchema.safeParse(body);
  if (!parsed.success) {
    return json({ error: "validation", fields: fieldErrors(parsed.error) }, 422);
  }

  if (!(await rateLimit("booking", clientIp(request.headers)))) {
    logEvent("warn", "booking.rate_limited");
    return json({ error: "rate_limited" }, 429);
  }

  try {
    const { booking, replayed } = await createBooking(sql, parsed.data, key.data);
    logEvent("info", replayed ? "booking.idempotent_replay" : "booking.created", { bookingId: booking.id });

    // Deliver the confirmation emails after the response; failures are retried.
    after(async () => {
      try {
        await processOutbox(sql, { bookingId: booking.id });
      } catch (error) {
        logEvent("error", "email.outbox_error", { bookingId: booking.id, ...errorInfo(error) });
      }
    });

    return json(
      {
        replayed,
        booking: {
          id: booking.id,
          service: booking.serviceName,
          date: booking.date,
          startTime: booking.startTime,
          endTime: booking.endTime,
          status: booking.status,
        },
      },
      replayed ? 200 : 201,
    );
  } catch (error) {
    if (error instanceof BookingRequestError) {
      logEvent("warn", `booking.rejected.${error.code}`, { service: parsed.data.service, date: parsed.data.date });
      if (error.code === "slot_taken" || error.code === "slot_not_open") {
        after(() =>
          recordBookingEvent(sql, {
            type: `booking.rejected.${error.code}`,
            actor: "web",
            detail: { service: parsed.data.service, date: parsed.data.date, start: parsed.data.time },
          }).catch(() => undefined),
        );
      }
      const status = error.code === "unknown_service" ? 404 : 409;
      return json({ error: error.code, message: messages[error.code] }, status);
    }
    logEvent("error", isConnectionError(error) ? "booking.db_unavailable" : "booking.error", errorInfo(error));
    return json({ error: "unavailable", message: messages.unavailable }, 503);
  }
}
