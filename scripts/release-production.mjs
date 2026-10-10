// Production release. NORMAL PATH = automatic, run by Cloudflare Workers Builds
// for the production branch (see AGENTS.md):
//   Build command : npm run ci:production:build   (typecheck, lint, unit tests,
//                                                   then opennextjs-cloudflare build -c wrangler.production.jsonc)
//   Deploy command: npm run ci:production:deploy  (this script with --ci-deploy)
//
// --ci-deploy : guard (CI authorisation, exact built SHA, pinned account/Worker/D1,
//               production migrations complete) → opennextjs-cloudflare deploy
//               -c wrangler.production.jsonc → production smoke → if the smoke
//               finds an APPLICATION failure, roll back to the previous version
//               and fail the build. Never applies migrations.
// --check     : run the guard only (no build, no deploy).
// (no flag)   : owner-only LOCAL emergency release: needs
//               URADYNAMO_PRODUCTION_RELEASE=YES and URADYNAMO_RELEASE_SHA=<HEAD>;
//               builds, deploys, smokes and rolls back the same way.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { PRODUCTION, deployWranglerArgs, parseWranglerJson, preflight, recheckBeforeDeploy } from './release-guard.mjs';
import { productionBaseUrl, runSmoke } from './production-smoke.mjs';

const checkOnly = process.argv.includes('--check');
const ciDeploy = process.argv.includes('--ci-deploy');
const win = process.platform === 'win32';
const run = (cmd, args, opts = {}) => spawnSync(cmd, args, { encoding: 'utf8', maxBuffer: 64 << 20, shell: win, ...opts });
const deps = {
  git: (args) => {
    const r = spawnSync('git', args, { encoding: 'utf8' });
    if (r.error || r.status !== 0) throw new Error(`git ${args.join(' ')} failed (is Git on PATH?): ${r.error?.message ?? r.stderr}`);
    return r.stdout.trim();
  },
  wrangler: (args) => {
    const r = spawnSync(process.execPath, ['node_modules/wrangler/bin/wrangler.js', ...args], { encoding: 'utf8', maxBuffer: 64 << 20 });
    return { status: r.status ?? 1, stdout: r.stdout ?? '', stderr: r.stderr ?? '' };
  },
  readText: (p) => readFileSync(p, 'utf8'),
  listMigrationFiles: () => readdirSync('migrations'),
};

const result = await preflight(process.env, deps);
for (const p of result.passed) console.log(`  ok  ${p}`);
if (!result.ok) {
  for (const f of result.failures) console.error(`\n${f}`);
  console.error('\nNothing was deployed.');
  process.exit(1);
}
if (ciDeploy && !result.ci) {
  console.error('PRODUCTION DEPLOY BLOCKED: --ci-deploy only runs inside Cloudflare Workers Builds. Nothing was deployed.');
  process.exit(1);
}
if (checkOnly) {
  console.log(`\nPREFLIGHT PASSED for ${result.sha}. --check: stopping before build and deploy.`);
  process.exit(0);
}

const npx = win ? 'npx.cmd' : 'npx';
if (ciDeploy) {
  // The Build command already ran the quality gates and the production build.
  if (!existsSync('.open-next/worker.js')) {
    console.error('PRODUCTION DEPLOY BLOCKED: .open-next/worker.js missing: the Build command must be `npm run ci:production:build`. Nothing was deployed.');
    process.exit(1);
  }
} else {
  console.log('\nBuilding (production config)…');
  const build = run(npx, ['opennextjs-cloudflare', 'build', '-c', PRODUCTION.config], { stdio: 'inherit' });
  if (build.status !== 0) { console.error('Build failed. Nothing was deployed.'); process.exit(1); }
}

const changed = recheckBeforeDeploy(result.sha, deps, result.ci);
if (changed) { console.error(changed); console.error('Nothing was deployed.'); process.exit(1); }

// Version to return to if the new release fails its smoke.
let previous = null;
try {
  const list = parseWranglerJson(deps.wrangler(['deployments', 'list', '--name', PRODUCTION.worker, '--json']).stdout);
  const live = list[list.length - 1]?.versions ?? [];
  previous = live.length === 1 && live[0].percentage === 100 ? live[0].version_id : null;
} catch { previous = null; }
console.log(`\nPrevious live version: ${previous ?? 'unknown (no automatic rollback possible)'}`);

console.log(`Deploying ${result.sha} to ${PRODUCTION.worker}…`);
// OpenNext re-joins Wrangler arguments through a shell without quoting, so only
// shell-safe arguments (message release-<sha>, tag <sha12>) are passed.
const deploy = run(npx, ['opennextjs-cloudflare', 'deploy', '-c', PRODUCTION.config, '--', ...deployWranglerArgs(result.sha)]);
process.stdout.write(deploy.stdout ?? ''); process.stderr.write(deploy.stderr ?? '');
if (deploy.status !== 0) { console.error('Deploy failed. Live traffic was not switched by this run.'); process.exit(1); }
const version = /Current Version ID:\s*([0-9a-f-]{36})/.exec(deploy.stdout ?? '')?.[1] ?? 'unknown';
console.log(`\nDEPLOYED ${result.sha} as Worker version ${version}. Waiting 15 s, then production smoke…`);
await new Promise((r) => setTimeout(r, 15000));

const smoke = await runSmoke(productionBaseUrl());
if (smoke.ok) {
  console.log(`\nRELEASE OK: ${result.sha} live as ${version}. Smoke passed (site, booking, admin).`);
  process.exit(0);
}
if (smoke.infrastructureOnly) {
  console.error(`\nSMOKE INCONCLUSIVE: only Cloudflare Error 1102 (Free-plan CPU limit) on ${smoke.failed.map((f) => f.name).join(', ')}. `
    + 'Not rolled back (an older version hits the same limit). Release stays live; check the site.');
  process.exit(1);
}
console.error(`\nSMOKE FAILED (application): ${smoke.failed.map((f) => `${f.name}: ${f.detail}`).join('; ')}`);
if (!previous || previous === version) { console.error('No previous version to roll back to. INVESTIGATE NOW.'); process.exit(1); }
console.error(`Rolling back to ${previous}…`);
const rb = deps.wrangler(['rollback', previous, '--name', PRODUCTION.worker, '--message', `auto-rollback: smoke failed for ${result.sha.slice(0, 12)}`, '-y']);
process.stdout.write(rb.stdout); process.stderr.write(rb.stderr);
console.error(rb.status === 0 ? `ROLLED BACK to ${previous}. Release ${result.sha} is NOT live.` : 'ROLLBACK FAILED. INVESTIGATE NOW.');
process.exit(1);
