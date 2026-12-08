import { emailConfigured, first, OWNER_RECIPIENT, query, randomToken, type CloudflareEnv } from './types';
import { resendApiUrl } from './security';
import { bookingReminderEmail } from '@/lib/email/templates';
import { meetingInstructions, type MeetingMethodKind } from '@/lib/booking/meeting';
import { loadEmailContent } from './content';

type Job = { id: string; event_type: string; entity_id: string; recipient: string; payload: string;
  attempts: number; first_attempt_at: number; created_at: number };
const RETRY_WINDOW = 23 * 60 * 60 * 1000;

export async function deliverOutbox(env: CloudflareEnv, id: string, now = Date.now(), transport: typeof fetch = fetch) {
  // Without email configuration the job stays pending, untouched: no attempt is
  // counted and the 23h idempotency window has not started, so it is delivered
  // normally once Resend is configured.
  if (!emailConfigured(env)) return;
  const lease = randomToken();
  const job = await first<Job>(env.DB, `UPDATE email_outbox SET status = 'sending', attempts = attempts + 1,
    lease_token = ?, lease_until = ?, first_attempt_at = COALESCE(first_attempt_at, ?)
    WHERE id = ? AND ((status = 'pending' AND next_attempt_at <= ?) OR (status = 'sending' AND lease_until <= ?)) RETURNING *`,
    lease,now + 120_000,now,id,now,now);
  if (!job) return;
  if (job.event_type === 'admin-login') {
    const link = await first<{expires_at:number;used_at:number|null}>(env.DB,'SELECT expires_at,used_at FROM admin_magic_links WHERE id = ?',job.entity_id);
    if (!link || link.used_at || link.expires_at <= now) {
      await env.DB.prepare("UPDATE email_outbox SET status = 'failed',payload = '{}',last_error = 'login_link_expired',lease_token = NULL,lease_until = NULL WHERE id = ? AND lease_token = ?").bind(id,lease).run();
      return;
    }
  }
  // Resend only retains idempotency keys for 24h. An ambiguous delivery must
  // never be automatically retried beyond that window.
  if (now - job.first_attempt_at >= RETRY_WINDOW) {
    await env.DB.prepare(`UPDATE email_outbox SET status = 'uncertain', last_error = 'provider_idempotency_window_expired',
      lease_token = NULL, lease_until = NULL WHERE id = ? AND lease_token = ?`).bind(id,lease).run();
    return;
  }
  let error = 'resend_network', permanent = false;
  try {
    const recipient = job.recipient === OWNER_RECIPIENT ? env.ADMIN_EMAIL : job.recipient;
    const message = JSON.parse(job.payload) as { subject: string; text: string; html: string; replyTo?: string;
      attachments?:{filename:string;content:string;content_type:string}[] };
    const response = await transport(resendApiUrl(env), {
      method: 'POST', headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json',
        'Idempotency-Key': `${job.event_type}/${job.entity_id}` },
      body: JSON.stringify({ from: env.EMAIL_FROM,to: [recipient],subject: message.subject,text: message.text,
        html: message.html,reply_to: message.replyTo,attachments:message.attachments }), signal: AbortSignal.timeout(10_000),
    });
    if (response.ok) {
      const result = await response.json() as { id?: string };
      if (!result.id) throw new Error('invalid_provider_response');
      await env.DB.prepare(`UPDATE email_outbox SET status = 'sent', provider_message_id = ?, sent_at = ?,
        payload = CASE WHEN event_type = 'admin-login' THEN '{}' ELSE payload END,
        last_error = NULL, lease_token = NULL, lease_until = NULL WHERE id = ? AND lease_token = ?`)
        .bind(result.id,now,id,lease).run();
      return;
    }
    error = `resend_http_${response.status}`;
    permanent = response.status >= 400 && response.status < 500 && ![408,425,429].includes(response.status);
  } catch { /* Never persist provider bodies, exceptions, tokens or customer PII. */ }
  const delay = Math.min(60 * 60_000,60_000 * 2 ** Math.min(job.attempts - 1,6));
  await env.DB.prepare(`UPDATE email_outbox SET status = ?, last_error = ?, next_attempt_at = ?,
    lease_token = NULL, lease_until = NULL WHERE id = ? AND lease_token = ?`)
    .bind(permanent || job.attempts >= 10 ? 'failed' : 'pending',error,now + delay,id,lease).run();
}

