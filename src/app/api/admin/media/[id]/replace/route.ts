import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdminRequest } from "@/lib/admin/auth";
import { MEDIA_LIMITS, MediaError, mediaErrorMessages, replaceMediaFile } from "@/lib/cms/media";
import { getDb } from "@/lib/db";
import { json } from "@/lib/http";
import { errorInfo, logEvent } from "@/lib/log";

export const dynamic = "force-dynamic";

/** POST /api/admin/media/:id/replace — new file for an existing image, everywhere it is used. */
export async function POST(request: Request, ctx: RouteContext<"/api/admin/media/[id]/replace">) {
  const admin = await requireAdminRequest(request);
  if (admin instanceof Response) return admin;
  const { id } = await ctx.params;
  if (!z.uuid().safeParse(id).success) return json({ error: "invalid_id" }, 400);
  if (Number(request.headers.get("content-length") ?? 0) > MEDIA_LIMITS.maxUploadBytes + 64 * 1024) {
    return json({ error: "too_large", message: mediaErrorMessages.too_large }, 413);
  }
  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) return json({ error: "invalid_request", message: "Valitse kuva." }, 400);
  try {
    const item = await replaceMediaFile(getDb()!, id, { bytes: new Uint8Array(await file.arrayBuffer()), name: file.name });
    logEvent("info", "cms.media_replaced", { mediaId: id, userId: admin.userId });
    revalidatePath("/", "layout");
    return json({ item });
  } catch (error) {
    if (error instanceof MediaError) {
      return json({ error: error.code, message: mediaErrorMessages[error.code] }, error.code === "not_found" ? 404 : 422);
    }
    logEvent("error", "cms.media_replace_error", errorInfo(error));
    return json({ error: "server_error", message: "Kuvan vaihto epäonnistui." }, 500);
  }
}
