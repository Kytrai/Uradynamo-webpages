# Production release runbook

UraDynamo production = Cloudflare Worker `uradynamo-webpages`, D1 `uradynamo-prod`
(`00ef88e3-ae18-4769-9624-896b0d754316`), R2 `uradynamo-media-prod`, queue
`uradynamo-email-prod` (DLQ `uradynamo-email-dlq`), account `16945ab3a63add670c69246f14f317a5`.
Policy for people and agents: AGENTS.md. Resources and secrets: docs/DEPLOYMENT.md.

Never put secrets, tokens, passwords or exported data in this file, git, chat or logs.
Commands are PowerShell; Git must be on `PATH` for the release scripts.

## 1. Normal release: automatic from `main`

**Merge or push to `main` → Cloudflare Workers Builds → quality gates → guarded deploy →
production smoke.** No manual deployment step.

| Stage | Command (Workers Builds) | What it does | On failure |
| --- | --- | --- | --- |
| Build | `npm run ci:production:build` | `typecheck` → `lint` → full unit suite (`npm test`) → `opennextjs-cloudflare build -c wrangler.production.jsonc` | build fails, nothing deployed |
| Deploy: guard | `npm run ci:production:deploy` (`scripts/release-production.mjs --ci-deploy`) | refuses unless: Workers Builds (`WORKERS_CI=1`) on branch **`main`**, production account, checked-out commit = built commit, no tracked changes, `wrangler.production.jsonc` names the pinned Worker/account/D1 and has no test overrides, the Worker and D1 exist, **production D1 has exactly the migrations in `migrations/`** | build fails, nothing deployed |
| Deploy | same | `opennextjs-cloudflare deploy -c wrangler.production.jsonc -- --message release-<sha> --tag <sha12>` | build fails; live traffic not switched |
| Smoke | same | 15 s, then `scripts/production-smoke.mjs`: home, booking page, health, config (Turnstile + email on), booking services, booking-times API, admin login, admin redirect, admin API 401 | see §3 |

`wrangler.production.jsonc` carries the production D1, R2, queue producer + consumer,
cron and `APP_BASE_URL`; secrets stay on the Worker. The root `wrangler.jsonc` is
local/CI only and cannot deploy. A successful release ends with
`RELEASE OK: <sha> live as <version>` in the build log.

## 2. Failed build

Any failing gate, guard check or deploy step marks the build failed (red
"Workers Builds: uradynamo-webpages" check on the commit) and **the live version is
unchanged**. Read the log:

```powershell
node scripts/cloudflare-builds.mjs status            # recent builds with outcome
node scripts/cloudflare-builds.mjs logs <build-uuid>
```

Fix on a branch, merge to `main`; the next build releases. To re-run the same commit:
dashboard → Workers & Pages → `uradynamo-webpages` → Deployments/Builds → *Retry*.

## 3. Production smoke and automatic rollback

- All checks pass → `RELEASE OK`.
- An **application** failure (wrong status or content, e.g. 500, missing booking
  times, admin API not refusing) → the script rolls back to the version that was live
  before this deploy (`wrangler rollback <previous>`), prints `ROLLED BACK to …` and fails
  the build. The failed release is not left live.
- Only **Cloudflare Error 1102** (Free-plan CPU limit) after 8 retries per check →
  `SMOKE INCONCLUSIVE`, the build fails, **no rollback** (an older version hits the same
  limit). Check the site; retry the smoke with `npm run smoke:production`.
- No previous version or a failed rollback → `INVESTIGATE NOW` in the log; go to §6.

Read-only smoke any time: `npm run smoke:production`.

## 4. Releases that need a D1 migration (controlled manual step)