type ReminderRow = {
  id: string; service_name: string; booking_date: string; start_time: string; end_time: string;
  customer_name: string; customer_email: string; customer_phone: string | null; notes: string | null;
  method_name: string | null; method_kind: MeetingMethodKind | null; method_details: string | null;
  location: string | null; link: string | null; caller: "us" | "customer" | null;
};

/**
 * Queue one reminder per confirmed appointment about a day ahead. Deduplicated
 * on the booking id, so a retry or a late cron run never sends two reminders.
 * Runs in the same scheduled tick as recoverOutbox, which then delivers the
 * new pending rows.
 */
export async function scheduleReminders(env: CloudflareEnv, now = Date.now()) {
  if (!emailConfigured(env)) return 0;
  const rows = await query<ReminderRow>(env.DB, `SELECT b.id, s.name AS service_name, b.booking_date,
      b.start_time, b.end_time, b.customer_name, b.customer_email, b.customer_phone, b.notes,
      m.name AS method_name, m.kind AS method_kind, m.details AS method_details, m.location, m.link, m.caller
    FROM bookings b JOIN services s ON s.id = b.service_id
    LEFT JOIN meeting_methods m ON m.id = b.meeting_method_id
    WHERE b.status = 'confirmed' AND b.starts_at > ? AND b.starts_at <= ?
      AND NOT EXISTS (SELECT 1 FROM email_outbox e WHERE e.entity_id = b.id AND e.event_type = 'booking-reminder')
    ORDER BY b.starts_at LIMIT 50`, now + 23 * 60 * 60_000, now + 25 * 60 * 60_000);
  if (!rows.length) return 0;
  const content = await loadEmailContent(env.DB);
  const statements = rows.map((row) => {
    const method = row.method_name
      ? meetingInstructions({
          id: "", name: row.method_name, kind: row.method_kind ?? "other",
          details: row.method_details ?? "", location: row.location ?? "", link: row.link ?? "",
          caller: row.caller ?? "us",
        }, row.customer_phone ?? undefined)
      : undefined;
    const message = bookingReminderEmail({
      bookingId: row.id, serviceName: row.service_name, date: row.booking_date,
      startTime: row.start_time, endTime: row.end_time, name: row.customer_name,
      email: row.customer_email, phone: row.customer_phone ?? undefined, notes: row.notes ?? undefined,
      siteUrl: env.APP_BASE_URL, meetingMethod: row.method_name ?? undefined, meetingMethodDetails: method,
    }, content);
    return env.DB.prepare(`INSERT INTO email_outbox(id,event_type,entity_type,entity_id,recipient,payload,next_attempt_at,created_at)
      VALUES(?,?,?,?,?,?,?,?)`).bind(crypto.randomUUID(), "booking-reminder", "booking", row.id,
      row.customer_email, JSON.stringify({ ...message, replyTo: env.EMAIL_REPLY_TO }), now, now);
  });
  await env.DB.batch(statements);
  return rows.length;
}

/**
 * Drop a reminder that has not been delivered yet, e.g. when the booking is
 * cancelled: a customer must never get "your appointment is coming" after
 * cancelling it. Reminders already sent are left untouched.
 */
export const cancelReminders = (db: D1Database, bookingId: string) =>
  db.prepare(`DELETE FROM email_outbox
    WHERE event_type = 'booking-reminder' AND entity_id = ? AND status IN ('pending','failed')`)
    .bind(bookingId);

export async function recoverOutbox(env: CloudflareEnv, now = Date.now()) {
  const jobs = !emailConfigured(env) ? [] : await query<{ id: string }>(env.DB, `SELECT id FROM email_outbox
    WHERE (status = 'pending' AND next_attempt_at <= ?) OR (status = 'sending' AND lease_until <= ?)
    ORDER BY next_attempt_at LIMIT 100`,now,now);
  for (const job of jobs) {
    try { await env.EMAIL_QUEUE.send({ outboxId: job.id }); }
    catch { /* next scheduled run retries the durable job */ }
  }
  await env.DB.batch([
    env.DB.prepare('DELETE FROM rate_limits WHERE window_end < ?').bind(now - 86400000),
    env.DB.prepare('DELETE FROM admin_sessions WHERE expires_at < ?').bind(now - 86400000),
  ]);
}
