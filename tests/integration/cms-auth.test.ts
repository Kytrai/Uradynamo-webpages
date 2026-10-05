import type postgres from "postgres";
import sharp from "sharp";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { connect, enabled, resetData, supabase, supabaseEnabled } from "./helpers";

process.env.SUPABASE_URL = supabase.url;
process.env.SUPABASE_ANON_KEY = supabase.anonKey;
process.env.SUPABASE_SERVICE_ROLE_KEY = supabase.serviceKey;
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;

const admin = { userId: "00000000-0000-4000-8000-000000000001", email: "admin@example.test" };

describe.skipIf(!enabled)("CMS draft / publish", () => {
  let sql: postgres.Sql;
  let store: typeof import("@/lib/cms/store");
  let getPublished: typeof import("@/lib/cms/public").getPublished;

  beforeAll(async () => {
    sql = connect(undefined, 5);
    store = await import("@/lib/cms/store");
    ({ getPublished } = await import("@/lib/cms/public"));
  });
  beforeEach(() => resetData(sql));
  afterAll(() => sql.end());

  it("drafts stay private until published", async () => {
    const state = await store.getPageState(sql, "etusivu");
    expect(state.draftVersion).toBe(0);
    const draft = structuredClone(state.draft) as { hero: { title: string } };
    draft.hero.title = "Uusi otsikko luonnoksessa";
    const saved = await store.saveDraft(sql, "etusivu", draft, 0, admin, { revision: true });
    expect(saved.draftVersion).toBe(1);
    expect((await getPublished("etusivu")).hero.title).not.toBe("Uusi otsikko luonnoksessa");

    await store.publishPage(sql, "etusivu", admin);
    expect((await getPublished("etusivu")).hero.title).toBe("Uusi otsikko luonnoksessa");
    const after = await store.getPageState(sql, "etusivu");
    expect(after.hasUnpublishedChanges).toBe(false);
    const revisions = await store.listRevisions(sql, "etusivu");
    expect(revisions.map((r) => r.action)).toEqual(["publish", "save"]);
    expect(revisions[0].createdByEmail).toBe("admin@example.test");
  });

  it("detects concurrent edits (optimistic locking)", async () => {
    const { draft } = await store.getPageState(sql, "uradynamo");
    await store.saveDraft(sql, "uradynamo", draft, 0, admin, { revision: false });
    await store.saveDraft(sql, "uradynamo", draft, 1, admin, { revision: false });
    await expect(store.saveDraft(sql, "uradynamo", draft, 1, admin, { revision: false })).rejects.toBeInstanceOf(
      store.ContentConflictError,
    );
  });

  it("sanitises rich text and validates fields on save", async () => {
    const { draft } = (await store.getPageState(sql, "etusivu")) as unknown as { draft: { idea: { body: string }; hero: { image: string } } };
    draft.idea.body = `<p onclick="steal()">Hei <script>alert(1)</script><a href="javascript:alert(1)">x</a><img src=x onerror=alert(1)><iframe src="https://evil"></iframe><strong>ok</strong></p>`;
    const { content } = await store.saveDraft(sql, "etusivu", draft, 0, admin, { revision: false });
    const body = (content as typeof draft).idea.body;
    expect(body).toBe("<p>Hei <strong>ok</strong></p>");

    draft.hero.image = "../../etc/passwd";
    await expect(store.saveDraft(sql, "etusivu", draft, 1, admin, { revision: false })).rejects.toBeInstanceOf(
      store.ContentValidationError,
    );
    const settings = (await store.getPageState(sql, "asetukset")).draft as { social: { instagram: string } };
    settings.social.instagram = "javascript:alert(1)";
    await expect(store.saveDraft(sql, "asetukset", settings, 0, admin, { revision: false })).rejects.toBeInstanceOf(
      store.ContentValidationError,
    );
  });

  it("restores an earlier version into the draft", async () => {
    const { draft } = (await store.getPageState(sql, "etusivu")) as unknown as { draft: { areasHeading: string } };
    draft.areasHeading = "Versio 1";
    await store.saveDraft(sql, "etusivu", draft, 0, admin, { revision: true });
    draft.areasHeading = "Versio 2";
    await store.saveDraft(sql, "etusivu", draft, 1, admin, { revision: true });
    const [, v1] = await store.listRevisions(sql, "etusivu");
    await store.restoreRevision(sql, "etusivu", v1.id, admin);
    expect(((await store.getPageState(sql, "etusivu")).draft as { areasHeading: string }).areasHeading).toBe("Versio 1");
  });
});

