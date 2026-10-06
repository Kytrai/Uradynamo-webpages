import { timingSafeEqual } from "node:crypto";
import { processOutbox } from "@/lib/booking/outbox";
import { cleanupPendingVideos } from "@/lib/cms/videos";
import { getDb } from "@/lib/db";
import { env } from "@/lib/env";
import { json } from "@/lib/http";
import { errorInfo, logEvent } from "@/lib/log";

export const dynamic = "force-dynamic";

function authorized(request: Request): boolean {
  if (!env.cronSecret) return false;
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${env.cronSecret}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/**
 * GET /api/cron/outbox — retries due emails. Called by a scheduled job (for
 * example Supabase pg_cron; see docs/BOOKING.md). Requires CRON_SECRET.
 * Also removes video uploads that were started but never completed.
 */
export async function GET(request: Request) {
  if (!authorized(request)) return json({ error: "unauthorized" }, 401);
  const sql = getDb();
  if (!sql) return json({ error: "unavailable" }, 503);
  try {
    const result = await processOutbox(sql, { limit: 50 });
    logEvent("info", "email.outbox_run", result);
    const abandonedVideos = await cleanupPendingVideos(sql).catch((error) => {
      logEvent("error", "cms.video_cleanup_error", errorInfo(error));
      return 0;
    });
    return json({ ...result, abandonedVideos });
  } catch (error) {
    logEvent("error", "email.outbox_error", errorInfo(error));
    return json({ error: "server_error" }, 500);
  }
}
