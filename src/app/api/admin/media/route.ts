import { requireAdminRequest } from "@/lib/admin/auth";
import { MEDIA_LIMITS, MediaError, listMedia, mediaErrorMessages, uploadMedia } from "@/lib/cms/media";
import { getDb } from "@/lib/db";
import { json } from "@/lib/http";
import { errorInfo, logEvent } from "@/lib/log";

export const dynamic = "force-dynamic";

/** GET /api/admin/media — media library (admin only). */
export async function GET(request: Request) {
  const admin = await requireAdminRequest(request);
  if (admin instanceof Response) return admin;
  return json({ items: await listMedia(getDb()!) });
}

/** POST /api/admin/media — uploads one image (multipart: file, alt). Admin only. */
export async function POST(request: Request) {
  const admin = await requireAdminRequest(request);
  if (admin instanceof Response) return admin;

  const length = Number(request.headers.get("content-length") ?? 0);
  if (length > MEDIA_LIMITS.maxUploadBytes + 64 * 1024) {
    return json({ error: "too_large", message: mediaErrorMessages.too_large }, 413);
  }
  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) return json({ error: "invalid_request", message: "Valitse kuva." }, 400);
  const alt = String(form?.get("alt") ?? "").slice(0, 300);

  try {
    const item = await uploadMedia(getDb()!, { bytes: new Uint8Array(await file.arrayBuffer()), name: file.name }, alt, admin.userId);
    logEvent("info", "cms.media_uploaded", { mediaId: item.id, userId: admin.userId, bytes: item.sizeBytes });
    return json({ item }, 201);
  } catch (error) {
    if (error instanceof MediaError) {
      return json({ error: error.code, message: mediaErrorMessages[error.code] }, error.code === "storage_failed" ? 502 : 422);
    }
    logEvent("error", "cms.media_upload_error", errorInfo(error));
    return json({ error: "server_error", message: "Kuvan tallennus epäonnistui." }, 500);
  }
}
