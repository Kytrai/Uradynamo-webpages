import { cloudflareEnv } from "@/lib/cloudflare/context";
import { handleApi } from "@/lib/cloudflare/api";

/**
 * `next dev` only. In production worker.ts answers every /api/* request before
 * Next.js runs; here the same D1-backed handler runs against the local
 * Wrangler bindings from initOpenNextCloudflareForDev (next.config.ts).
 */
export const dynamic = "force-dynamic";

async function dispatch(request: Request) {
  const env = cloudflareEnv();
  if (!env?.DB) return Response.json({ error: "unavailable" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  return handleApi(request, env);
}

export { dispatch as GET, dispatch as POST, dispatch as PUT, dispatch as PATCH, dispatch as DELETE };
