import { contactEmail, bookingNotificationEmail, emailConfigured, first, OWNER_RECIPIENT, query, randomToken, type CloudflareEnv } from './types';
import { resendApiUrl } from './security';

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
    const recipient = job.recipient === OWNER_RECIPIENT
      ? job.event_type === 'admin-login' ? env.ADMIN_EMAIL
        : job.event_type === 'contact' ? contactEmail(env) : bookingNotificationEmail(env)
      : job.recipient;
    const message = JSON.parse(job.payload) as { subject: string; text: string; html: string; replyTo?: string;
      attachments?:{filename:string;content:string;content_type:string}[] };
    const response = await transport(resendApiUrl(env), {
      method: 'POST', headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json',
        'Idempotency-Key': `${job.event_type}/${job.entity_id}` },
      body: JSON.stringify({ from: env.EMAIL_FROM,to: [recipient],subject: message.subject,text: message.text,
        html: message.html,reply_to: job.recipient !== OWNER_RECIPIENT && job.event_type !== 'admin-login' ? contactEmail(env) : message.replyTo,attachments:message.attachments }), signal: AbortSignal.timeout(10_000),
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
