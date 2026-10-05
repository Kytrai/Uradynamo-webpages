import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdminRequest } from "@/lib/admin/auth";
import { getMedia, updateMediaDetails } from "@/lib/cms/media";
import { getDb } from "@/lib/db";
import { json, readJson } from "@/lib/http";

export const dynamic = "force-dynamic";

const details = z.object({
  alt: z.string().max(300).optional(),
  focalX: z.number().min(0).max(100).optional(),
  focalY: z.number().min(0).max(100).optional(),
});

/** PATCH /api/admin/media/:id — alt text and focal point (admin only). */
export async function PATCH(request: Request, ctx: RouteContext<"/api/admin/media/[id]">) {
  const admin = await requireAdminRequest(request);
  if (admin instanceof Response) return admin;
  const { id } = await ctx.params;
  if (!z.uuid().safeParse(id).success) return json({ error: "invalid_id" }, 400);
  const parsed = details.safeParse(await readJson(request));
  if (!parsed.success) return json({ error: "invalid_request", message: "Tarkista tiedot." }, 400);
  const sql = getDb()!;
  if (!(await getMedia(sql, id))) return json({ error: "not_found", message: "Kuvaa ei löytynyt." }, 404);
  await updateMediaDetails(sql, id, parsed.data);
  revalidatePath("/", "layout"); // alt text / crop of published images changes immediately
  return json({ item: await getMedia(sql, id) });
}
