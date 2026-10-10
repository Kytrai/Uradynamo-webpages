import { describe, expect, it } from 'vitest';
import { ciContext, deployWranglerArgs, migrationVerdict, preflight, PRODUCTION, recheckBeforeDeploy, requiredMigrations } from '../../scripts/release-guard.mjs';

// Production deploy guard: every refusal path, with mocked git/wrangler.
const SHA = 'cdb34fd2482e89608a11e5e31303e9831d04f2f4';
const MIGRATIONS = ['0001_cloudflare.sql', '0002_videos.sql', '0003_existing_services.sql', '0004_admin_accounts.sql', '0005_recurring_calendar.sql'];
const prodConfig = `{ "name": "uradynamo-webpages", "account_id": "16945ab3a63add670c69246f14f317a5",
  "d1_databases": [{ "binding": "DB", "database_name": "uradynamo-prod", "database_id": "00ef88e3-ae18-4769-9624-896b0d754316" }] }`;
const ok = (stdout: string) => ({ status: 0, stdout, stderr: '' });

type World = { head?: string; dirty?: string; account?: string; applied?: string[]; config?: string; d1Uuid?: string; workerMissing?: boolean; migrationsReadFails?: boolean };
function deps(w: World = {}) {
  const calls: string[][] = [];
  return {
    calls,
    git: (args: string[]) => (args[0] === 'rev-parse' ? (w.head ?? SHA) : (w.dirty ?? '')),
    wrangler: (args: string[]) => {
      calls.push(args);
      if (args[0] === 'whoami') return ok(`│ Someone's Account │ ${w.account ?? PRODUCTION.accountId} │`);
      if (args[0] === 'deployments') return w.workerMissing ? { status: 1, stdout: '', stderr: 'not found' } : ok('[{"versions":[{"version_id":"80021a75-87e3-417c-ac34-82a898a93856","percentage":100}]}]');
      if (args[0] === 'd1' && args[1] === 'info') return ok(`{"uuid":"${w.d1Uuid ?? PRODUCTION.d1Id}","name":"uradynamo-prod"}`);
      if (args[0] === 'd1' && args[1] === 'execute') {
        if (w.migrationsReadFails) return { status: 1, stdout: '', stderr: 'boom' };
        return ok(`banner\n[{"results":${JSON.stringify((w.applied ?? MIGRATIONS).map((name) => ({ name })))},"success":true}]`);
      }
      throw new Error(`unexpected wrangler ${args.join(' ')}`);
    },
    readText: () => w.config ?? prodConfig,
    listMigrationFiles: () => [...MIGRATIONS, 'README.txt'],
  };
}
const authorised = { URADYNAMO_PRODUCTION_RELEASE: 'YES', URADYNAMO_RELEASE_SHA: SHA };

