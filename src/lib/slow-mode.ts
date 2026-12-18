// Slow Mode: artificial server latency for testing the site under very slow
// conditions (docs/SLOW_MODE.md). A test aid only, never a production setting.
//
// One layer only: worker.ts wraps every request the Worker answers (/api/*,
// /media/* and Next.js pages, RSC navigation and server actions), and the
// `next dev` API route wraps /api/* there. A request passes through exactly
// one of those, so a delay is never added twice.
//
// Production safety: the delay applies only when BOTH the configured site
// (APP_BASE_URL) and the incoming request are on a loopback address, the same
// local-only rule as the Turnstile and email mocks (security.ts). On
// uradynamo.fi, the preview or any workers.dev host it is a no-op, whatever
// the variables say.

export type SlowModeProfileName = 'NORMAL' | 'SLOW' | 'EXTREME';

export interface SlowModeConfig {
  enabled: boolean;
  profile: SlowModeProfileName;
  /** How many times slower a request should feel (1 = unchanged). */
  multiplier: number;
  minDelayMs: number;
  maxDelayMs: number;
}

/** Variables read by Slow Mode (Worker vars, or process.env under `next dev`). */
export interface SlowModeVars {
  APP_BASE_URL?: string;
  SLOW_MODE_ENABLED?: string;
  SLOW_MODE_PROFILE?: string;
  SLOW_MODE_MULTIPLIER?: string;
  SLOW_MODE_MIN_DELAY_MS?: string;
  SLOW_MODE_MAX_DELAY_MS?: string;
}

export const SLOW_MODE_PROFILES: Record<SlowModeProfileName, Omit<SlowModeConfig, 'enabled' | 'profile'>> = {
  NORMAL: { multiplier: 1, minDelayMs: 0, maxDelayMs: 0 },
  SLOW: { multiplier: 3, minDelayMs: 100, maxDelayMs: 4_000 },
  EXTREME: { multiplier: 10, minDelayMs: 200, maxDelayMs: 10_000 },
};

/** Hard ceiling so a typo can never hang a request past test timeouts. */
export const SLOW_MODE_DELAY_CAP_MS = 30_000;
export const SLOW_MODE_HEADER = 'X-Slow-Mode-Delay';

const DISABLED: SlowModeConfig = { enabled: false, profile: 'NORMAL', ...SLOW_MODE_PROFILES.NORMAL };
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

export function isLocalUrl(value: string | undefined): boolean {
  if (!value) return false;
  try { return LOCAL_HOSTS.has(new URL(value).hostname); } catch { return false; }
}

const number = (value: string | undefined, fallback: number, min: number, max: number) => {
  if (value === undefined || value.trim() === '') return fallback;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.min(max, Math.max(min, parsed)) : fallback;
};

/**
 * Resolves the configuration. Explicit SLOW_MODE_* numbers override the
 * profile's. Disabled unless SLOW_MODE_ENABLED is true/1 (or a non-NORMAL
 * SLOW_MODE_PROFILE is set) and APP_BASE_URL is a loopback address.
 */
export function slowModeConfig(vars: SlowModeVars): SlowModeConfig {
  const rawProfile = (vars.SLOW_MODE_PROFILE ?? '').trim().toUpperCase();
  const profileGiven = rawProfile in SLOW_MODE_PROFILES;
  const flag = (vars.SLOW_MODE_ENABLED ?? '').trim().toLowerCase();
  const explicitOff = flag === 'false' || flag === '0';
  const on = flag === 'true' || flag === '1' || (profileGiven && rawProfile !== 'NORMAL' && !explicitOff);
  if (!on || !isLocalUrl(vars.APP_BASE_URL)) return DISABLED;
  // SLOW_MODE_ENABLED=true without a profile means the 10x test profile.
  const profile = (profileGiven ? rawProfile : 'EXTREME') as SlowModeProfileName;
  const base = SLOW_MODE_PROFILES[profile];
  const multiplier = number(vars.SLOW_MODE_MULTIPLIER, base.multiplier, 1, 100);
  const minDelayMs = number(vars.SLOW_MODE_MIN_DELAY_MS, base.minDelayMs, 0, SLOW_MODE_DELAY_CAP_MS);
  const maxDelayMs = Math.max(minDelayMs, number(vars.SLOW_MODE_MAX_DELAY_MS, base.maxDelayMs, 0, SLOW_MODE_DELAY_CAP_MS));
  if (multiplier <= 1 && maxDelayMs === 0) return { ...DISABLED, profile };
  return { enabled: true, profile, multiplier, minDelayMs, maxDelayMs };
}

/**
 * Extra time to wait so a request that took `elapsedMs` takes about
 * `multiplier` times as long: (multiplier - 1) × elapsed, clamped to
 * [minDelayMs, maxDelayMs]. The floor keeps fast local requests (a few ms
 * against local D1) from staying instant.
 */
export function slowModeDelayMs(config: SlowModeConfig, elapsedMs: number): number {
  if (!config.enabled) return 0;
  const scaled = (config.multiplier - 1) * Math.max(0, elapsedMs);
  return Math.round(Math.min(config.maxDelayMs, Math.max(config.minDelayMs, scaled)));
}

const sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

/**
 * Runs `handler` and, when Slow Mode is active for this request, holds the
 * response back by the computed delay and marks it with X-Slow-Mode-Delay.
 * The handler's own result and errors are passed through unchanged.
 */
export async function withSlowMode(request: Request, vars: SlowModeVars, handler: () => Promise<Response>,
  wait: (ms: number) => Promise<void> = sleep, now: () => number = Date.now): Promise<Response> {
  const config = slowModeConfig(vars);
  if (!config.enabled || !isLocalUrl(request.url)) return handler();
  const started = now();
  const response = await handler();
  const delay = slowModeDelayMs(config, now() - started);
  if (delay > 0) await wait(delay);
  const result = new Response(response.body, response);
  result.headers.set(SLOW_MODE_HEADER, String(delay));
  return result;
}
