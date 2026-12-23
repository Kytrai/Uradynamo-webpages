// Slow Mode: artificial server latency for testing the site under very slow
// conditions (docs/SLOW_MODE.md). A test aid only, never a production setting.
//
// One layer only: worker.ts wraps every request the Worker answers (/api/*,
// /media/* and Next.js pages, RSC navigation and server actions), and the
// `next dev` API route wraps /api/* there. A request passes through exactly
// one of those, so a delay is never added twice.
//
// Where it runs: wherever SLOW_MODE_ENABLED / SLOW_MODE_PROFILE are set,
// production included (the owner switched it on for uradynamo.fi on
// 2026-12-18, wrangler.production.jsonc). Turn it off there by setting
// SLOW_MODE_ENABLED to "false" and releasing; see docs/SLOW_MODE.md.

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
  /** VARYING = slow only part of the day (slowModeActiveAt); anything else = always. */
  SLOW_MODE_SCHEDULE?: string;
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
const number = (value: string | undefined, fallback: number, min: number, max: number) => {
  if (value === undefined || value.trim() === '') return fallback;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.min(max, Math.max(min, parsed)) : fallback;
};

/**
 * Resolves the configuration. Explicit SLOW_MODE_* numbers override the
 * profile's. Disabled unless SLOW_MODE_ENABLED is true/1 (or a non-NORMAL
 * SLOW_MODE_PROFILE is set).
 */
export function slowModeConfig(vars: SlowModeVars): SlowModeConfig {
  const rawProfile = (vars.SLOW_MODE_PROFILE ?? '').trim().toUpperCase();
  const profileGiven = rawProfile in SLOW_MODE_PROFILES;
  const flag = (vars.SLOW_MODE_ENABLED ?? '').trim().toLowerCase();
  const explicitOff = flag === 'false' || flag === '0';
  const on = flag === 'true' || flag === '1' || (profileGiven && rawProfile !== 'NORMAL' && !explicitOff);
  if (!on) return DISABLED;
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

const MINUTE_MS = 60_000;
/** VARYING schedule: each 4 h block (UTC) has one slow period of 1–3 h. */
const BLOCK_MINUTES = 240;
const SLOW_MINUTES_MIN = 60;
const SLOW_MINUTES_MAX = 180;

/** Well-mixed 32-bit hash of a block number. */
function hash(value: number): number {
  let h = Math.imul(value ^ 0x9e3779b9, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 16), 0x27d4eb2f);
  return (h ^ (h >>> 15)) >>> 0;
}

/** The slow period [start, end) of the 4 h block that contains `nowMs`. */
export function slowPeriod(nowMs: number): { startMs: number; endMs: number } {
  const block = Math.floor(nowMs / (BLOCK_MINUTES * MINUTE_MS));
  const h = hash(block);
  const length = SLOW_MINUTES_MIN + (h & 0xffff) % (SLOW_MINUTES_MAX - SLOW_MINUTES_MIN + 1);
  const offset = (h >>> 16) % (BLOCK_MINUTES - length + 1);
  const startMs = (block * BLOCK_MINUTES + offset) * MINUTE_MS;
  return { startMs, endMs: startMs + length * MINUTE_MS };
}

/**
 * Whether the schedule makes the site slow at `nowMs`. The periods look random
 * but are computed from the clock alone, so all Worker instances agree without
 * storing anything.
 */
export function slowModeActiveAt(vars: SlowModeVars, nowMs: number): boolean {
  if ((vars.SLOW_MODE_SCHEDULE ?? '').trim().toUpperCase() !== 'VARYING') return true;
  const { startMs, endMs } = slowPeriod(nowMs);
  return nowMs >= startMs && nowMs < endMs;
}

const sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

/**
 * Runs `handler` and, when Slow Mode is active, holds the
 * response back by the computed delay and marks it with X-Slow-Mode-Delay.
 * The handler's own result and errors are passed through unchanged.
 */
export async function withSlowMode(request: Request, vars: SlowModeVars, handler: () => Promise<Response>,
  wait: (ms: number) => Promise<void> = sleep, now: () => number = Date.now): Promise<Response> {
  const config = slowModeConfig(vars);
  if (!config.enabled) return handler();
  const started = now();
  if (!slowModeActiveAt(vars, started)) return handler();
  const response = await handler();
  const delay = slowModeDelayMs(config, now() - started);
  if (delay > 0) await wait(delay);
  const result = new Response(response.body, response);
  result.headers.set(SLOW_MODE_HEADER, String(delay));
  return result;
}
