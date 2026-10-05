import { readFileSync } from "node:fs";
import type postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { connect, resetData, supabase, supabaseEnabled } from "./helpers";

process.env.SUPABASE_URL = supabase.url;
process.env.SUPABASE_ANON_KEY = supabase.anonKey;
process.env.SUPABASE_SERVICE_ROLE_KEY = supabase.serviceKey;
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;

const admin = { userId: "00000000-0000-4000-8000-000000000001", email: "admin@example.test" };
const mp4 = readFileSync("tests/fixtures/esittely.mp4");

/** Uploads like the browser does: PUT to the signed URL. */
const put = (url: string, body: Uint8Array, type: string) =>
  fetch(url, { method: "PUT", headers: { "Content-Type": type, "x-upsert": "false" }, body: new Uint8Array(body) });

const objectStatus = async (url: string) => (await fetch(url, { method: "HEAD" })).status;

describe.skipIf(!supabaseEnabled)("video uploads (real Supabase Storage)", () => {
  let sql: postgres.Sql;
  let videos: typeof import("@/lib/cms/videos");
  let store: typeof import("@/lib/cms/store");
  let videoResolver: typeof import("@/lib/cms/public").videoResolver;

  beforeAll(async () => {
    sql = connect(undefined, 5);
    videos = await import("@/lib/cms/videos");
    store = await import("@/lib/cms/store");
    ({ videoResolver } = await import("@/lib/cms/public"));
  });
  beforeEach(() => resetData(sql));
  afterAll(() => sql.end());

  it("browser uploads to a one-time URL; the server verifies and publishes it", async () => {
    const start = await videos.startVideoUpload(sql, { name: "../../Esittely video.mp4", size: mp4.length, type: "video/mp4" }, admin.userId);
    expect(start.uploadUrl).toMatch(new RegExp(`^${supabase.url}/storage/v1/object/upload/sign/media/${start.id}\\.mp4\\?token=`));
    expect((await put(start.uploadUrl, mp4, "video/mp4")).status).toBe(200);
    // The one-time URL cannot overwrite the file afterwards.
    expect((await put(start.uploadUrl, Buffer.from("x"), "video/mp4")).status).toBeGreaterThanOrEqual(400);

    const item = await videos.completeVideoUpload(sql, start.id, { width: 480, height: 270, durationSeconds: 2.04 });
    expect(item).toMatchObject({ id: start.id, mimeType: "video/mp4", sizeBytes: mp4.length, width: 480, height: 270, durationSeconds: 2.04 });
    expect(item.originalName).toBe("Esittely video.mp4");
    expect(item.url.endsWith(`/media/${start.id}.mp4`)).toBe(true);
    expect(await objectStatus(item.url)).toBe(200);
    // Completing twice is harmless.
    expect((await videos.completeVideoUpload(sql, start.id, {})).id).toBe(start.id);
    expect((await videos.listVideos(sql)).map((v) => v.id)).toEqual([start.id]);
  });

  it("a fake video is deleted from storage and the database", async () => {
    const fake = Buffer.from("<html><script>alert(1)</script></html>".repeat(20));
    const start = await videos.startVideoUpload(sql, { name: "video.mp4", size: fake.length, type: "video/mp4" }, admin.userId);
    expect((await put(start.uploadUrl, fake, "video/mp4")).status).toBe(200);
    await expect(videos.completeVideoUpload(sql, start.id, {})).rejects.toMatchObject({ code: "invalid_video" });
    expect(await objectStatus(`${supabase.url}/storage/v1/object/public/media/${start.id}.mp4`)).toBe(400);
    expect(await sql`select 1 from public.videos where id = ${start.id}`).toHaveLength(0);
  });

  it("refuses wrong types, oversize files and unfinished uploads", async () => {
    await expect(videos.startVideoUpload(sql, { name: "a.avi", size: 10, type: "video/x-msvideo" }, admin.userId)).rejects.toMatchObject({ code: "unsupported_type" });
    await expect(videos.startVideoUpload(sql, { name: "a.mp4", size: 51 * 1024 * 1024, type: "video/mp4" }, admin.userId)).rejects.toMatchObject({ code: "too_large" });
    const start = await videos.startVideoUpload(sql, { name: "a.mp4", size: 100, type: "video/mp4" }, admin.userId);
    await expect(videos.completeVideoUpload(sql, start.id, {})).rejects.toMatchObject({ code: "upload_missing" });
    expect(await videos.listVideos(sql)).toEqual([]); // pending uploads are never listed
    // A WebM file claimed as MP4 is refused (and removed).
    const webm = readFileSync("tests/fixtures/luento.webm");
    const mismatch = await videos.startVideoUpload(sql, { name: "b.mp4", size: webm.length, type: "video/mp4" }, admin.userId);
    await put(mismatch.uploadUrl, webm, "video/mp4");
    await expect(videos.completeVideoUpload(sql, mismatch.id, {})).rejects.toMatchObject({ code: "unsupported_type" });
  });

  it("abandoned uploads are cleaned up after a day", async () => {
    const start = await videos.startVideoUpload(sql, { name: "a.mp4", size: mp4.length, type: "video/mp4" }, admin.userId);
    await put(start.uploadUrl, mp4, "video/mp4");
    expect(await videos.cleanupPendingVideos(sql)).toBe(0);
    await sql`update public.videos set created_at = now() - interval '2 days' where id = ${start.id}`;
    expect(await videos.cleanupPendingVideos(sql)).toBe(1);
    expect(await objectStatus(`${supabase.url}/storage/v1/object/public/media/${start.id}.mp4`)).toBe(400);
  });

  it("a video used on a page resolves for the site and cannot be deleted until removed", async () => {
    const start = await videos.startVideoUpload(sql, { name: "a.mov", size: mp4.length, type: "video/quicktime" }, admin.userId);
    await put(start.uploadUrl, mp4, "video/quicktime");
    const item = await videos.completeVideoUpload(sql, start.id, {});

    const { draft } = await store.getPageState(sql, "uradynamo");
    const content = draft as { videos: { heading: string; items: { video: string; title: string; poster: string }[] } };
    content.videos.items = [
      { video: `video:${item.id}`, title: "Oma video", poster: "" },
      { video: "youtube:dQw4w9WgXcQ", title: "YouTube", poster: "" },
    ];
    await store.saveDraft(sql, "uradynamo", content, 0, admin, { revision: false });
    await store.publishPage(sql, "uradynamo", admin);

    const vid = await videoResolver(content);
    expect(vid(`video:${item.id}`)).toMatchObject({ src: item.url, type: "video/mp4" }); // MOV served as MP4
    expect(vid("youtube:dQw4w9WgXcQ")).toBeNull();

    expect((await videos.videoUsage(sql)).get(item.id)).toEqual(["UraDynamo"]);
    await expect(videos.deleteVideo(sql, item.id)).rejects.toMatchObject({ code: "in_use" });

    content.videos.items = [];
    await store.saveDraft(sql, "uradynamo", content, 1, admin, { revision: false });
    await store.publishPage(sql, "uradynamo", admin);
    await videos.deleteVideo(sql, item.id);
    expect(await objectStatus(item.url)).toBe(400);
    expect(await videos.listVideos(sql)).toEqual([]);
  });
});