Migrations are never applied by the pipeline. Code that needs a new migration is
blocked by the guard ("PRODUCTION DEPLOY BLOCKED: Application requires migration NNNN …,
but production D1 is at MMMM") and production stays on the previous version.

1. Merge the change; its build is blocked as above.
2. Back up: `npx wrangler d1 time-travel info uradynamo-prod` (write down the bookmark) and
   `npx wrangler d1 export uradynamo-prod --remote --output C:\secure\uradynamo-prod-<date>.sql`
   (contains customer data: private storage, delete when no longer needed).
3. Inspect: `npx wrangler d1 migrations list DB --remote -c wrangler.production.jsonc`
   must list only the expected new file(s).
4. Apply: `npx wrangler d1 migrations apply DB --remote -c wrangler.production.jsonc`.
   A failing file is atomic on D1 (nothing applied, not recorded); see §6.
5. Verify: `PRAGMA quick_check` (ok) and `PRAGMA foreign_key_check` (no rows) via
   `npx wrangler d1 execute DB --remote -c wrangler.production.jsonc --command "…"`.
6. Re-run the blocked build (*Retry*); the guard now passes and the release continues.

Write migrations additive and backward compatible (the running version must keep
working on the new schema until the new code is live). Verify them first with
`node tests/release/rc-db-verify.mjs` (fresh + upgrade + invariants, local only).

## 5. Emergency release (owner only, exceptional)

Only if Workers Builds itself is unavailable. From a **clean worktree at the exact SHA**
(never the working copy):

```powershell
git worktree add --detach C:\dev\ur-release <full SHA>; cd C:\dev\ur-release; npm ci
$env:URADYNAMO_PRODUCTION_RELEASE = "YES"
$env:URADYNAMO_RELEASE_SHA = "<full SHA>"     # must equal HEAD
npm run release:production:check               # every guard, no build/deploy
npm run release:production                     # same guard → build → deploy → smoke → auto-rollback
```

Without both variables the script refuses; `npm run deploy` is disabled; `--ci-deploy`
refuses outside Workers Builds.

## 6. Rollback

Roll back only to a **recorded, verified** version (a build log `RELEASE OK … live as
<version>` or a version you smoke-tested). Workers history also contains failed or
superseded uploads; never promote one of those.

```powershell
npx wrangler deployments list --name uradynamo-webpages
npx wrangler rollback <version-id> --name uradynamo-webpages --message "rollback: <reason>"
npm run smoke:production
```

Code rollback never needs a schema rollback while migrations are additive (older code
ignores new tables and nullable columns; booking locks and block triggers still
apply). A rollback lasts until the next successful release from `main`.

**Database recovery.** D1 has no automatic down-migration. Prefer restore-forward: roll
back the Worker if needed, add a corrective migration, verify, apply, release. Last
resort, Time Travel (rewinds every booking made since the bookmark: export first and
contact affected customers):

```powershell
npx wrangler d1 time-travel info uradynamo-prod     # record the CURRENT bookmark first
npx wrangler d1 export uradynamo-prod --remote --output C:\secure\before-restore.sql
npx wrangler rollback <version matching the old schema> --name uradynamo-webpages
npx wrangler d1 time-travel restore uradynamo-prod --bookmark=<bookmark>
```

## 7. Checking the Cloudflare Builds settings

Expected (Workers & Pages → `uradynamo-webpages` → Settings → Builds): exactly **one**
trigger, branch **`main`**, build `npm run ci:production:build`, deploy
`npm run ci:production:deploy`, root `/`, repository `arcticpearl-tech/Uradynamo-webpages`,
build token "UraDynamo". The preview Worker `uradynamo-rc-preview` has no trigger; no other
Worker is connected to this repository.

```powershell
node scripts/cloudflare-builds.mjs verify      # exit 1 unless exactly the settings above (needs the config token, §8)
node scripts/cloudflare-builds.mjs status      # triggers + recent builds
node scripts/cloudflare-builds.mjs configure   # re-applies branch main, both commands and root / to the production trigger
```

Change the branch or commands only deliberately; the guard refuses any branch except
`main` even if the trigger is widened.

## 8. API tokens: rotation and removal

| Token | Used by | Needed |
| --- | --- | --- |
| Workers Builds build token "UraDynamo" (Builds settings) | every automatic release (build, guard D1 reads, deploy, rollback) | **yes**, do not delete |
| User token `uradynamo-workers-builds-config` (env `CLOUDFLARE_BUILDS_API_TOKEN`) | only `scripts/cloudflare-builds.mjs` (status/configure/logs) | not for releases; keep only while administering, it expires by itself |
| Wrangler OAuth login on the admin machine | emergency release, rollback, migrations | yes, for manual operations |

Rotate the config token: My Profile → API Tokens → token → *Roll*, then store the new
value only in the user environment:
`[Environment]::SetEnvironmentVariable("CLOUDFLARE_BUILDS_API_TOKEN", (Read-Host -AsSecureString "token" | ConvertFrom-SecureString -AsPlainText), "User")`.
Remove: delete it there and clear the variable:
`[Environment]::SetEnvironmentVariable("CLOUDFLARE_BUILDS_API_TOKEN", $null, "User")`.
The build token "UraDynamo" is rotated from Workers & Pages → `uradynamo-webpages` →
Settings → Builds → API token; re-run a build afterwards to confirm it works.

## Known limitations

- **Error 1102** (Workers Free 10 ms CPU limit): intermittent on server-rendered pages;
  successful renders measured at 100–1 000 ms CPU. Workers Paid removes it. After a burst of
  CPU kills, admin pages may briefly return 500 (isolate killed mid-initialisation).
- **Concurrent group/series bookings** retry a rolled-back `CALENDAR_CHANGED` transaction
  once, with the same idempotency key and fresh service/availability validation. A second
  revision race still returns 409; nothing is double-booked or partially created and the
  customer can re-check and confirm. This behavior requires the readiness retry change;
  verify its deployed SHA before treating it as production behavior.
- Automated public smoke cannot pass real Turnstile; a real booking is a manual check.

## Incident 2026-10-07 (why the guard exists)

Workers Builds deployed every push of a working branch with the root config; calendar code
reached production before migration 0005 (booking-times API 503) and an unverified tip
later replaced the verified release. The root config was made local-only, releases moved to
the guarded commands above, and only `main` may release.

## Preview environment (verification only)

Worker `uradynamo-rc-preview`, D1 `uradynamo-rc-preview`, R2 `uradynamo-media-rc-preview` (eu),
queues `uradynamo-email-rc-preview` (+ `-dlq`), Turnstile widget "UraDynamo RC preview
(temporary)". Config `wrangler.rc-preview.jsonc` (untracked), smoke
`playwright.preview.config.ts`, CPU check `tests/release/cpu-verify.mjs`. Never production.
Delete when no longer needed: `npx wrangler delete --name uradynamo-rc-preview`, then the D1,
R2 bucket (`--jurisdiction eu`) and both queues, and the Turnstile widget in the dashboard.
