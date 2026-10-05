import "server-only";
import type postgres from "postgres";
import type { Admin } from "@/lib/admin/auth";
import { contentSchema, withDefaults } from "./fields";
import { getPageDefinition, type PageDefinition } from "./pages";
import { sanitizeRichText } from "./sanitize";

/**
 * Draft / publish storage for page content.
 *   save    → validates, sanitises, writes the draft (optimistic locking)
 *   publish → copies the draft to `published` (the public site reads only that)
 *   restore → copies an old revision into the draft (publish separately)
 * Every manual save, publish and restore is kept in page_revisions.
 */

export type PageState = {
  draft: Record<string, unknown>;
  published: Record<string, unknown> | null;
  draftVersion: number;
  hasUnpublishedChanges: boolean;
  draftUpdatedAt: string | null;
  publishedAt: string | null;
};

export class ContentConflictError extends Error {
  constructor() {
    super("content_conflict");
  }
}

export class ContentValidationError extends Error {
  constructor(public readonly issues: { path: string; message: string }[]) {
    super("content_invalid");
  }
}

export function validateContent(def: PageDefinition, input: unknown): Record<string, unknown> {
  const merged = withDefaults(def.defaults, input);
  const parsed = contentSchema(def.fields, sanitizeRichText).safeParse(merged);
  if (!parsed.success) {
    throw new ContentValidationError(
      parsed.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
    );
  }
  return parsed.data as Record<string, unknown>;
}

export async function getPageState(sql: postgres.Sql, key: string): Promise<PageState> {
  const def = getPageDefinition(key);
  if (!def) throw new Error(`Unknown page: ${key}`);
  const rows = await sql<
    {
      draft: unknown;
      published: unknown;
      draftVersion: number;
      hasUnpublishedChanges: boolean;
      draftUpdatedAt: Date;
      publishedAt: Date | null;
    }[]
  >`
    select draft, published, draft_version as "draftVersion",
           has_unpublished_changes as "hasUnpublishedChanges",
           draft_updated_at as "draftUpdatedAt", published_at as "publishedAt"
      from public.pages where key = ${key}
  `;
  const row = rows[0];
  if (!row) {
    return {
      draft: structuredClone(def.defaults),
      published: null,
      draftVersion: 0,
      hasUnpublishedChanges: false,
      draftUpdatedAt: null,
      publishedAt: null,
    };
  }
  return {
    draft: withDefaults(def.defaults, row.draft) as Record<string, unknown>,
    published: row.published ? (withDefaults(def.defaults, row.published) as Record<string, unknown>) : null,
    draftVersion: row.draftVersion,
    hasUnpublishedChanges: row.hasUnpublishedChanges,
    draftUpdatedAt: row.draftUpdatedAt.toISOString(),
    publishedAt: row.publishedAt?.toISOString() ?? null,
  };
}

/** Saves the draft. `expectedVersion` must match (0 = page not stored yet). */
export async function saveDraft(
  sql: postgres.Sql,
  key: string,
  input: unknown,
  expectedVersion: number,
  admin: Admin,
  options: { revision: boolean },
): Promise<{ draftVersion: number; content: Record<string, unknown> }> {
  const def = getPageDefinition(key);
  if (!def) throw new Error(`Unknown page: ${key}`);
  const content = validateContent(def, input);

  return sql.begin(async (tx) => {
    let version: number | undefined;
    if (expectedVersion === 0) {
      const rows = await tx<{ v: number }[]>`
        insert into public.pages (key, draft, draft_version, draft_updated_by)
        values (${key}, ${tx.json(content as never)}, 1, ${admin.userId}::uuid)
        on conflict (key) do nothing
        returning draft_version as v
      `;
      version = rows[0]?.v;
    } else {
      const rows = await tx<{ v: number }[]>`
        update public.pages
           set draft = ${tx.json(content as never)}, draft_version = draft_version + 1,
               draft_updated_at = now(), draft_updated_by = ${admin.userId}::uuid
         where key = ${key} and draft_version = ${expectedVersion}
        returning draft_version as v
      `;
      version = rows[0]?.v;
    }
    if (version === undefined) throw new ContentConflictError();
    if (options.revision) {
      await tx`
        insert into public.page_revisions (page_key, action, content, created_by, created_by_email)
        values (${key}, 'save', ${tx.json(content as never)}, ${admin.userId}::uuid, ${admin.email})
      `;
    }
    return { draftVersion: version, content };
  });
}

/** Publishes the current draft (re-validated) as the live content. */
export async function publishPage(sql: postgres.Sql, key: string, admin: Admin): Promise<void> {
  const def = getPageDefinition(key);
  if (!def) throw new Error(`Unknown page: ${key}`);
  await sql.begin(async (tx) => {
    const rows = await tx<{ draft: unknown }[]>`select draft from public.pages where key = ${key} for update`;
    // A page never saved is published from its defaults.
    const content = validateContent(def, rows[0]?.draft ?? def.defaults);
    await tx`
      insert into public.pages (key, draft, published, published_at, published_by, draft_updated_by)
      values (${key}, ${tx.json(content as never)}, ${tx.json(content as never)}, now(), ${admin.userId}::uuid, ${admin.userId}::uuid)
      on conflict (key) do update
        set draft = excluded.draft, published = excluded.published,
            published_at = now(), published_by = excluded.published_by
    `;
    await tx`
      insert into public.page_revisions (page_key, action, content, created_by, created_by_email)
      values (${key}, 'publish', ${tx.json(content as never)}, ${admin.userId}::uuid, ${admin.email})
    `;
  });
}

export type Revision = { id: number; action: "save" | "publish" | "restore"; createdAt: string; createdByEmail: string | null };

export async function listRevisions(sql: postgres.Sql, key: string, limit = 30): Promise<Revision[]> {
  const rows = await sql<(Omit<Revision, "createdAt"> & { createdAt: Date })[]>`
    select id::int, action, created_at as "createdAt", created_by_email as "createdByEmail"
      from public.page_revisions where page_key = ${key}
     order by created_at desc, id desc limit ${limit}
  `;
  return rows.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() }));
}

/** Copies a revision into the draft. Publishing is a separate, deliberate step. */
export async function restoreRevision(sql: postgres.Sql, key: string, revisionId: number, admin: Admin): Promise<void> {
  const def = getPageDefinition(key);
  if (!def) throw new Error(`Unknown page: ${key}`);
  await sql.begin(async (tx) => {
    const [rev] = await tx<{ content: unknown }[]>`
      select content from public.page_revisions where id = ${revisionId} and page_key = ${key}
    `;
    if (!rev) throw new Error("revision_not_found");
    const content = validateContent(def, rev.content);
    await tx`
      insert into public.pages (key, draft, draft_updated_by)
      values (${key}, ${tx.json(content as never)}, ${admin.userId}::uuid)
      on conflict (key) do update
        set draft = excluded.draft, draft_version = public.pages.draft_version + 1,
            draft_updated_at = now(), draft_updated_by = excluded.draft_updated_by
    `;
    await tx`
      insert into public.page_revisions (page_key, action, content, created_by, created_by_email)
      values (${key}, 'restore', ${tx.json(content as never)}, ${admin.userId}::uuid, ${admin.email})
    `;
  });
}

/** Published content of every page, for "where is this image used". */
export async function allStoredContent(sql: postgres.Sql): Promise<{ key: string; draft: unknown; published: unknown }[]> {
  return sql<{ key: string; draft: unknown; published: unknown }[]>`select key, draft, published from public.pages`;
}
