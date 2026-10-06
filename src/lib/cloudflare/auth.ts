import { ApiError, emailConfigured, first, OWNER_RECIPIENT, randomToken, sha256, type CloudflareEnv } from './types';
import { enqueueEntity, outboxStatement } from './booking';

export const SESSION_COOKIE = '__Host-uradynamo_session';
const tokenPattern = /^[a-f0-9]{64}$/;
type Session = { email: string; csrf_token: string; expires_at: number; token_hash: string };
export async function requestMagicLink(env: CloudflareEnv, email: string, now = Date.now()) {
  // Independent of the submitted address, so it reveals nothing about the admin.
  // There is deliberately no fallback login while email is unavailable.
  if (!emailConfigured(env) || !env.APP_BASE_URL) throw new ApiError('email_not_configured',503);
  if (email.toLowerCase() !== env.ADMIN_EMAIL!.toLowerCase()) return;
  const id = crypto.randomUUID(), token = randomToken();
  const url = new URL('/admin/login',env.APP_BASE_URL);
  // Fragment stays out of HTTP access logs and referrer headers. Client submits
  // it to a POST endpoint; email-link scanners cannot consume it with a GET.
  url.hash = `token=${token}`;
  const text = `Kirjaudu UraDynamon ylläpitoon: ${url}. Linkki on voimassa 15 minuuttia.`;
  // Outbox retains the opaque token only until delivery/expiry. Auth table
  // stores a SHA-256 hash exclusively; tokens are never logged.
  await env.DB.batch([
    env.DB.prepare('INSERT INTO admin_magic_links(id,token_hash,email,expires_at,created_at) VALUES(?,?,?,?,?)')
      .bind(id,await sha256(token),env.ADMIN_EMAIL,now + 15 * 60_000,now),
    outboxStatement(env.DB,'admin-login','magic-link',id,OWNER_RECIPIENT,{subject:'UraDynamo – kirjautumislinkki',text,
      html:`<p>Kirjaudu ylläpitoon:</p><p><a href="${url.toString().replaceAll('&','&amp;').replaceAll('"','&quot;')}">Kirjaudu</a></p><p>Linkki on voimassa 15 minuuttia.</p>`},now),
  ]);
  await enqueueEntity(env,id);
}
export async function redeemMagicLink(env: CloudflareEnv, token: string, now = Date.now()) {
  if (!tokenPattern.test(token)) throw new ApiError('invalid_login',401);
  const sessionToken = randomToken(), sessionHash = await sha256(sessionToken), csrf = randomToken();
  const hash = await sha256(token), expiry = now + 8 * 60 * 60_000;
  const result = await env.DB.batch([
    env.DB.prepare(`INSERT INTO admin_sessions(token_hash,email,csrf_token,expires_at,created_at,magic_link_id)
      SELECT ?,email,?,?,?,id FROM admin_magic_links WHERE token_hash = ? AND used_at IS NULL AND expires_at > ? AND email = ?`)
      .bind(sessionHash,csrf,expiry,now,hash,now,env.ADMIN_EMAIL ?? ''),
    env.DB.prepare(`UPDATE admin_magic_links SET used_at = ? WHERE token_hash = ? AND used_at IS NULL
      AND EXISTS(SELECT 1 FROM admin_sessions WHERE token_hash = ? AND magic_link_id = admin_magic_links.id)`)
      .bind(now,hash,sessionHash),
    env.DB.prepare(`INSERT INTO audit_log(action,entity_id,actor,created_at)
      SELECT 'admin.login',NULL,'owner',? WHERE EXISTS(SELECT 1 FROM admin_sessions WHERE token_hash = ?)`)
      .bind(now,sessionHash),
  ]).catch(() => { throw new ApiError('invalid_login',401); });
  if (result[0].meta.changes !== 1) throw new ApiError('invalid_login',401);
  return { token: sessionToken,csrf,expires: expiry };
}
export function cookieToken(request: Request): string | null {
  const cookie = request.headers.get('cookie')?.split(';').map(v => v.trim()).find(v => v.startsWith(`${SESSION_COOKIE}=`));
  const token = cookie?.slice(SESSION_COOKIE.length + 1);
  return token && tokenPattern.test(token) ? token : null;
}
export async function requireSession(env: CloudflareEnv, request: Request, mutation = false, now = Date.now()): Promise<Session> {
  const token = cookieToken(request);
  if (!token) throw new ApiError('unauthorized',401);
  const session = await first<Session>(env.DB, `SELECT * FROM admin_sessions WHERE token_hash = ? AND expires_at > ? AND revoked_at IS NULL`,await sha256(token),now);
  if (!session || session.email !== env.ADMIN_EMAIL) throw new ApiError('unauthorized',401);
  if (mutation && request.headers.get('x-csrf-token') !== session.csrf_token) throw new ApiError('forbidden',403);
  return session;
}
export async function logout(env: CloudflareEnv, request: Request) {
  const session = await requireSession(env,request,true);
  await env.DB.prepare('UPDATE admin_sessions SET revoked_at = ? WHERE token_hash = ?').bind(Date.now(),session.token_hash).run();
}
export const sessionCookie = (token: string, age = 8 * 60 * 60) =>
  `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${age}`;
