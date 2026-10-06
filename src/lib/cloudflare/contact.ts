import { contactSchema, idempotencyKeySchema } from '@/lib/validation';
import { contactNotificationEmail } from '@/lib/email/templates';
import { ApiError, first, sha256, type CloudflareEnv } from './types';
import { enqueueEntity, outboxStatement } from './booking';

export async function createContact(env: CloudflareEnv, raw: unknown, key: string, now = Date.now()) {
  const parsed = contactSchema.safeParse(raw);
  if (!parsed.success || !idempotencyKeySchema.safeParse(key).success) throw new ApiError('validation',422);
  if (!env.ADMIN_EMAIL || !env.EMAIL_FROM) throw new ApiError('unavailable',503);
  const input = parsed.data, hash = await sha256(JSON.stringify(input));
  const existing = () => first<{ id: string; request_hash: string }>(env.DB,'SELECT id,request_hash FROM contact_requests WHERE idempotency_key = ?',key);
  let row = await existing();
  if (row) { if (row.request_hash !== hash) throw new ApiError('idempotency_mismatch',409); return { ok:true }; }
  const id = crypto.randomUUID(), message = contactNotificationEmail(input);
  try {
    await env.DB.batch([
      env.DB.prepare('INSERT INTO contact_requests(id,idempotency_key,request_hash,name,email,phone,message,created_at) VALUES(?,?,?,?,?,?,?,?)')
        .bind(id,key,hash,input.name,input.email,input.phone ?? null,input.message,now),
      outboxStatement(env.DB,'contact','contact',id,env.ADMIN_EMAIL,{...message,replyTo:input.email},now),
    ]);
  } catch {
    row = await existing();
    if (!row) throw new ApiError('unavailable',503);
    if (row.request_hash !== hash) throw new ApiError('idempotency_mismatch',409);
  }
  await enqueueEntity(env,row?.id ?? id);
  return { ok:true };
}