describe('production deploy guard', () => {
  it('A: refuses without explicit production authorisation, before touching Cloudflare', async () => {
    const d = deps();
    const r = await preflight({ URADYNAMO_RELEASE_SHA: SHA }, d);
    expect(r.ok).toBe(false);
    expect(r.failures.join('\n')).toMatch(/URADYNAMO_PRODUCTION_RELEASE=YES is not set/);
    expect(d.calls).toEqual([]);
    expect((await preflight({ URADYNAMO_PRODUCTION_RELEASE: 'yes', URADYNAMO_RELEASE_SHA: SHA }, deps())).ok).toBe(false);
  });

  it('B: refuses a missing, short or wrong release SHA (e.g. the branch tip)', async () => {
    expect((await preflight({ URADYNAMO_PRODUCTION_RELEASE: 'YES' }, deps())).failures.join()).toMatch(/full 40-character SHA/);
    expect((await preflight({ URADYNAMO_PRODUCTION_RELEASE: 'YES', URADYNAMO_RELEASE_SHA: 'cdb34fd' }, deps())).ok).toBe(false);
    const tip = await preflight(authorised, deps({ head: 'e2679442887d5ef0d05303e833635c85b98e44e9' }));
    expect(tip.ok).toBe(false);
    expect(tip.failures.join()).toMatch(/HEAD is e2679442.*release is cdb34fd/);
  });

  it('C: refuses a dirty working tree (tracked or untracked changes)', async () => {
    const r = await preflight(authorised, deps({ dirty: ' M src/lib/validation.ts\n?? scratch.txt' }));
    expect(r.ok).toBe(false);
    expect(r.failures.join()).toMatch(/working tree is not clean/);
  });

  it('D: refuses when production D1 is behind the migrations this SHA requires', async () => {
    const d = deps({ applied: MIGRATIONS.slice(0, 4) });
    const r = await preflight(authorised, d);
    expect(r.ok).toBe(false);
    const message = r.failures.join('\n');
    expect(message).toContain('PRODUCTION DEPLOY BLOCKED:');
    expect(message).toContain('Application requires migration 0005 (0005_recurring_calendar.sql), but production D1 is at 0004.');
    expect(message).toContain('Apply migrations before deploying application code');
    // The guard only reads migration state; it never applies migrations.
    expect(d.calls.some((c) => c.includes('apply'))).toBe(false);
  });

  it('D: also refuses when the migration state cannot be read (fail closed) or production is ahead', async () => {
    expect((await preflight(authorised, deps({ migrationsReadFails: true }))).failures.join()).toMatch(/could not read production D1 migration state/);
    expect((await preflight(authorised, deps({ applied: [...MIGRATIONS, '0006_future.sql'] }))).failures.join()).toMatch(/0006_future\.sql/);
  });

  it('E: refuses when Wrangler is signed in to another Cloudflare account', async () => {
    const r = await preflight(authorised, deps({ account: 'ffffffffffffffffffffffffffffffff' }));
    expect(r.ok).toBe(false);
    expect(r.failures.join()).toMatch(/not signed in to the production Cloudflare account 16945ab3/);
  });

  it('refuses a config or D1 that is not the pinned production one, or a missing Worker', async () => {
    expect((await preflight(authorised, deps({ config: prodConfig.replace('uradynamo-webpages', 'uradynamo-rc-preview') }))).ok).toBe(false);
    expect((await preflight(authorised, deps({ config: prodConfig.replace('00ef88e3', '11ef88e3') }))).ok).toBe(false);
    expect((await preflight(authorised, deps({ config: prodConfig.replace('}', ', "vars": { "RESEND_API_URL": "x" } }') }))).failures.join()).toMatch(/local test overrides/);
    expect((await preflight(authorised, deps({ d1Uuid: 'dad6c072-255c-4709-8e08-87d7f1a6dbaf' }))).ok).toBe(false);
    expect((await preflight(authorised, deps({ workerMissing: true }))).ok).toBe(false);
  });

  it('F: passes when every requirement holds (the CLI then stops here with --check)', async () => {
    const r = await preflight(authorised, deps());
    expect(r.failures).toEqual([]);
    expect(r.ok).toBe(true);
    expect(r.passed.join('\n')).toMatch(/production D1 has all 5 required \(0005\)/);
  });

  it('aborts if HEAD or the tree changes between preflight and deploy (e.g. another session)', () => {
    expect(recheckBeforeDeploy(SHA, deps())).toBeNull();
    expect(recheckBeforeDeploy(SHA, deps({ head: 'e2679442887d5ef0d05303e833635c85b98e44e9' }))).toMatch(/HEAD changed during the release/);
    expect(recheckBeforeDeploy(SHA, deps({ dirty: ' M package.json' }))).toMatch(/working tree changed/);
  });

  it('derives the required level from the migrations directory', () => {
    expect(requiredMigrations(['0005_recurring_calendar.sql', 'notes.md', '0001_cloudflare.sql'])).toEqual(['0001_cloudflare.sql', '0005_recurring_calendar.sql']);
    expect(migrationVerdict(MIGRATIONS, MIGRATIONS).ok).toBe(true);
  });
});

