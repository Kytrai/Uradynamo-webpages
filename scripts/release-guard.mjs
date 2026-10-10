// Production release guard. Pure checks with injectable git/wrangler runners so
// every refusal path is unit-tested (tests/unit/release-guard.test.ts).
//
// Production is released AUTOMATICALLY by Cloudflare Workers Builds from the
// production branch (see AGENTS.md). Two ways to be authorised; everything from
// C on applies to both:
//   CI     the Workers Builds build of a production branch: WORKERS_CI=1,
//          WORKERS_CI_BRANCH in PRODUCTION.ciBranches, CLOUDFLARE_ACCOUNT_ID =
//          the pinned account. Release SHA = the built commit
//          (WORKERS_CI_COMMIT_SHA, else HEAD). This is the normal path.
//   LOCAL  owner-only emergency path:
//          A  URADYNAMO_PRODUCTION_RELEASE=YES
//          B  URADYNAMO_RELEASE_SHA=<full 40-hex SHA>
//          A plain local run (an accidental `release:production`) is refused.
//   C  git HEAD === the release SHA
//   D  git working tree clean (CI: tracked files; local: tracked and untracked)
//   E  (local) Wrangler is signed in to the pinned production account
//   F  the production config names the pinned Worker, account and D1 database,
//      has no local test overrides, and the Worker and D1 exist on the account
//   G  production D1 already has EVERY migration in migrations/ at this SHA
//      (application code is never deployed ahead of its schema) and no
//      migration this SHA does not know about. Fails closed if unreadable.
// The identifiers are pinned here, not read from the config, so editing a
// config file cannot redirect a release.

export const PRODUCTION = Object.freeze({
  accountId: '16945ab3a63add670c69246f14f317a5',
  worker: 'uradynamo-webpages',
  d1Name: 'uradynamo-prod',
  d1Id: '00ef88e3-ae18-4769-9624-896b0d754316',
  config: 'wrangler.production.jsonc',
  // Branches whose Workers Builds production build may deploy. `main` is the
  // production branch; the old working branch stays allowed until it is retired.
  ciBranches: Object.freeze(['main', 'ccr-e59b745f-7jl4vp']),
});

const SHA_RE = /^[0-9a-f]{40}$/;

/** The Workers Builds context, or null outside Cloudflare CI. */
export function ciContext(env) {
  if (env.WORKERS_CI !== '1') return null;
  return {
    branch: env.WORKERS_CI_BRANCH ?? '',
    account: env.CLOUDFLARE_ACCOUNT_ID ?? '',
    sha: (env.WORKERS_CI_COMMIT_SHA ?? '').trim().toLowerCase(),
  };
}

