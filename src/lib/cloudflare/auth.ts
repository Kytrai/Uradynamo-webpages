import { emailSchema } from '@/lib/validation';
import { ApiError, emailConfigured, first, OWNER_RECIPIENT, randomToken, sha256, type CloudflareEnv } from './types';
import { enqueueEntity, outboxStatement } from './booking';
import { burnPasswordCheck, hashPassword, passwordProblem, verifyPassword } from './password';

export const SESSION_COOKIE = '__Host-uradynamo_session';
const tokenPattern = /^[a-f0-9]{64}$/;
const SESSION_MS = 8 * 60 * 60_000;
/** Failed password attempts before the account is locked, and for how long. */
export const LOGIN_LOCK = { attempts: 5, minutes: 15 };

export type AdminUser = {
  id: string; email: string; password_hash: string; must_change_password: number;
  failed_attempts: number; locked_until: number | null; password_changed_at: number | null;
};
export type Session = {
  email: string; csrf_token: string; expires_at: number; token_hash: string; created_at: number;
  admin_user_id: string | null; auth_method: 'password' | 'magic_link'; must_change_password: number;
};

const findUser = (env: CloudflareEnv, email: string) =>
  first<AdminUser>(env.DB, 'SELECT * FROM admin_users WHERE email = ? COLLATE NOCASE', email.trim());
const audit = (env: CloudflareEnv, action: string, actor: string, now: number) =>
  env.DB.prepare('INSERT INTO audit_log(action,entity_id,actor,created_at) VALUES(?,NULL,?,?)').bind(action, actor, now);

function newSession(env: CloudflareEnv, user: { id: string | null; email: string }, method: Session['auth_method'], now: number, magicLinkId: string | null = null) {
  return (async () => {
    const token = randomToken(), csrf = randomToken(), expires = now + SESSION_MS;
    const statement = env.DB.prepare(`INSERT INTO admin_sessions(token_hash,email,csrf_token,expires_at,created_at,admin_user_id,auth_method,magic_link_id)
      VALUES(?,?,?,?,?,?,?,?)`).bind(await sha256(token), user.email, csrf, expires, now, user.id, method, magicLinkId);
    return { token, csrf, expires, statement };
  })();
}

/**
 * Email + password sign-in. Every failure answers the same invalid_login (no hint
 * whether the address exists or the account is locked) and takes the same time.
 * After LOGIN_LOCK.attempts wrong passwords the account is locked for
 * LOGIN_LOCK.minutes; the per-IP rate limit and Turnstile are checked before this.
 */
export async function passwordLogin(env: CloudflareEnv, email: string, password: string, now = Date.now()) {
  const user = await findUser(env, email);
  if (!user || (user.locked_until && user.locked_until > now)) {
    await burnPasswordCheck(password);
    throw new ApiError('invalid_login', 401);
  }
  if (!(await verifyPassword(password, user.password_hash))) {
    const expired = user.locked_until !== null && user.locked_until <= now;
    const attempts = (expired ? 0 : user.failed_attempts) + 1;
    const lockedUntil = attempts >= LOGIN_LOCK.attempts ? now + LOGIN_LOCK.minutes * 60_000 : expired ? null : user.locked_until;
    await env.DB.batch([
      env.DB.prepare('UPDATE admin_users SET failed_attempts = ?,locked_until = ? WHERE id = ?').bind(lockedUntil && lockedUntil > now ? 0 : attempts, lockedUntil, user.id),
      audit(env, lockedUntil && lockedUntil > now ? 'admin.locked' : 'admin.login_failed', user.id, now),
    ]);
    throw new ApiError('invalid_login', 401);
  }
  const session = await newSession(env, user, 'password', now);
  await env.DB.batch([
    env.DB.prepare('UPDATE admin_users SET failed_attempts = 0,locked_until = NULL WHERE id = ?').bind(user.id),
    session.statement,
    audit(env, 'admin.login', user.id, now),
  ]);
  return { ...session, mustChangePassword: user.must_change_password === 1 };
}

/** The account a magic link may be sent to: a stored admin, or the configured owner address. */
async function magicLinkTarget(env: CloudflareEnv, email: string) {
  const user = await findUser(env, email);
  if (user) return { email: user.email, recipient: user.email };
  if (env.ADMIN_EMAIL && email.toLowerCase() === env.ADMIN_EMAIL.toLowerCase()) return { email: env.ADMIN_EMAIL, recipient: OWNER_RECIPIENT };
  return null;
}

