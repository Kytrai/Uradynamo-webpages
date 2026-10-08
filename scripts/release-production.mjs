// THE ONLY production release path:  npm run release:production
//
//   $env:URADYNAMO_PRODUCTION_RELEASE = "YES"
//   $env:URADYNAMO_RELEASE_SHA = "<full SHA the owner approved>"
//   npm run release:production              # checks, build, deploy
//   npm run release:production -- --check   # checks only, never builds or deploys
//
// Order: authorisation → exact SHA → clean tree → pinned account/Worker/D1 →
// production migrations complete → build → same SHA + clean again → deploy →
// print the Worker version and the deployed SHA. Migrations are NEVER applied
// here; that is a separate explicit step (docs/BOOKING_RELEASE_RUNBOOK.md).
import { spawnSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { PRODUCTION, preflight, recheckBeforeDeploy } from './release-guard.mjs';

const checkOnly = process.argv.includes('--check');
const run = (cmd, args, opts = {}) => spawnSync(cmd, args, { encoding: 'utf8', shell: false, maxBuffer: 64 << 20, ...opts });
const deps = {
  git: (args) => {
    const r = run('git', args);
    if (r.error || r.status !== 0) throw new Error(`git ${args.join(' ')} failed (is Git on PATH?): ${r.error?.message ?? r.stderr}`);
    return r.stdout.trim();
  },
  wrangler: (args) => { const r = run(process.execPath, ['node_modules/wrangler/bin/wrangler.js', ...args]); return { status: r.status ?? 1, stdout: r.stdout ?? '', stderr: r.stderr ?? '' }; },
  readText: (p) => readFileSync(p, 'utf8'),
  listMigrationFiles: () => readdirSync('migrations'),
};

const result = await preflight(process.env, deps);
for (const p of result.passed) console.log(`  ok  ${p}`);
if (!result.ok) {
  for (const f of result.failures) console.error(`\n${f}`);
  console.error('\nNothing was built or deployed.');
  process.exit(1);
}
if (checkOnly) {
  console.log(`\nPREFLIGHT PASSED for ${result.sha}. --check: stopping before build and deploy.`);
  process.exit(0);
}

const npx = process.platform === 'win32' ? 'npx.cmd' : 'npx';
console.log('\nBuilding (production config)…');
const build = run(npx, ['opennextjs-cloudflare', 'build', '-c', PRODUCTION.config], { stdio: 'inherit', shell: process.platform === 'win32' });
if (build.status !== 0) { console.error('Build failed. Nothing was deployed.'); process.exit(1); }

const changed = recheckBeforeDeploy(result.sha, deps);
if (changed) { console.error(changed); console.error('Nothing was deployed.'); process.exit(1); }

console.log(`\nDeploying ${result.sha} to ${PRODUCTION.worker}…`);
const deploy = run(npx, ['opennextjs-cloudflare', 'deploy', '-c', PRODUCTION.config, '--', '--message', `release ${result.sha}`, '--tag', result.sha.slice(0, 12)],
  { shell: process.platform === 'win32' });
process.stdout.write(deploy.stdout ?? ''); process.stderr.write(deploy.stderr ?? '');
if (deploy.status !== 0) { console.error('Deploy failed.'); process.exit(1); }
const version = /Current Version ID:\s*([0-9a-f-]{36})/.exec(deploy.stdout ?? '')?.[1] ?? 'unknown (see output above)';
console.log(`\nRELEASED ${result.sha}\nWorker ${PRODUCTION.worker} version ${version}\nRecord both in docs/CLOUDFLARE-MIGRATION.md.`);
