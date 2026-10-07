-- Admin accounts with email + password (in addition to the emailed magic link).
--
-- Passwords are stored only as PBKDF2-SHA256 hashes (100 000 iterations, random
-- salt; see src/lib/cloudflare/password.ts). A default account is created so the
-- site can be administered before email (Resend) is configured. Its password is
-- handed to the owner out of band, is never stored in the repository, and must be
-- changed at first sign-in (must_change_password = 1): until then every admin API
-- except the account page answers 403 password_change_required.
CREATE TABLE admin_users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE CHECK(length(email) BETWEEN 3 AND 254 AND email LIKE '%_@_%'),
  password_hash TEXT NOT NULL CHECK(password_hash LIKE 'pbkdf2-sha256$%'),
  must_change_password INTEGER NOT NULL DEFAULT 0 CHECK(must_change_password IN (0,1)),
  failed_attempts INTEGER NOT NULL DEFAULT 0 CHECK(failed_attempts >= 0),
  locked_until INTEGER,
  password_changed_at INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
-- Sessions can now come from a password sign-in (no magic link). Sessions are
-- short-lived and nobody could sign in before this release, so the table is
-- recreated instead of copied.
DROP TABLE admin_sessions;
CREATE TABLE admin_sessions (
  token_hash TEXT PRIMARY KEY, email TEXT NOT NULL, csrf_token TEXT NOT NULL,
  expires_at INTEGER NOT NULL, revoked_at INTEGER, created_at INTEGER NOT NULL,
  admin_user_id TEXT REFERENCES admin_users(id) ON DELETE CASCADE,
  auth_method TEXT NOT NULL DEFAULT 'magic_link' CHECK(auth_method IN ('password','magic_link')),
  magic_link_id TEXT UNIQUE REFERENCES admin_magic_links(id),
  CHECK(auth_method = 'magic_link' OR admin_user_id IS NOT NULL)
);
CREATE INDEX admin_sessions_user ON admin_sessions(admin_user_id);
INSERT OR IGNORE INTO admin_users(id,email,password_hash,must_change_password,created_at,updated_at)
VALUES('default-admin','admin@uradynamo.fi','pbkdf2-sha256$100000$kmq/Zvo10R/BrgDP+Kh+jQ==$KMZ0zuu5eWm3WeMJBvlMB5JrZxd5nXzCRtgteQf50No=',1,1791331200000,1791331200000);
