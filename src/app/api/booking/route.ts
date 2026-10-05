import { after } from "next/server";
import { BookingRequestError, createBooking } from "@/lib/booking/booking-service";
import { getDb } from "@/lib/db";
import { env } from "@/lib/env";
import { sendEmail } from "@/lib/email/send";
import { bookingConfirmationEmail, bookingNotificationEmail, type BookingEmailData } from "@/lib/email/templates";
import { isSameOrigin, json, readJson } from "@/lib/http";
import { clientIp, rateLimit } from "@/lib/security/rate-limit";
import { getSiteUrl } from "@/lib/site-url";
import { antiSpamSchema, bookingSchema, fieldErrors, isLikelyBot } from "@/lib/validation";

/** POST /api/booking → creates a booking and sends confirmation emails. */
export async function POST(request: Request) {
  if (!isSameOrigin(request)) return json({ error: "forbidden" }, 403);

  const sql = getDb();
  if (!sql) return json({ error: "unavailable" }, 503);

  const body = await readJson(request);
  if (!body || typeof body !== "object") return json({ error: "invalid_request" }, 400);

  const spam = antiSpamSchema.safeParse(body);
  if (!spam.success || isLikelyBot(spam.data)) return json({ error: "invalid_request" }, 400);

  const parsed = bookingSchema.safeParse(body);
  if (!parsed.success) {
    return json({ error: "validation", fields: fieldErrors(parsed.error) }, 422);
  }

  if (!(await rateLimit("booking", clientIp(request.headers)))) {
    return json({ error: "rate_limited" }, 429);
  }

  try {
    const { booking, service } = await createBooking(sql, parsed.data);
    const data: BookingEmailData = {
      bookingId: booking.id,
      serviceName: service.name,
      date: booking.date,
      startTime: booking.startTime,
      endTime: booking.endTime,
      name: parsed.data.name,
      email: parsed.data.email,
      phone: parsed.data.phone,
      notes: parsed.data.notes,
      siteUrl: getSiteUrl(),
    };

    // Emails are sent after the response so the customer is not kept waiting;
    // a failed email never undoes a stored booking.
    after(async () => {
      const confirmation = bookingConfirmationEmail(data);
      const notification = bookingNotificationEmail(data);
      const results = await Promise.allSettled([
        sendEmail({
          to: [data.email],
          subject: confirmation.subject,
          text: confirmation.text,
          html: confirmation.html,
          replyTo: env.emailReplyTo,
          attachments: [{ filename: "varaus.ics", content: confirmation.ics, contentType: "text/calendar" }],
        }),
        sendEmail({
          to: env.emailNotifyTo,
          subject: notification.subject,
          text: notification.text,
          html: notification.html,
          replyTo: data.email,
        }),
      ]);
      results.forEach((r, i) => {
        const label = i === 0 ? "customer confirmation" : "internal notification";
        if (r.status === "rejected" || !r.value.ok) {
          console.error(`[booking] ${label} email failed for booking ${booking.id}`);
        }
      });
    });

    return json(
      {
        booking: {
          id: booking.id,
          service: service.name,
          date: booking.date,
          startTime: booking.startTime,
          endTime: booking.endTime,
          status: booking.status,
        },
      },
      201,
    );
  } catch (error) {
    if (error instanceof BookingRequestError) {
      return json({ error: error.code, message: error.message }, error.code === "slot_unavailable" ? 409 : 404);
    }
    console.error("[booking] failed:", (error as Error).message);
    return json({ error: "server_error" }, 500);
  }
}