export async function requestMagicLink(env: CloudflareEnv, email: string, now = Date.now()) {
  // Independent of the submitted address, so it reveals nothing about the admin.
  if (!emailConfigured(env) || !env.APP_BASE_URL) throw new ApiError('email_not_configured',503);
  const target = await magicLinkTarget(env, email);
  if (!target) return;
  const id = crypto.randomUUID(), token = randomToken();
  const url = new URL('/admin/login',env.APP_BASE_URL);
  // Fragment stays out of HTTP access logs and referrer headers. Client submits
  // it to a POST endpoint; email-link scanners cannot consume it with a GET.
  url.hash = `token=${token}`;
  const text = `Kirjaudu UraDynamon ylläpitoon: ${url}. Linkki on voimassa 15 minuuttia. Kirjautumisen jälkeen voit asettaa uuden salasanan kohdassa Oma tili.`;
  // Outbox retains the opaque token only until delivery/expiry. Auth table
  // stores a SHA-256 hash exclusively; tokens are never logged.
  await env.DB.batch([
    env.DB.prepare('INSERT INTO admin_magic_links(id,token_hash,email,expires_at,created_at) VALUES(?,?,?,?,?)')
      .bind(id,await sha256(token),target.email,now + 15 * 60_000,now),
    outboxStatement(env.DB,'admin-login','magic-link',id,target.recipient,{subject:'UraDynamo – kirjautumislinkki',text,
      html:`<p>Kirjaudu ylläpitoon:</p><p><a href="${url.toString().replaceAll('&','&amp;').replaceAll('"','&quot;')}">Kirjaudu</a></p><p>Linkki on voimassa 15 minuuttia. Kirjautumisen jälkeen voit asettaa uuden salasanan kohdassa Oma tili.</p>`},now),
  ]);
  await enqueueEntity(env,id);
}