describe.skipIf(!supabaseEnabled)("media upload (Supabase Storage)", () => {
  let sql: postgres.Sql;
  let media: typeof import("@/lib/cms/media");
  beforeAll(async () => {
    sql = connect(undefined, 5);
    media = await import("@/lib/cms/media");
  });
  beforeEach(() => resetData(sql));
  afterAll(() => sql.end());

  it("re-encodes, strips metadata, stores under a generated name and deletes cleanly", async () => {
    const jpeg = await sharp({ create: { width: 3200, height: 2000, channels: 3, background: "#be8c7e" } })
      .withMetadata({ exif: { IFD0: { Copyright: "secret-gps-test" } } })
      .jpeg()
      .toBuffer();
    const item = await media.uploadMedia(sql, { bytes: jpeg, name: "../../../etc/passwd photo.jpg" }, "Testikuva", admin.userId);
    expect(item.width).toBe(2400);
    expect(item.url).toMatch(/\/storage\/v1\/object\/public\/media\/[0-9a-f-]{36}\.webp$/);
    expect(item.originalName).toBe("passwd photo.jpg");
    const res = await fetch(item.url);
    expect(res.status).toBe(200);
    const stored = Buffer.from(await res.arrayBuffer());
    const meta = await sharp(stored).metadata();
    expect(meta.format).toBe("webp");
    expect(meta.exif).toBeUndefined();
    expect(stored.includes(Buffer.from("secret-gps-test"))).toBe(false);

    await media.deleteMedia(sql, item.id);
    expect((await fetch(item.url)).status).toBeGreaterThanOrEqual(400);
  });

  it("refuses files that are not real images", async () => {
    await expect(media.processImage(Buffer.from("<svg><script>alert(1)</script></svg>"))).rejects.toMatchObject({ code: "unsupported_type" });
    const fakeJpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from("<?php system($_GET['c']); ?>")]);
    await expect(media.processImage(fakeJpeg)).rejects.toMatchObject({ code: "invalid_image" });
    const tiny = await sharp({ create: { width: 50, height: 50, channels: 3, background: "#fff" } }).png().toBuffer();
    await expect(media.processImage(tiny)).rejects.toMatchObject({ code: "too_small" });
    await expect(media.processImage(Buffer.alloc(media.MEDIA_LIMITS.maxUploadBytes + 1))).rejects.toMatchObject({ code: "too_large" });
  });

  it("saves focal point and alt text, and resolves them for the site", async () => {
    const png = await sharp({ create: { width: 800, height: 600, channels: 3, background: "#ddb3a5" } }).png().toBuffer();
    const item = await media.uploadMedia(sql, { bytes: png, name: "rajaus.png" }, "", admin.userId);
    expect([item.focalX, item.focalY]).toEqual([50, 50]);
    await media.updateMediaDetails(sql, item.id, { alt: "  Kuvaus  ", focalX: 130, focalY: 22.4 });
    const updated = await media.getMedia(sql, item.id);
    expect(updated).toMatchObject({ alt: "Kuvaus", focalX: 100, focalY: 22 });
    const resolved = await media.resolveImages(sql, [`media:${item.id}`]);
    expect(resolved.get(`media:${item.id}`)).toMatchObject({ alt: "Kuvaus", position: "100% 22%" });
  });

  it("replacing a file keeps the image id (and every page using it) and removes the old file", async () => {
    const first = await sharp({ create: { width: 900, height: 600, channels: 3, background: "#1a352f" } }).jpeg().toBuffer();
    const second = await sharp({ create: { width: 600, height: 900, channels: 3, background: "#be8c7e" } }).jpeg().toBuffer();
    const item = await media.uploadMedia(sql, { bytes: first, name: "vanha.jpg" }, "Alt säilyy", admin.userId);
    await media.updateMediaDetails(sql, item.id, { focalX: 10, focalY: 10 });
    await sql`insert into public.pages (key, draft, published, published_at) values ('uradynamo', ${sql.json({ expert: { image: `media:${item.id}` } })}, ${sql.json({ expert: { image: `media:${item.id}` } })}, now())`;

    const replaced = await media.replaceMediaFile(sql, item.id, { bytes: second, name: "uusi.jpg" });
    expect(replaced.id).toBe(item.id);
    expect(replaced.url).not.toBe(item.url);
    expect([replaced.width, replaced.height, replaced.alt, replaced.originalName]).toEqual([600, 900, "Alt säilyy", "uusi.jpg"]);
    expect([replaced.focalX, replaced.focalY]).toEqual([50, 50]); // new photo, new focal point
    expect((await fetch(replaced.url)).status).toBe(200);
    expect((await fetch(item.url)).status).toBeGreaterThanOrEqual(400);
    expect((await media.mediaUsage(sql)).get(item.id)).toEqual(["UraDynamo"]);
    await expect(media.replaceMediaFile(sql, crypto.randomUUID(), { bytes: second, name: "x.jpg" })).rejects.toMatchObject({ code: "not_found" });
  });

  it("will not delete an image that is used on a page", async () => {
    const png = await sharp({ create: { width: 400, height: 300, channels: 3, background: "#1a352f" } }).png().toBuffer();
    const item = await media.uploadMedia(sql, { bytes: png, name: "kuva.png" }, "", admin.userId);
    await sql`insert into public.pages (key, draft) values ('etusivu', ${sql.json({ hero: { image: `media:${item.id}` } })})`;
    await expect(media.deleteMedia(sql, item.id)).rejects.toMatchObject({ code: "in_use" });
    expect((await media.mediaUsage(sql)).get(item.id)).toEqual(["Etusivu"]);
  });
});