/** Parse a JSON array printed by `wrangler ... --json` (Wrangler may print a banner first). */
export function parseWranglerJson(stdout) {
  const i = stdout.search(/[[{]/);
  if (i < 0) throw new Error('no JSON in wrangler output');
  return JSON.parse(stdout.slice(i));
}

export function requiredMigrations(files) {
  return files.filter((f) => /^\d{4}_[a-z0-9_]+\.sql$/.test(f)).sort();
}

/** Applied vs required migrations → human-readable verdict. */
export function migrationVerdict(required, applied) {
  const missing = required.filter((m) => !applied.includes(m));
  const unknown = applied.filter((m) => !required.includes(m));
  const level = (list) => (list.length ? list[list.length - 1].slice(0, 4) : 'none');
  if (missing.length) {
    return {
      ok: false,
      message: `PRODUCTION DEPLOY BLOCKED:\nApplication requires migration ${level(required)} (${required[required.length - 1]}), but production D1 is at ${level([...applied].sort())}.\n`
        + `Missing: ${missing.join(', ')}\nApply migrations before deploying application code (separate explicit step, see docs/BOOKING_RELEASE_RUNBOOK.md).`,
    };
  }
  if (unknown.length) {
    return {
      ok: false,
      message: `PRODUCTION DEPLOY BLOCKED:\nProduction D1 has migrations this SHA does not contain: ${unknown.join(', ')}.\n`
        + 'Deploying older code over a newer schema is not an allowed release path. Use `wrangler rollback` to a recorded version instead.',
    };
  }
  return { ok: true, message: `migrations: production D1 has all ${required.length} required (${level(required)})` };
}

const statusArgs = (ci) => (ci ? ['status', '--porcelain', '--untracked-files=no'] : ['status', '--porcelain']);

/**
 * Run every check. deps:
 *   git(args[]) -> string (stdout, trimmed)        throws on failure
 *   wrangler(args[]) -> { status, stdout, stderr } never throws
 *   readText(path) -> string
 *   listMigrationFiles() -> string[]
 * Returns { ok, failures: string[], passed: string[], sha, ci }.
 */
export async function preflight(env, deps) {
  const failures = [], passed = [];
  const fail = (m) => { failures.push(m); return false; };
  const pass = (m) => { passed.push(m); return true; };
  const ci = ciContext(env);
  let sha;

  // Authorisation and release SHA.
  if (ci) {
    if (!PRODUCTION.ciBranches.includes(ci.branch)) {
      fail(`PRODUCTION DEPLOY BLOCKED: Workers Builds branch "${ci.branch}" is not a production branch (${PRODUCTION.ciBranches.join(', ')}).`);
    } else pass(`authorisation: Cloudflare Workers Builds, production branch ${ci.branch}`);
    if (ci.account !== PRODUCTION.accountId) {
      fail(`PRODUCTION DEPLOY BLOCKED: CI account ${ci.account || '(unset)'} is not the production account ${PRODUCTION.accountId}.`);
    } else pass(`Cloudflare account ${PRODUCTION.accountId} (CI)`);
    sha = ci.sha || deps.git(['rev-parse', 'HEAD']).toLowerCase();
    if (!SHA_RE.test(sha)) fail('PRODUCTION DEPLOY BLOCKED: cannot determine the built commit SHA.');
    else pass(`release SHA (built commit): ${sha}`);
  } else {
    if (env.URADYNAMO_PRODUCTION_RELEASE !== 'YES') {
      fail('PRODUCTION DEPLOY BLOCKED: this is not a Cloudflare Workers Builds production build, and URADYNAMO_PRODUCTION_RELEASE=YES is not set. '
        + 'Production is released automatically from the production branch; a local release is an owner-only emergency path.');
    } else pass('authorisation: URADYNAMO_PRODUCTION_RELEASE=YES (local emergency path)');
    sha = (env.URADYNAMO_RELEASE_SHA ?? '').trim().toLowerCase();
    if (!SHA_RE.test(sha)) fail('PRODUCTION DEPLOY BLOCKED: URADYNAMO_RELEASE_SHA must be the full 40-character SHA approved for release.');
    else pass(`intended SHA: ${sha}`);
  }
  if (failures.length) return { ok: false, failures, passed, sha, ci: Boolean(ci) };

  // C + D: exact commit, clean tree.
  const head = deps.git(['rev-parse', 'HEAD']).toLowerCase();
  if (head !== sha) fail(`PRODUCTION DEPLOY BLOCKED: HEAD is ${head}, but the release is ${sha}. Release exactly the approved/built SHA (never another branch tip).`);
  else pass('HEAD matches the release SHA');
  const dirty = deps.git(statusArgs(ci));
  if (dirty) fail(`PRODUCTION DEPLOY BLOCKED: working tree is not clean:\n${dirty}`);
  else pass('working tree clean');

  // F (config): the production config must name the pinned resources.
  let config = '';
  try { config = deps.readText(PRODUCTION.config); } catch { fail(`PRODUCTION DEPLOY BLOCKED: ${PRODUCTION.config} not found.`); }
  if (config) {
    const name = /"name"\s*:\s*"([^"]+)"/.exec(config)?.[1];
    const account = /"account_id"\s*:\s*"([^"]+)"/.exec(config)?.[1];
    const dbId = /"database_id"\s*:\s*"([^"]+)"/.exec(config)?.[1];
    const dbName = /"database_name"\s*:\s*"([^"]+)"/.exec(config)?.[1];
    if (name !== PRODUCTION.worker || account !== PRODUCTION.accountId || dbId !== PRODUCTION.d1Id || dbName !== PRODUCTION.d1Name) {
      fail(`PRODUCTION DEPLOY BLOCKED: ${PRODUCTION.config} does not point at the pinned production Worker/account/D1 (${name}, ${account}, ${dbName} ${dbId}).`);
    } else pass(`config ${PRODUCTION.config}: worker ${name}, D1 ${dbName}`);
    if (/RESEND_API_URL|TURNSTILE_VERIFY_URL/.test(config)) fail('PRODUCTION DEPLOY BLOCKED: production config contains local test overrides (RESEND_API_URL / TURNSTILE_VERIFY_URL).');
  }
  if (failures.length) return { ok: false, failures, passed, sha, ci: Boolean(ci) };

  // E (local only): signed-in Cloudflare account. In CI the account comes from the build.
  if (!ci) {
    const who = deps.wrangler(['whoami']);
    const accounts = [...`${who.stdout}`.matchAll(/\b([0-9a-f]{32})\b/g)].map((m) => m[1]);
    if (who.status !== 0 || !accounts.includes(PRODUCTION.accountId)) {
      fail(`PRODUCTION DEPLOY BLOCKED: Wrangler is not signed in to the production Cloudflare account ${PRODUCTION.accountId} (found: ${accounts.join(', ') || 'none'}).`);
      return { ok: false, failures, passed, sha, ci: false };
    }
    pass(`Cloudflare account ${PRODUCTION.accountId}`);
  }

  // F (remote): Worker and D1 exist on that account.
  const deployments = deps.wrangler(['deployments', 'list', '--name', PRODUCTION.worker, '--json']);
  if (deployments.status !== 0) fail(`PRODUCTION DEPLOY BLOCKED: production Worker ${PRODUCTION.worker} not readable on the account.`);
  else {
    try {
      const list = parseWranglerJson(deployments.stdout);
      const live = list[list.length - 1]?.versions?.map((v) => `${v.version_id} ${v.percentage}%`).join(', ');
      pass(`production Worker ${PRODUCTION.worker}, live: ${live ?? 'unknown'}`);
    } catch { pass(`production Worker ${PRODUCTION.worker} readable`); }
  }
  const info = deps.wrangler(['d1', 'info', PRODUCTION.d1Name, '--json']);
  let d1Ok = false;
  try { d1Ok = info.status === 0 && parseWranglerJson(info.stdout).uuid === PRODUCTION.d1Id; } catch { d1Ok = false; }
  if (!d1Ok) fail(`PRODUCTION DEPLOY BLOCKED: D1 ${PRODUCTION.d1Name} (${PRODUCTION.d1Id}) not readable on the production account (CI: the build token needs D1 read).`);
  else pass(`production D1 ${PRODUCTION.d1Name} ${PRODUCTION.d1Id}`);
  if (failures.length) return { ok: false, failures, passed, sha, ci: Boolean(ci) };

  // G: schema first, code second.
  const required = requiredMigrations(deps.listMigrationFiles());
  const q = deps.wrangler(['d1', 'execute', 'DB', '--remote', '-c', PRODUCTION.config, '--json', '--command', 'SELECT name FROM d1_migrations ORDER BY id']);
  let applied = null;
  try { if (q.status === 0) { const r = parseWranglerJson(q.stdout); applied = r[r.length - 1].results.map((x) => x.name); } } catch { applied = null; }
  if (!applied) fail('PRODUCTION DEPLOY BLOCKED: could not read production D1 migration state. Fail closed.');
  else {
    const verdict = migrationVerdict(required, applied);
    if (verdict.ok) pass(verdict.message); else fail(verdict.message);
  }
  return { ok: failures.length === 0, failures, passed, sha, ci: Boolean(ci) };
}