export async function redeemMagicLink(env: CloudflareEnv, token: string, now = Date.now()) {
  if (!tokenPattern.test(token)) throw new ApiError('invalid_login',401);
  const sessionToken = randomToken(), sessionHash = await sha256(sessionToken), csrf = randomToken();
  const hash = await sha256(token), expiry = now + SESSION_MS;
  const result = await env.DB.batch([
    // Only for an address that is still an admin (or the configured owner) right now.
    env.DB.prepare(`INSERT INTO admin_sessions(token_hash,email,csrf_token,expires_at,created_at,admin_user_id,auth_method,magic_link_id)
      SELECT ?,l.email,?,?,?,(SELECT u.id FROM admin_users u WHERE u.email = l.email COLLATE NOCASE),'magic_link',l.id
        FROM admin_magic_links l WHERE l.token_hash = ? AND l.used_at IS NULL AND l.expires_at > ?
         AND (EXISTS(SELECT 1 FROM admin_users u WHERE u.email = l.email COLLATE NOCASE) OR lower(l.email) = lower(?))`)
      .bind(sessionHash,csrf,expiry,now,hash,now,env.ADMIN_EMAIL ?? ''),
    env.DB.prepare(`UPDATE admin_magic_links SET used_at = ? WHERE token_hash = ? AND used_at IS NULL
      AND EXISTS(SELECT 1 FROM admin_sessions WHERE token_hash = ? AND magic_link_id = admin_magic_links.id)`)
      .bind(now,hash,sessionHash),
    env.DB.prepare(`INSERT INTO audit_log(action,entity_id,actor,created_at)
      SELECT 'admin.login',NULL,COALESCE(admin_user_id,'owner'),? FROM admin_sessions WHERE token_hash = ?`)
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

/** A live session of an existing admin account (or of the configured owner address). */
export async function sessionForToken(env: CloudflareEnv, token: string, now = Date.now()): Promise<Session | null> {
  const session = await first<Session & { user_email: string | null }>(env.DB,
    `SELECT s.*,u.email AS user_email,COALESCE(u.must_change_password,0) AS must_change_password
       FROM admin_sessions s LEFT JOIN admin_users u ON u.id = s.admin_user_id
      WHERE s.token_hash = ? AND s.expires_at > ? AND s.revoked_at IS NULL`, await sha256(token), now);
  if (!session) return null;
  if (session.admin_user_id) return session.user_email ? { ...session, email: session.user_email } : null;
  return env.ADMIN_EMAIL && session.email.toLowerCase() === env.ADMIN_EMAIL.toLowerCase() ? session : null;
}

export async function requireSession(env: CloudflareEnv, request: Request, mutation = false, now = Date.now(), allowPasswordChange = false): Promise<Session> {
  const token = cookieToken(request);
  if (!token) throw new ApiError('unauthorized',401);
  const session = await sessionForToken(env, token, now);
  if (!session) throw new ApiError('unauthorized',401);
  if (mutation && request.headers.get('x-csrf-token') !== session.csrf_token) throw new ApiError('forbidden',403);
  if (session.must_change_password === 1 && !allowPasswordChange) throw new ApiError('password_change_required',403);
  return session;
}

export async function logout(env: CloudflareEnv, request: Request) {
  const session = await requireSession(env,request,true,Date.now(),true);
  await env.DB.prepare('UPDATE admin_sessions SET revoked_at = ? WHERE token_hash = ?').bind(Date.now(),session.token_hash).run();
}

export async function accountInfo(env: CloudflareEnv, session: Session) {
  const user = session.admin_user_id ? await first<AdminUser>(env.DB, 'SELECT * FROM admin_users WHERE id = ?', session.admin_user_id) : null;
  return {
    email: session.email, hasPassword: Boolean(user), mustChangePassword: user?.must_change_password === 1,
    authMethod: session.auth_method, passwordChangedAt: user?.password_changed_at ?? null,
    // Signed in by email link: proven control of the address, so no current password is needed.
    needsCurrentPassword: Boolean(user) && session.auth_method === 'password',
  };
}

/**
 * Changes the signed-in admin's email address and/or password.
 *
 * Both kinds of change are proven with the current password (except right
 * after an email-link sign-in, which already proved control of the address):
 * a *new* password always, and an address change as a separate confirmation,
 * so a hijacked session alone can never move the sign-in address. An address
 * change itself never touches the password hash, so the old password keeps
 * working after it. Every other session of the account is signed out.
 */
export async function updateAccount(env: CloudflareEnv, session: Session,
  input: { currentPassword?: unknown; email?: unknown; newPassword?: unknown }, now = Date.now()) {
  const user = session.admin_user_id ? await first<AdminUser>(env.DB, 'SELECT * FROM admin_users WHERE id = ?', session.admin_user_id) : null;
  const newPassword = typeof input.newPassword === 'string' && input.newPassword !== '' ? input.newPassword : null;
  const emailInput = typeof input.email === 'string' && input.email.trim() !== '' ? input.email.trim().toLowerCase() : null;
  if (emailInput !== null && !emailSchema.safeParse(emailInput).success) throw new ApiError('invalid_email', 422);
  const email = emailInput && emailInput !== session.email.toLowerCase() ? emailInput : null;
  if (!user && !newPassword) throw new ApiError('password_required', 422);
  if (user?.must_change_password === 1 && !newPassword) throw new ApiError('password_required', 422);
  if (!email && !newPassword) throw new ApiError('nothing_to_change', 422);

  // Proof of the current password: always for a new password, and as a
  // separate confirmation for an address change. A missing proof for an
  // address change is reported as such; a missing or wrong one for a new
  // password – and any wrong one – is `wrong_password`. A submitted proof is
  // always verified, so a wrong one is never silently ignored.
  const current = typeof input.currentPassword === 'string' ? input.currentPassword : '';
  if (user && session.auth_method === 'password' && (email || newPassword || current)) {
    if (!current) {
      if (email && !newPassword) throw new ApiError('current_password_required', 403);
      await audit(env, 'admin.account_wrong_password', user.id, now).run();
      throw new ApiError('wrong_password', 403);
    }
    if (!(await verifyPassword(current, user.password_hash))) {
      await audit(env, 'admin.account_wrong_password', user.id, now).run();
      throw new ApiError('wrong_password', 403);
    }
  }
  if (newPassword) {
    const problem = passwordProblem(newPassword, email ?? session.email);
    if (problem) throw new ApiError(problem, 422);
    if (user && (await verifyPassword(newPassword, user.password_hash))) throw new ApiError('password_reused', 422);
  }
  if (email) {
    const taken = await findUser(env, email);
    if (taken && taken.id !== user?.id) throw new ApiError('email_taken', 409);
  }

  const id = user?.id ?? crypto.randomUUID();
  const hash = newPassword ? await hashPassword(newPassword) : null;
  const statements = [
    user
      ? env.DB.prepare(`UPDATE admin_users SET email = COALESCE(?,email),password_hash = COALESCE(?,password_hash),
          must_change_password = CASE WHEN ? IS NULL THEN must_change_password ELSE 0 END,
          password_changed_at = CASE WHEN ? IS NULL THEN password_changed_at ELSE ? END,
          failed_attempts = 0,locked_until = NULL,updated_at = ? WHERE id = ?`).bind(email, hash, hash, hash, now, now, id)
      : env.DB.prepare(`INSERT INTO admin_users(id,email,password_hash,must_change_password,password_changed_at,created_at,updated_at)
          VALUES(?,?,?,0,?,?,?)`).bind(id, email ?? session.email.toLowerCase(), hash, now, now, now),
    // Sign out everywhere else; this browser stays signed in, now tied to the account.
    env.DB.prepare(`UPDATE admin_sessions SET revoked_at = ? WHERE revoked_at IS NULL AND token_hash <> ?
      AND (admin_user_id = ? OR (admin_user_id IS NULL AND lower(email) = lower(?)))`).bind(now, session.token_hash, id, session.email),
    env.DB.prepare('UPDATE admin_sessions SET admin_user_id = ?,email = COALESCE(?,email) WHERE token_hash = ?').bind(id, email, session.token_hash),
    // Unused email links for the old address must not work after a change.
    env.DB.prepare('UPDATE admin_magic_links SET used_at = ? WHERE used_at IS NULL AND lower(email) = lower(?)').bind(now, session.email),
  ];
  if (hash) statements.push(audit(env, 'admin.password_changed', id, now));
  if (email) statements.push(audit(env, 'admin.email_changed', id, now));
  await env.DB.batch(statements).catch((error: unknown) => {
    if (String(error).includes('UNIQUE')) throw new ApiError('email_taken', 409);
    throw error;
  });
  return { email: email ?? session.email, passwordChanged: Boolean(hash) };
}

export const sessionCookie = (token: string, age = 8 * 60 * 60) =>
  `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${age}`;
