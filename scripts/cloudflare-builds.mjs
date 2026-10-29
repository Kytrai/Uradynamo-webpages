// Cloudflare Workers Builds configuration for the production Worker.
// Token: a scoped API token in the CLOUDFLARE_BUILDS_API_TOKEN environment
// variable (never in files, chat or logs). See docs/BOOKING_RELEASE_RUNBOOK.md.
//
//   node scripts/cloudflare-builds.mjs status              triggers + recent builds
//   node scripts/cloudflare-builds.mjs verify              exit 1 unless the settings are exactly the expected ones
//   node scripts/cloudflare-builds.mjs configure           set the production trigger (branch main, commands, root /)
//   node scripts/cloudflare-builds.mjs logs <build-uuid>   one build's log
import { PRODUCTION } from './release-guard.mjs';

export const PRODUCTION_BUILD_COMMAND = 'npm run ci:production:build';
export const PRODUCTION_DEPLOY_COMMAND = 'npm run ci:production:deploy';
export const PRODUCTION_BRANCH = 'main';
export const PRODUCTION_REPO_OWNER = 'Kytrai';
export const PRODUCTION_REPO = 'Uradynamo-webpages';

const token = process.env.CLOUDFLARE_BUILDS_API_TOKEN;
if (!token) {
  console.error('CLOUDFLARE_BUILDS_API_TOKEN is not set. Create the scoped token as described in docs/BOOKING_RELEASE_RUNBOOK.md ("Workers Builds API token").');
  process.exit(2);
}
const API = `https://api.cloudflare.com/client/v4/accounts/${PRODUCTION.accountId}`;
async function cf(path, init = {}) {
  const res = await fetch(`${API}${path}`, { ...init, headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json', ...init.headers } });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || body.success === false) {
    const errs = (body.errors ?? []).map((e) => `${e.code}: ${e.message}`).join('; ');
    throw new Error(`${init.method ?? 'GET'} ${path} -> HTTP ${res.status} ${errs}`);
  }
  return body.result;
}
async function scriptTag() {
  const scripts = await cf('/workers/scripts');
  const s = scripts.find((x) => x.id === PRODUCTION.worker);
  if (!s) throw new Error(`Worker ${PRODUCTION.worker} not found`);
  return s.tag;
}
const show = (t) => ({
  trigger_uuid: t.trigger_uuid, trigger_name: t.trigger_name,
  branch_includes: t.branch_includes, branch_excludes: t.branch_excludes,
  build_command: t.build_command, deploy_command: t.deploy_command, root_directory: t.root_directory,
  repo: t.repo_connection ? `${t.repo_connection.provider_account_name ?? ''}/${t.repo_connection.repo_name ?? ''}` : undefined,
});
/** The trigger that deploys production: the one whose deploy command is not a version upload. */
function productionTriggers(triggers) {
  return triggers.filter((t) => !/versions\s+upload|opennextjs-cloudflare\s+upload/.test(t.deploy_command ?? ''));
}

const [cmd, arg] = process.argv.slice(2);
const tag = await scriptTag();
if (cmd === 'status' || !cmd) {
  const triggers = await cf(`/builds/workers/${tag}/triggers`);
  console.log(`Worker ${PRODUCTION.worker} (tag ${tag}) build triggers:`);
  for (const t of triggers) console.log(JSON.stringify(show(t), null, 1));
  try {
    const builds = await cf(`/builds/workers/${tag}/builds?per_page=8`);
    console.log('\nRecent builds:');
    for (const b of builds) {
      console.log(`  ${b.build_uuid}  ${b.status}/${b.build_outcome ?? '-'}  ${b.created_on}  ${b.build_trigger_metadata?.branch ?? ''} ${String(b.build_trigger_metadata?.commit_hash ?? '').slice(0, 12)}`);
    }
  } catch (e) { console.log(`(builds list unavailable: ${e.message})`); }
} else if (cmd === 'configure') {
  const triggers = await cf(`/builds/workers/${tag}/triggers`);
  const prod = arg ? triggers.filter((t) => t.trigger_uuid === arg) : productionTriggers(triggers);
  if (prod.length !== 1) {
    console.error(`Expected exactly one production trigger, found ${prod.length}. Re-run with the trigger_uuid from \`status\`.`);
    for (const t of triggers) console.error(JSON.stringify(show(t)));
    process.exit(1);
  }
  const before = show(prod[0]);
  const after = await cf(`/builds/triggers/${prod[0].trigger_uuid}`, {
    method: 'PATCH', body: JSON.stringify({ build_command: PRODUCTION_BUILD_COMMAND, deploy_command: PRODUCTION_DEPLOY_COMMAND,
      branch_includes: [PRODUCTION_BRANCH], branch_excludes: [], root_directory: '/' }),
  });
  console.log('Production trigger BEFORE:', JSON.stringify(before, null, 1));
  console.log('Production trigger AFTER :', JSON.stringify(show(after), null, 1));
} else if (cmd === 'verify') {
  const triggers = await cf(`/builds/workers/${tag}/triggers`);
  const problems = [];
  if (triggers.length !== 1) problems.push(`expected exactly 1 trigger, found ${triggers.length}`);
  for (const t of triggers) {
    const s = show(t);
    if (JSON.stringify(t.branch_includes) !== JSON.stringify([PRODUCTION_BRANCH])) problems.push(`${s.trigger_uuid}: branches ${JSON.stringify(t.branch_includes)} (expected ["main"])`);
    if (t.build_command !== PRODUCTION_BUILD_COMMAND) problems.push(`${s.trigger_uuid}: build command "${t.build_command}"`);
    if (t.deploy_command !== PRODUCTION_DEPLOY_COMMAND) problems.push(`${s.trigger_uuid}: deploy command "${t.deploy_command}"`);
    if (t.root_directory !== '/') problems.push(`${s.trigger_uuid}: root "${t.root_directory}"`);
    if (t.repo_connection?.provider_account_name !== PRODUCTION_REPO_OWNER || t.repo_connection?.repo_name !== PRODUCTION_REPO) {
      problems.push(`${s.trigger_uuid}: repository "${s.repo}" (expected "${PRODUCTION_REPO_OWNER}/${PRODUCTION_REPO}")`);
    }
    console.log(JSON.stringify(s));
  }
  if (problems.length) { console.error(['BUILD SETTINGS NOT AS EXPECTED:', ...problems.map((p) => `- ${p}`)].join('\n')); process.exit(1); }
  console.log(`BUILD SETTINGS OK: one trigger, branch main, ci:production:build / ci:production:deploy, root /, repo ${PRODUCTION_REPO_OWNER}/${PRODUCTION_REPO}`);
} else if (cmd === 'logs' && arg) {
  const logs = await cf(`/builds/builds/${arg}/logs`);
  const lines = logs?.lines ?? logs ?? [];
  for (const l of lines) console.log(Array.isArray(l) ? l.join(' ') : (l.message ?? JSON.stringify(l)));
} else {
  console.error('usage: node scripts/cloudflare-builds.mjs status | verify | configure [trigger_uuid] | logs <build-uuid>');
  process.exit(2);
}
