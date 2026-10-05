import "server-only";
import type postgres from "postgres";
import { env } from "@/lib/env";
import { sendEmail } from "@/lib/email/send";
import {
  bookingCancellationEmail,
  bookingConfirmationEmail,
  bookingNotificationEmail,
  type BookingEmailData,
} from "@/lib/email/templates";
import { errorInfo, logEvent } from "@/lib/log";
import { getSiteUrl } from "@/lib/site-url";
import { recordBookingEvent } from "./repository";

/**
 * Transactional email outbox. Rows are written in the same transaction as the
 * booking; this module delivers them afterwards:
 *   pending → sending (claimed with SKIP LOCKED, lease 2 min) → sent
 *                                         ↘ pending again with backoff → … → failed
 * Resend receives an Idempotency-Key per row, so a retry after an unclear
 * outcome (e.g. timeout) never sends a duplicate. Failed rows are shown in
 * /admin and can be retried from there.
 */

type Kind = "booking_confirmation" | "booking_notification" | "booking_cancellation";

type ClaimedRow = { id: string; bookingId: string; kind: Kind; attempts: number; maxAttempts: number };

/** Minutes to wait after the n-th failed attempt (1-based). */
export function retryDelayMinutes(attempt: number): number {
  const schedule = [1, 5, 15, 60, 180, 360, 720, 1440];
  return schedule[Math.min(Math.max(attempt, 1), schedule.length) - 1];
}

async function claimDue(sql: postgres.Sql, limit: number, bookingId?: string): Promise<ClaimedRow[]> {
  return sql<ClaimedRow[]>`
    update public.email_outbox o
       set status = 'sending',
           attempts = o.attempts + 1,
           locked_until = now() + interval '2 minutes'
     where o.id in (
       select id from public.email_outbox
        where ((status = 'pending' and next_attempt_at <= now())
               or (status = 'sending' and locked_until < now()))
          and (${bookingId ?? null}::uuid is null or booking_id = ${bookingId ?? null}::uuid)
        order by next_attempt_at
        limit ${limit}
        for update skip locked
     )
    returning o.id, o.booking_id as "bookingId", o.kind, o.attempts, o.max_attempts as "maxAttempts"
  `;
}

async function loadEmailData(sql: postgres.Sql, bookingId: string): Promise<BookingEmailData | null> {
  const rows = await sql<(BookingEmailData & { status: string })[]>`
    select b.id as "bookingId", s.name as "serviceName", b.booking_date::text as date,
           to_char(b.start_time, 'HH24:MI') as "startTime", to_char(b.end_time, 'HH24:MI') as "endTime",
           b.customer_name as name, b.customer_email as email, b.customer_phone as phone,
           b.notes, b.status, b.cancel_reason as "cancelReason"
      from public.bookings b join public.services s on s.id = b.service_id
     where b.id = ${bookingId}
  `;
  const row = rows[0];
  if (!row) return null;
  return {
    ...row,
    phone: row.phone ?? undefined,
    notes: row.notes ?? undefined,
    cancelReason: row.cancelReason ?? undefined,
    siteUrl: getSiteUrl(),
  };
}

function buildMessage(kind: Kind, data: BookingEmailData, outboxId: string) {
  const idempotencyKey = `outbox-${outboxId}`;
  if (kind === "booking_confirmation") {
    const m = bookingConfirmationEmail(data);
    return {
      to: [data.email],
      subject: m.subject,
      text: m.text,
      html: m.html,
      replyTo: env.emailReplyTo,
      attachments: [{ filename: "varaus.ics", content: m.ics, contentType: "text/calendar" }],
      idempotencyKey,
    };
  }
  if (kind === "booking_cancellation") {
    const m = bookingCancellationEmail(data);
    return { to: [data.email], subject: m.subject, text: m.text, html: m.html, replyTo: env.emailReplyTo, idempotencyKey };
  }
  const m = bookingNotificationEmail(data);
  return { to: env.emailNotifyTo, subject: m.subject, text: m.text, html: m.html, replyTo: data.email, idempotencyKey };
}

async function deliver(sql: postgres.Sql, row: ClaimedRow): Promise<"sent" | "retry" | "failed"> {
  let error: string;
  try {
    const data = await loadEmailData(sql, row.bookingId);
    if (!data) {
      error = "booking_not_found";
    } else {
      const result = await sendEmail(buildMessage(row.kind, data, row.id));
      if (result.ok) {
        await sql`
          update public.email_outbox
             set status = 'sent', sent_at = now(), locked_until = null, last_error = null,
                 provider_message_id = ${result.id ?? null}
           where id = ${row.id}
        `;
        await recordBookingEvent(sql, { bookingId: row.bookingId, type: "email.sent", detail: { kind: row.kind, attempt: row.attempts } });
        logEvent("info", "email.sent", { outboxId: row.id, bookingId: row.bookingId, kind: row.kind, attempt: row.attempts });
        return "sent";
      }
      error = result.error;
    }
  } catch (e) {
    error = `exception:${(e as Error).name}`;
    logEvent("error", "email.exception", { outboxId: row.id, ...errorInfo(e) });
  }

  const final = row.attempts >= row.maxAttempts;
  await sql`
    update public.email_outbox
       set status = ${final ? "failed" : "pending"},
           locked_until = null,
           last_error = ${error.slice(0, 500)},
           next_attempt_at = now() + make_interval(mins => ${retryDelayMinutes(row.attempts)})
     where id = ${row.id}
  `;
  await recordBookingEvent(sql, {
    bookingId: row.bookingId,
    type: final ? "email.failed" : "email.retry_scheduled",
    detail: { kind: row.kind, attempt: row.attempts, error },
  });
  logEvent(final ? "error" : "warn", final ? "email.failed" : "email.retry_scheduled", {
    outboxId: row.id,
    bookingId: row.bookingId,
    kind: row.kind,
    attempt: row.attempts,
    error,
  });
  return final ? "failed" : "retry";
}

/** Delivers due emails. Safe to run concurrently from several places. */
export async function processOutbox(
  sql: postgres.Sql,
  options: { limit?: number; bookingId?: string } = {},
): Promise<{ sent: number; retry: number; failed: number }> {
  const totals = { sent: 0, retry: 0, failed: 0 };
  const rows = await claimDue(sql, options.limit ?? 20, options.bookingId);
  for (const row of rows) totals[await deliver(sql, row)]++;
  return totals;
}

/** Puts a failed (or pending) email back in the queue immediately. */
export async function retryEmailNow(sql: postgres.Sql, outboxId: string): Promise<boolean> {
  const rows = await sql`
    update public.email_outbox
       set status = 'pending', next_attempt_at = now(), locked_until = null,
           max_attempts = greatest(max_attempts, attempts + 1)
     where id = ${outboxId} and status in ('failed', 'pending')
    returning id
  `;
  return rows.length > 0;
}
