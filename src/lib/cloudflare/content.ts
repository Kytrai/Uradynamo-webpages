import { contentSchema, withDefaults } from '@/lib/cms/fields';
import { getPageDefinition, pageDefinitions } from '@/lib/cms/pages';
import { sanitizeRichText } from '@/lib/cms/sanitize';
import { ApiError, first, type CloudflareEnv } from './types';
import { publicationConfigured, publicationStatement } from './publication';

export type ContentRow = { key: string; draft: string; published_value: string | null; version: number; updated_at: number };
// Definitions are immutable. Reusing their validators preserves all transforms
// and sanitization while avoiding rebuilding a large Zod tree on every read.
const schemas = new Map(pageDefinitions.map(def => [def.key,contentSchema(def.fields,sanitizeRichText)]));
// Keep only the latest validated public value per known page, not drafts or an
// unbounded history. D1 is still read on every request: publication is immediate.
const published = new Map<string, { raw: string | null; content: Record<string, unknown> }>();
export async function loadContent(db: D1Database, key: string, draft = false) {
  const def = getPageDefinition(key);
  if (!def) throw new ApiError('not_found',404);
  const row = await first<ContentRow>(db,'SELECT * FROM content_entries WHERE key = ?',key);
  const value = (draft ? row?.draft : row?.published_value) || null;
  let content: Record<string, unknown>;
  const previous = draft ? undefined : published.get(key);
  if (previous && previous.raw === value) content = structuredClone(previous.content);
  else {
    content = validateContent(key,value ? JSON.parse(value) : def.defaults);
    if (!draft) published.set(key, { raw: value, content: structuredClone(content) });
  }
  return { content,version:row?.version ?? 0,row };
}
export function validateContent(key: string, value: unknown) {
  const def = getPageDefinition(key);
  if (!def || !value || typeof value !== 'object' || Array.isArray(value)) throw new ApiError('content_invalid',422);
  let schema = schemas.get(key);
  if (!schema) { schema = contentSchema(def.fields,sanitizeRichText); schemas.set(key,schema); }
  const parsed = schema.safeParse(withDefaults(def.defaults,value));
  if (!parsed.success) throw new ApiError('content_invalid',422);
  return parsed.data as Record<string,unknown>;
}
// Pure initialization from public, checked-in defaults, before any invocation.
// This prepares Zod's lazy internals and the sanitizer without reading D1 or
// retaining private drafts. Request inputs still undergo the same validation.
for (const def of pageDefinitions) validateContent(def.key,def.defaults);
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
    ...(publish && publicationConfigured(env) ? [publicationStatement(env,now)] : []),
  ]);
  if (results[0].meta.changes !== 1) throw new ApiError('content_conflict',409);
  return { version: version + 1,content:JSON.parse(content) as Record<string,unknown>,...(publish&&publicationConfigured(env)?{publicationPending:true}:{}) };
}