/**
 * Wrangler arguments for the production deploy. OpenNext re-joins them through a
 * shell without quoting (runWrangler, shell: true), so every argument must be
 * shell-safe: `--message "release <sha>"` was split into an entry point and the
 * deploy failed (2026-10-10). Throws instead of passing anything unsafe on.
 */
export function deployWranglerArgs(sha) {
  if (!SHA_RE.test(sha)) throw new Error(`deployWranglerArgs: not a full SHA: ${sha}`);
  const args = ['--message', `release-${sha}`, '--tag', sha.slice(0, 12)];
  const unsafe = args.filter((a) => !/^[A-Za-z0-9._:-]+$/.test(a));
  if (unsafe.length) throw new Error(`deployWranglerArgs: shell-unsafe argument(s): ${unsafe.join(', ')}`);
  return args;
}

/** Re-check right before deploy: same SHA, still clean (nothing changed during the build). */
export function recheckBeforeDeploy(sha, deps, ci = false) {
  const head = deps.git(['rev-parse', 'HEAD']).toLowerCase();
  if (head !== sha) return `PRODUCTION DEPLOY BLOCKED: HEAD changed during the release (${sha} -> ${head}). Abort.`;
  const dirty = deps.git(statusArgs(ci));
  if (dirty) return `PRODUCTION DEPLOY BLOCKED: working tree changed during the build:\n${dirty}`;
  return null;
}
