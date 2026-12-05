import { emailDefaults, type EmailContent } from '@/lib/cms/emails';
import { contentSchema, withDefaults } from '@/lib/cms/fields';
import { getPageDefinition } from '@/lib/cms/pages';
import { sanitizeRichText } from '@/lib/cms/sanitize';
import { ApiError, first, type CloudflareEnv } from './types';

export type ContentRow = { key: string; draft: string; published_value: string | null; version: number; updated_at: number };
export async function loadContent(db: D1Database, key: string, draft = false) {
  const def = getPageDefinition(key);
  if (!def) throw new ApiError('not_found',404);
  const row = await first<ContentRow>(db,'SELECT * FROM content_entries WHERE key = ?',key);
  const value = draft ? row?.draft : row?.published_value;
  return { content: validateContent(key,value ? JSON.parse(value) : def.defaults),version:row?.version ?? 0,row };
}
/** Published customer email texts; the defaults if the stored content cannot be read. */
export async function loadEmailContent(db: D1Database): Promise<EmailContent> {
  try { return (await loadContent(db,"sahkopostit")).content as EmailContent; }
  catch { return emailDefaults; }
}
export function validateContent(key: string, value: unknown) {
  const def = getPageDefinition(key);
  if (!def || !value || typeof value !== 'object' || Array.isArray(value)) throw new ApiError('content_invalid',422);
  const parsed = contentSchema(def.fields,sanitizeRichText).safeParse(withDefaults(def.defaults,value));
  if (!parsed.success) throw new ApiError('content_invalid',422);
  return parsed.data as Record<string,unknown>;
}
export async function saveContent(env: CloudflareEnv, key: string, value: unknown, version: number, publish = false, now = Date.now()) {
  if (!Number.isInteger(version) || version < 0) throw new ApiError('content_invalid',422);
  const content = JSON.stringify(validateContent(key,value)), action = publish ? 'publish' : 'save';
  // Optimistic version protection: revision insertion is conditional on our
  // exact new version and payload in the same transactional batch.
  const statement = version === 0
    ? env.DB.prepare(`INSERT INTO content_entries(key,draft,published_value,version,updated_at,updated_by)
      VALUES(?,?,?,1,?,'owner') ON CONFLICT(key) DO NOTHING`).bind(key,content,publish ? content : null,now)
    : env.DB.prepare(`UPDATE content_entries SET draft = ?, published_value = CASE WHEN ? THEN ? ELSE published_value END,
      version = version + 1, updated_at = ?, updated_by = 'owner' WHERE key = ? AND version = ?`)
      .bind(content,publish ? 1 : 0,content,now,key,version);
  const results = await env.DB.batch([
    statement,
    env.DB.prepare(`INSERT INTO content_revisions(key,action,value,created_at,created_by)
      SELECT key,?,draft,?,'owner' FROM content_entries WHERE key = ? AND changes() = 1`)
      .bind(action,now,key),
    env.DB.prepare(`INSERT INTO audit_log(action,entity_id,actor,created_at)
      SELECT ?,?,'owner',? WHERE changes() = 1`).bind(`content.${action}`,key,now),
  ]);
  if (results[0].meta.changes !== 1) throw new ApiError('content_conflict',409);
  return { version: version + 1,content:JSON.parse(content) as Record<string,unknown> };
}
