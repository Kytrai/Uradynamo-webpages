import { z } from "zod";
import { requireAdminRequest } from "@/lib/admin/auth";
import { VideoError, listVideos, startVideoUpload, videoErrorMessages } from "@/lib/cms/videos";
import { getDb } from "@/lib/db";
import { json, readJson } from "@/lib/http";
import { errorInfo, logEvent } from "@/lib/log";

export const dynamic = "force-dynamic";

/** GET /api/admin/videos — uploaded videos (admin only). */
export async function GET(request: Request) {
  const admin = await requireAdminRequest(request);
  if (admin instanceof Response) return admin;
  return json({ items: await listVideos(getDb()!) });
}

const start = z.object({
  name: z.string().max(500),
  size: z.number().int().positive(),
  type: z.string().max(100),
});

/**
 * POST /api/admin/videos — starts an upload: returns a one-time signed URL the
 * browser uploads the file to, then POST /api/admin/videos/:id/complete.
 */
export async function POST(request: Request) {
  const admin = await requireAdminRequest(request);
  if (admin instanceof Response) return admin;
  const parsed = start.safeParse(await readJson(request));
  if (!parsed.success) return json({ error: "invalid_request", message: "Tarkista tiedosto." }, 400);
  try {
    const upload = await startVideoUpload(getDb()!, parsed.data, admin.userId);
    return json(upload, 201);
  } catch (error) {
    if (error instanceof VideoError) {
      return json({ error: error.code, message: videoErrorMessages[error.code] }, error.code === "storage_failed" ? 502 : 422);
    }
    logEvent("error", "cms.video_start_error", errorInfo(error));
    return json({ error: "server_error", message: videoErrorMessages.storage_failed }, 500);
  }
}
