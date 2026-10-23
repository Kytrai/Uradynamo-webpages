import type {D1PreparedStatement} from '@cloudflare/workers-types';
import { ApiError, sha256, type CloudflareEnv } from './types';

export function requireOrigin(request: Request, env: CloudflareEnv) {
  const origin = request.headers.get('origin');
  const expected = new URL(env.APP_BASE_URL).origin;
  if (!origin || origin !== expected || new URL(request.url).origin !== expected) throw new ApiError('forbidden',403);
}
export async function limitedBody(request: Request, max = 16_000): Promise<Uint8Array> {
  const reader = request.body?.getReader();
  if (!reader) throw new ApiError('invalid_request');
  const chunks: Uint8Array[] = []; let length = 0;
  while (true) {
    const { done,value } = await reader.read();
    if (done) break;
    length += value.length;
    if (length > max) { await reader.cancel(); throw new ApiError('too_large',413); }
    chunks.push(value);
  }
  const bytes = new Uint8Array(length); let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk,offset); offset += chunk.length; }
  return bytes;
}
export async function jsonBody(request: Request) {
  if (!request.headers.get('content-type')?.includes('application/json')) throw new ApiError('invalid_request');
  try { return JSON.parse(new TextDecoder().decode(await limitedBody(request))) as Record<string, unknown>; }
  catch (error) { if (error instanceof ApiError) throw error; throw new ApiError('invalid_request'); }
}
export async function rateLimit<T = never>(env: CloudflareEnv, request: Request, action: string, max: number, minutes: number, now = Date.now(), read?: D1PreparedStatement): Promise<T|undefined> {
  if (!env.RATE_LIMIT_SECRET) throw new ApiError('unavailable',503);
  // CF-Connecting-IP is populated by Cloudflare, not a client-controlled XFF.
  const key = await sha256(`${env.RATE_LIMIT_SECRET}:${action}:${request.headers.get('cf-connecting-ip') ?? 'local'}`);
  const window = Math.floor(now / (minutes * 60_000));
  const statement = env.DB.prepare(`INSERT INTO rate_limits(key,count,window_end) VALUES(?,1,?)
    ON CONFLICT(key) DO UPDATE SET count = count + 1 RETURNING count`).bind(`${key}:${window}`,(window + 1) * minutes * 60_000);
  // An already-authorized caller may batch a fresh read with its rate-limit
  // increment. The count is checked before any result is returned or used.
  let row:{count:number}|null, value:T|undefined;
  if(read){
    const result=await env.DB.batch([statement,read]);
    row=(result[0].results[0] as {count:number}|undefined)??null;
    value=result[1].results[0] as T|undefined;
  }else row=await statement.first<{count:number}>();
  if (!row || row.count > max) throw new ApiError('rate_limited',429);
  return value;
}
const LOCAL_HOSTS = new Set(['localhost','127.0.0.1','[::1]']);
/**
 * Siteverify endpoint. TURNSTILE_VERIFY_URL (a local mock for browser tests) is
 * honoured only when the site itself runs on a local address, so it can never
 * weaken production, whatever the variables say.
 */
export function turnstileVerifyUrl(env: CloudflareEnv) {
  return localOnlyOverride(env, env.TURNSTILE_VERIFY_URL, 'https://challenges.cloudflare.com/turnstile/v0/siteverify');
}
/** Email API endpoint. RESEND_API_URL (local mock) follows the same local-only rule. */
export function resendApiUrl(env: CloudflareEnv) {
  return localOnlyOverride(env, env.RESEND_API_URL, 'https://api.resend.com/emails');
}
function localOnlyOverride(env: CloudflareEnv, override: string | undefined, official: string) {
  if (!override) return official;
  try {
    const site = new URL(env.APP_BASE_URL), mock = new URL(override);
    return LOCAL_HOSTS.has(site.hostname) && LOCAL_HOSTS.has(mock.hostname) ? mock.toString() : official;
  } catch { return official; }
}
export async function turnstile(env: CloudflareEnv, request: Request, token: unknown, action: string, transport: typeof fetch = fetch) {
  if (!env.TURNSTILE_SECRET_KEY || typeof token !== 'string' || token.length > 2048 || !token) throw new ApiError('turnstile_failed',403);
  try {
    const response = await transport(turnstileVerifyUrl(env), {
      method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({secret:env.TURNSTILE_SECRET_KEY,response:token,
        remoteip:request.headers.get('cf-connecting-ip') ?? undefined}),signal:AbortSignal.timeout(10_000),
    });
    const result = await response.json() as { success: boolean; hostname: string; action: string };
    if (!response.ok || !result.success || result.hostname !== new URL(env.APP_BASE_URL).hostname || result.action !== action) throw new Error();
  } catch { throw new ApiError('turnstile_failed',403); }
}
