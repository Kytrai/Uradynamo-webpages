import { z } from "zod";
import { requireAdminRequest } from "@/lib/admin/auth";
import { cancelBooking } from "@/lib/admin/booking-admin";
import { processOutbox } from "@/lib/booking/outbox";
import { getDb } from "@/lib/db";
import { json, readJson } from "@/lib/http";
import { logEvent } from "@/lib/log";

export const dynamic = "force-dynamic";

const body = z.object({ reason: z.string().trim().max(200).optional().default(""), notify: z.boolean().optional().default(true) });

/** POST /api/admin/bookings/:id/cancel — admin only, same-origin (used by tooling and verification). */
export async function POST(request: Request, ctx: RouteContext<"/api/admin/bookings/[id]/cancel">) {
  const admin = await requireAdminRequest(request);
  if (admin instanceof Response) return admin;
  const { id } = await ctx.params;
  if (!z.uuid().safeParse(id).success) return json({ error: "invalid_id" }, 400);
  const parsed = body.safeParse((await readJson(request)) ?? {});
  if (!parsed.success) return json({ error: "invalid_request" }, 400);
  const sql = getDb()!;
  const result = await cancelBooking(sql, id, parsed.data.reason, admin.userId, parsed.data.notify);
  if (result !== "ok") return json({ error: result }, result === "not_found" ? 404 : 409);
  logEvent("info", "booking.cancelled", { bookingId: id, via: "api" });
  if (parsed.data.notify) await processOutbox(sql, { bookingId: id }).catch(() => undefined);
  return json({ ok: true });
}
