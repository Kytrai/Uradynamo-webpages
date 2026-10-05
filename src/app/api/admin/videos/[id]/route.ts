import { z } from "zod";
import { requireAdminRequest } from "@/lib/admin/auth";
import { VideoError, deleteVideo, videoErrorMessages } from "@/lib/cms/videos";
import { getDb } from "@/lib/db";
import { json } from "@/lib/http";

export const dynamic = "force-dynamic";

/** DELETE /api/admin/videos/:id — only when the video is not used on any page (admin only). */
export async function DELETE(request: Request, ctx: RouteContext<"/api/admin/videos/[id]">) {
  const admin = await requireAdminRequest(request);
  if (admin instanceof Response) return admin;
  const { id } = await ctx.params;
  if (!z.uuid().safeParse(id).success) return json({ error: "invalid_id" }, 400);
  try {
    await deleteVideo(getDb()!, id);
    return json({ ok: true });
  } catch (error) {
    if (error instanceof VideoError) {
      return json({ error: error.code, message: videoErrorMessages[error.code] }, error.code === "not_found" ? 404 : 409);
    }
    throw error;
  }
}
