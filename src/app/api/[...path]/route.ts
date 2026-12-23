import { cloudflareEnv } from "@/lib/cloudflare/context";
import { handleApi } from "@/lib/cloudflare/api";
import { withSlowMode } from "@/lib/slow-mode";

/**
 * `next dev` only. In production worker.ts answers every /api/* request before
 * Next.js runs; here the same D1-backed handler runs against the local
 * Wrangler bindings from initOpenNextCloudflareForDev (next.config.ts).
 */
export const dynamic = "force-dynamic";

async function dispatch(request: Request) {
  const env = cloudflareEnv();
  if (!env?.DB) return Response.json({ error: "unavailable" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  // Slow Mode under `next dev`: the Worker vars, or the shell environment.
  // Never reached in the built Worker (worker.ts answers /api/* first), so the
  // delay is not applied twice.
  const vars = { ...env, ...pickSlowModeVars(process.env) };
  return withSlowMode(request, vars, () => handleApi(request, env));
}

export { dispatch as GET, dispatch as POST, dispatch as PUT, dispatch as PATCH, dispatch as DELETE };

const pickSlowModeVars = (source: NodeJS.ProcessEnv) => Object.fromEntries(
  ["SLOW_MODE_ENABLED", "SLOW_MODE_PROFILE", "SLOW_MODE_MULTIPLIER", "SLOW_MODE_MIN_DELAY_MS", "SLOW_MODE_MAX_DELAY_MS", "SLOW_MODE_SCHEDULE"]
    .filter(key => source[key] !== undefined).map(key => [key, source[key]]));
