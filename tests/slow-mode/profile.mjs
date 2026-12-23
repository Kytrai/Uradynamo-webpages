// Slow Mode settings for the local browser tests (never production).
// Server-side delay: SLOW_MODE_* Worker vars, see src/lib/slow-mode.ts.
// Browser-side throttling: NETWORK_PROFILE, see tests/slow-mode/network.ts.
// The two are independent: either can be used without the other.

export const SLOW_MODE_KEYS = ['SLOW_MODE_ENABLED','SLOW_MODE_PROFILE','SLOW_MODE_MULTIPLIER','SLOW_MODE_MIN_DELAY_MS','SLOW_MODE_MAX_DELAY_MS','SLOW_MODE_SCHEDULE'];

/** `--var KEY:value` arguments for `wrangler dev`, for every SLOW_MODE_* variable that is set. */
export function slowModeVarArgs(env = process.env) {
  return SLOW_MODE_KEYS.filter(key => env[key] !== undefined && env[key] !== '')
    .flatMap(key => ['--var',`${key}:${env[key]}`]);
}

/** NORMAL | SLOW | EXTREME, as the server will resolve it (src/lib/slow-mode.ts). */
export function activeProfile(env = process.env) {
  const profile = String(env.SLOW_MODE_PROFILE ?? '').trim().toUpperCase();
  const flag = String(env.SLOW_MODE_ENABLED ?? '').trim().toLowerCase();
  if (flag === 'false' || flag === '0') return 'NORMAL';
  if (['NORMAL','SLOW','EXTREME'].includes(profile)) return profile;
  return flag === 'true' || flag === '1' ? 'EXTREME' : 'NORMAL';
}

/** How much longer test and assertion timeouts must be under the active profiles. */
export function timeoutScale(env = process.env) {
  const server = {NORMAL:1,SLOW:2,EXTREME:4}[activeProfile(env)];
  const network = {NONE:1,SLOW:2,EXTREME:3}[String(env.NETWORK_PROFILE ?? 'NONE').toUpperCase()] ?? 1;
  return server * network;
}