describe('automatic release from Cloudflare Workers Builds (CI mode)', () => {
  const ci = { WORKERS_CI: '1', WORKERS_CI_BRANCH: 'main', CLOUDFLARE_ACCOUNT_ID: PRODUCTION.accountId, WORKERS_CI_COMMIT_SHA: SHA };

  it('authorises the production-branch build of the production account without manual flags', async () => {
    const d = deps();
    const r = await preflight(ci, d);
    expect(r.failures).toEqual([]);
    expect(r.ok).toBe(true);
    expect(r.ci).toBe(true);
    expect(r.passed.join(' | ')).toMatch(/Cloudflare Workers Builds, production branch main/);
    // The CI token's account comes from the build env: no interactive whoami.
    expect(d.calls.some((c) => c[0] === 'whoami')).toBe(false);
  });

  it('also allows the old working branch until it is retired, nothing else', async () => {
    expect((await preflight({ ...ci, WORKERS_CI_BRANCH: 'ccr-e59b745f-7jl4vp' }, deps())).ok).toBe(true);
    for (const branch of ['feature/x', 'ci-gates-fix', 'rc/main-2026-10-08', '']) {
      const r = await preflight({ ...ci, WORKERS_CI_BRANCH: branch }, deps());
      expect(r.ok).toBe(false);
      expect(r.failures.join()).toMatch(/is not a production branch/);
    }
  });

  it('refuses a CI build for another Cloudflare account', async () => {
    const r = await preflight({ ...ci, CLOUDFLARE_ACCOUNT_ID: 'ffffffffffffffffffffffffffffffff' }, deps());
    expect(r.ok).toBe(false);
    expect(r.failures.join()).toMatch(/not the production account/);
  });

  it('refuses when the checked-out commit is not the built commit', async () => {
    const r = await preflight(ci, deps({ head: 'e2679442887d5ef0d05303e833635c85b98e44e9' }));
    expect(r.ok).toBe(false);
    expect(r.failures.join()).toMatch(/HEAD is e2679442.*release is cdb34fd/);
  });

  it('still refuses code ahead of the production schema, or unreadable migration state', async () => {
    const behind = await preflight(ci, deps({ applied: MIGRATIONS.slice(0, 4) }));
    expect(behind.ok).toBe(false);
    expect(behind.failures.join(' | ')).toContain('Application requires migration 0005 (0005_recurring_calendar.sql), but production D1 is at 0004.');
    expect((await preflight(ci, deps({ migrationsReadFails: true }))).ok).toBe(false);
  });

  it('CI ignores untracked build output but not tracked changes', async () => {
    const seen: string[][] = [];
    const d = deps({ dirty: '' });
    const git = d.git;
    d.git = (args: string[]) => { seen.push(args); return git(args); };
    expect((await preflight(ci, d)).ok).toBe(true);
    expect(seen).toContainEqual(['status', '--porcelain', '--untracked-files=no']);
    expect((await preflight(ci, deps({ dirty: ' M src/lib/validation.ts' }))).ok).toBe(false);
  });

  it('a plain local run (no CI, no owner flags) is refused: no accidental local production deploy', async () => {
    const r = await preflight({}, deps());
    expect(r.ok).toBe(false);
    expect(r.failures.join()).toMatch(/not a Cloudflare Workers Builds production build, and URADYNAMO_PRODUCTION_RELEASE=YES is not set/);
    expect(ciContext({ WORKERS_CI: '0' })).toBeNull();
    expect(ciContext({})).toBeNull();
  });
});

describe("deploy arguments survive OpenNext's shell (runWrangler joins them unquoted)", () => {
  it('builds shell-safe message and tag for the exact SHA', () => {
    expect(deployWranglerArgs(SHA)).toEqual(['--message', `release-${SHA}`, '--tag', SHA.slice(0, 12)]);
    for (const arg of deployWranglerArgs(SHA)) expect(arg).toMatch(/^[A-Za-z0-9._:-]+$/);
  });
  it('refuses anything that is not a full lowercase SHA', () => {
    for (const bad of ['', 'cdb34fd', `${SHA} x`, `${SHA};rm`, SHA.toUpperCase()]) expect(() => deployWranglerArgs(bad)).toThrow();
  });
});