describe.skipIf(!supabaseEnabled)("admin authentication (Supabase Auth)", () => {
  let sql: postgres.Sql;
  let auth: typeof import("@/lib/admin/supabase-auth");
  let isAdminUser: typeof import("@/lib/admin/auth").isAdminUser;
  const users: Record<string, { email: string; password: string; id?: string }> = {
    admin: { email: `admin-${Date.now()}@example.test`, password: "Yllapitaja-Salasana-1" },
    user: { email: `user-${Date.now()}@example.test`, password: "Tavallinen-Salasana-1" },
  };

  beforeAll(async () => {
    sql = connect(undefined, 3);
    auth = await import("@/lib/admin/supabase-auth");
    ({ isAdminUser } = await import("@/lib/admin/auth"));
    for (const u of Object.values(users)) {
      const res = await fetch(`${supabase.url}/auth/v1/admin/users`, {
        method: "POST",
        headers: { apikey: supabase.serviceKey, Authorization: `Bearer ${supabase.serviceKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({ email: u.email, password: u.password, email_confirm: true }),
      });
      u.id = (await res.json()).id;
    }
    await sql`insert into public.admin_users (user_id, email) values (${users.admin.id!}::uuid, ${users.admin.email})`;
  });
  afterAll(async () => {
    await sql`delete from public.admin_users where email = ${users.admin.email}`;
    await sql.end();
  });

  it("signs in admins, recognises the admin role and rejects others", async () => {
    const a = await auth.signInWithPassword(users.admin.email, users.admin.password);
    expect(a).not.toBeNull();
    expect(await isAdminUser(a!.user.id)).toMatchObject({ email: users.admin.email });

    const u = await auth.signInWithPassword(users.user.email, users.user.password);
    expect(u).not.toBeNull();
    expect(await isAdminUser(u!.user.id)).toBeNull();

    expect(await auth.signInWithPassword(users.admin.email, "väärä-salasana")).toBeNull();
  });

  it("revokes the session on sign-out and refreshes tokens", async () => {
    const a = (await auth.signInWithPassword(users.admin.email, users.admin.password))!;
    expect(await auth.getUser(a.session.accessToken)).toMatchObject({ id: a.user.id });
    const refreshed = await auth.refreshSession(a.session.refreshToken);
    expect(refreshed?.accessToken).toBeTruthy();
    await auth.signOut(refreshed!.accessToken);
    expect(await auth.getUser(refreshed!.accessToken)).toBeNull();
    expect(await auth.refreshSession(refreshed!.refreshToken)).toBeNull();
  });

  it("session cookies round-trip and reject tampering", () => {
    const s = { accessToken: "a.b.c", refreshToken: "r", expiresAt: 123 };
    expect(auth.decodeSession(auth.encodeSession(s))).toEqual(s);
    expect(auth.decodeSession("not-base64-json")).toBeNull();
    expect(auth.decodeSession(Buffer.from('["x",1,2]').toString("base64url"))).toBeNull();
  });
});
