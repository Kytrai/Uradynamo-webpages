import { z } from "zod";
import { requireAdminRequest } from "@/lib/admin/auth";
import { VideoError, completeVideoUpload, videoErrorMessages } from "@/lib/cms/videos";
import { getDb } from "@/lib/db";
import { json, readJson } from "@/lib/http";
import { errorInfo, logEvent } from "@/lib/log";

export const dynamic = "force-dynamic";

const meta = z.object({
  width: z.number().optional(),
  height: z.number().optional(),
  durationSeconds: z.number().optional(),
});

/** POST /api/admin/videos/:id/complete — verifies the uploaded file (admin only). */
export async function POST(request: Request, ctx: RouteContext<"/api/admin/videos/[id]/complete">) {
  const admin = await requireAdminRequest(request);
  if (admin instanceof Response) return admin;
  const { id } = await ctx.params;
  if (!z.uuid().safeParse(id).success) return json({ error: "invalid_id" }, 400);
  const parsed = meta.safeParse((await readJson(request)) ?? {});
  if (!parsed.success) return json({ error: "invalid_request" }, 400);
  try {
    const item = await completeVideoUpload(getDb()!, id, parsed.data);
    logEvent("info", "cms.video_uploaded", { videoId: item.id, userId: admin.userId, bytes: item.sizeBytes });
    return json({ item }, 201);
  } catch (error) {
    if (error instanceof VideoError) {
      const status = error.code === "not_found" ? 404 : error.code === "storage_failed" ? 502 : 422;
      return json({ error: error.code, message: videoErrorMessages[error.code] }, status);
    }
    logEvent("error", "cms.video_complete_error", errorInfo(error));
    return json({ error: "server_error", message: videoErrorMessages.storage_failed }, 500);
  }
}
