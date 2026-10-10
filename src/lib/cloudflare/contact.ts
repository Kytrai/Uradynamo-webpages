import { contactSchema, idempotencyKeySchema } from '@/lib/validation';
import { contactNotificationEmail } from '@/lib/email/templates';
import { ApiError, first, OWNER_RECIPIENT, query, sha256, type CloudflareEnv } from './types';
import { enqueueEntity, outboxStatement } from './booking';

export type ContactRow = {
  id: string; name: string; email: string; phone: string | null;
  message: string; created_at: number;
};

/** Latest contact requests for the admin list (read-only, newest first). */
export const listContacts = (db: D1Database, limit = 50) =>
  query<ContactRow>(db, 'SELECT id,name,email,phone,message,created_at FROM contact_requests ORDER BY created_at DESC LIMIT ?',
    Math.min(Math.max(limit, 1), 100));

/** One contact request for the authenticated admin booking handoff. */
export const getContact = (db: D1Database, id: string) =>
  first<ContactRow>(db, 'SELECT id,name,email,phone,message,created_at FROM contact_requests WHERE id = ?', id);

export async function createContact(env: CloudflareEnv, raw: unknown, key: string, now = Date.now()) {
  const parsed = contactSchema.safeParse(raw);
  if (!parsed.success || !idempotencyKeySchema.safeParse(key).success) throw new ApiError('validation',422);
  // Stored durably even without email configuration; the outbox delivers it
  // to the owner once Resend is configured. A valid message is never dropped.
  const input = parsed.data, hash = await sha256(JSON.stringify(input));
  const existing = () => first<{ id: string; request_hash: string }>(env.DB,'SELECT id,request_hash FROM contact_requests WHERE idempotency_key = ?',key);
  let row = await existing();
  if (row) { if (row.request_hash !== hash) throw new ApiError('idempotency_mismatch',409); return { ok:true }; }
  const id = crypto.randomUUID(), message = contactNotificationEmail(input);
  try {
    await env.DB.batch([
      env.DB.prepare('INSERT INTO contact_requests(id,idempotency_key,request_hash,name,email,phone,message,created_at) VALUES(?,?,?,?,?,?,?,?)')
        .bind(id,key,hash,input.name,input.email,input.phone ?? null,input.message,now),
      outboxStatement(env.DB,'contact','contact',id,OWNER_RECIPIENT,{...message,replyTo:input.email},now),
    ]);
  } catch {
    row = await existing();
    if (!row) throw new ApiError('unavailable',503);
    if (row.request_hash !== hash) throw new ApiError('idempotency_mismatch',409);
  }
  await enqueueEntity(env,row?.id ?? id);
  return { ok:true };
}
