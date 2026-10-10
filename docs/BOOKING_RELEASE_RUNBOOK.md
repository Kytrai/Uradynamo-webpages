# Booking / calendar release runbook

Release of the recurring calendar, admin calendar and customer multi-appointment
booking (migration `0005_recurring_calendar.sql` + Worker code) to the existing
production Worker `uradynamo-webpages`. Complements docs/DEPLOYMENT.md.

Values (secrets, passwords, exported data) never go into this file, git, chat or
a terminal transcript. Commands below are PowerShell on Windows; Git must be on
`PATH` for `npm run release:production` (its guard runs `git`):

```powershell
$env:Path = "C:\Program Files\Git\cmd;$env:Path"
```

## Facts this runbook relies on (verified in the release-candidate run)

| Fact | Evidence |
| --- | --- |
| Production D1 `uradynamo-prod` has exactly one pending migration: `0005_recurring_calendar.sql` | `wrangler d1 migrations list DB --remote -c wrangler.production.jsonc` |
| 0005 is additive: new tables/indexes/triggers + 3 nullable `bookings` columns; no row is updated or deleted | upgrade test, 16 legacy tables compared row-for-row (local + real D1 preview) |
| A failing migration file is atomic on real D1: error + non-zero exit, **not** recorded in `d1_migrations`, **no** partial objects | disposable remote D1 with a deliberately broken copy of 0005 |
| The pre-calendar Worker keeps working on the 0005 schema (new columns nullable, new triggers inert until blocks exist) | schema analysis; legacy rows unchanged; old code never touches new tables |
| The new Worker requires 0005 (it queries the new tables) | → **migrate first, then deploy** |
| D1 has **no automatic down-migration**. Recovery = Time Travel restore or restore-forward | Cloudflare D1 |
| Turnstile widget "UraDynamo production" accepts `uradynamo-webpages.t3jato02.workers.dev`, `uradynamo.fi`, `www.uradynamo.fi`; the server also requires `hostname == APP_BASE_URL` host and the right action | widget API listing; `security.ts` |
| Rollback target: the version recorded in step 2 *and verified to run the expected SHA*. Note: `ee26e4ff` is NOT pre-calendar (it is the Workers Build of `9beb316`) | `wrangler deployments list` |

## Known risks to decide before releasing

1. **Worker CPU limit (Error 1102)**. Server-rendered pages intermittently fail with
   Cloudflare *Error 1102 "Worker exceeded resource limits"*. Measured with plain GETs
   on 2026-10-07: current production `/` 9/30, RC preview `/` 15/30, `/ajanvaraus`
   0/30 on both (but seen 3× during browser runs). This is pre-existing and not
   caused by the booking release. It matches the Workers **Free** plan's 10 ms CPU
   limit. Check the plan in the dashboard (Workers & Pages → Plans). On Workers
   **Paid** the default limit is 30 s and this class of failure disappears.
   Recommended before announcing online booking.
   Confirmed still Free on 2026-10-07 (an explicit `limits.cpu_ms` on the preview
   was rejected: "CPU limits are not supported for the Free plan", code 100328).
   Free-plan baseline on the preview (`tests/release/cpu-verify.mjs`, Cloudflare
   tail `cpuTime`): 263/550 requests ended in 1102. Successful renders used
   `/` median ≈100 ms / p95 ≈640 ms / max 1 066 ms CPU, `/ajanvaraus` p95 ≈110 ms /
   max 235 ms, `/api/admin/calendar` median 3 ms. All of these are far above 10 ms
   and far below Paid's 30 000 ms. After a burst of CPU kills, admin pages also
   returned 500 (`adapterFn is not a function` in the OpenNext routing handler).
   The same pages returned 30/30 OK without a preceding burst, which is consistent
   with isolates killed mid-initialisation. **Re-check after the upgrade** (pass = 0×1102,
   no 5xx):
   ```powershell
   npx wrangler deploy -c wrangler.rc-preview.jsonc   # same canonical build, preview only
   $env:PREVIEW_BASE_URL = "https://uradynamo-rc-preview.t3jato02.workers.dev"
   node tests/release/cpu-verify.mjs uradynamo-rc-preview
   ```
2. **Calendar-revision false conflicts (ACCEPTABLE_V1)**. Two *group/series*
   creations committing at the same moment: the second fails with 409 and all its
   times are reported as taken, although they are free (local: 10/15 concurrent
   group pairs). Single + single and single + group: 0/20 each. Nothing is ever
   double-booked and nothing partial is created. The customer sees "…ei ole enää
   vapaa", presses "Tarkista uudelleen" (the times re-check as free) and confirms
   again. Retry is safe: new idempotency key, nothing was written. Very unlikely at
   this site's volume. Follow-up: one server-side retry when the batch fails on
   `CALENDAR_CHANGED` and a fresh conflict check is clean.
3. **Automated public smoke stops at Turnstile**. Real (managed) Turnstile does not
   clear automated browsers, and there is deliberately no bypass on public hosts.
   Steps 8–9 below are therefore done by a person.

4. **Contact → booking handoff** links carry only `?luo=varaus&yhteys=<contact id>`;
   the details come from `GET /api/admin/contacts/:id` behind the admin session.
   No customer name, email, phone or message text is put in any URL.

## Automatic production release (normal path)

Model: **merge or push to `main` → Workers Builds build → quality gates → automatic deploy
→ production smoke** (automatic rollback on an application failure). No manual approval.

### Cloudflare settings (Workers & Pages → `uradynamo-webpages` → Settings → Builds)

| Setting | Value |
| --- | --- |
| Git repository | `arcticpearl-tech/Uradynamo-webpages` (stays connected) |
| Production branch | `main` (the old working branch `ccr-e59b745f-7jl4vp` is still allowed by the guard until retired) |
| Root directory | `/` |
| Build command | `npm run ci:production:build` |
| Deploy command | `npm run ci:production:deploy` |
| Build token permissions | default Workers Builds token **plus D1 read** (the guard reads `d1_migrations` and `d1 info`) |

`ci:production:build` = `npm run typecheck && npm run lint && npm test && opennextjs-cloudflare build -c wrangler.production.jsonc`.
`ci:production:deploy` = `scripts/release-production.mjs --ci-deploy`:
guard → `opennextjs-cloudflare deploy -c wrangler.production.jsonc` → 15 s → `scripts/production-smoke.mjs`.
Both use `wrangler.production.jsonc`, so the production D1, R2, queue (producer +
consumer), cron and `APP_BASE_URL` bindings are exactly the production ones. Secrets are
not in the config; they stay as set on the Worker.

Set or check them from this machine with the scoped token (below):

```powershell
node scripts/cloudflare-builds.mjs status      # triggers, commands, recent builds
node scripts/cloudflare-builds.mjs configure   # sets the two commands on the production trigger
node scripts/cloudflare-builds.mjs logs <build-uuid>
```

### Workers Builds API token (owner, once)

The Wrangler OAuth login has no Builds scope, so the Builds API needs a scoped API token:

1. Cloudflare dashboard → My Profile → **API Tokens** → *Create Token* → *Create Custom Token*.
2. Name `uradynamo-workers-builds-config`. Permissions (Account, account
   `16945ab3a63add670c69246f14f317a5` only): **Workers Builds Configuration: Edit**,
   **Workers Scripts: Read**. No zone permissions. Optional TTL (e.g. 90 days).
3. Store it in your user environment, never in a file, chat or the repo
   (PowerShell, then open a new terminal):
   `[Environment]::SetEnvironmentVariable("CLOUDFLARE_BUILDS_API_TOKEN", (Read-Host -AsSecureString "token" | ConvertFrom-SecureString -AsPlainText), "User")`
4. Revoke it in the same dashboard page when no longer needed.

### What the guard refuses in CI (fails the build, nothing deployed)

- a branch other than `main` / `ccr-e59b745f-7jl4vp`, or another Cloudflare account;
- a checked-out commit different from the built commit; tracked files changed by the build;
- a production config that does not name the pinned Worker / account / D1, or contains test overrides;
- **production D1 missing any migration in `migrations/`** (or unreadable), or having migrations the code does not know.

### Releases that need a D1 migration (the only manual step)

1. Merge the change. Its build stops at the guard with "PRODUCTION DEPLOY BLOCKED:
   Application requires migration NNNN…"; production stays on the previous version.
2. Back up and apply the migration (sections 2–5 of the release order below, with
   `-c wrangler.production.jsonc`).
3. Re-run the failed build (dashboard → Builds → *Retry*), or push the next commit. The guard now passes.

### After every automatic release

The deploy log ends with `RELEASE OK: <sha> live as <version>` and the smoke results.
`SMOKE FAILED (application)` → it rolled back to the previous version (log says which).
`SMOKE INCONCLUSIVE: only Cloudflare Error 1102` → known Free-plan CPU limit, not rolled back; check the site.
Read-only check any time: `npm run smoke:production`.

### Incident 2026-10-07 (why the guard exists)

Workers Builds deployed every push of the working branch to production while the deploy
command used the root config; calendar code reached production before migration 0005
(booking-times API 503) and later an unverified tip replaced the verified release. The
root `wrangler.jsonc` was then made local-only, which made those builds fail closed, and
the release moved to the guarded commands above.

## Owner emergency release (manual, exceptional)

Use only if Workers Builds is unavailable. Same checks plus explicit authorisation.

### Manual release order

### 1. Verify the canonical SHA

```powershell
git fetch origin
git rev-parse origin/ccr-e59b745f-7jl4vp        # = the approved release SHA
git worktree add --detach C:\dev\ur-release <SHA>   # clean tree, never the working copy
cd C:\dev\ur-release
npm ci
npm run typecheck; npm run lint; npm test
npm run build:cloudflare
node tests/release/rc-db-verify.mjs            # fresh + upgrade + invariants, local only
```

All must pass. `git status` must be clean (the deploy preflight refuses a dirty tree).

### 2. Back up production D1 (before anything else)

```powershell
npx wrangler d1 time-travel info uradynamo-prod     # WRITE DOWN the bookmark + UTC time
npx wrangler d1 export uradynamo-prod --remote --output C:\secure\uradynamo-prod-YYYYMMDD-HHMM.sql
```

The export contains customer data: store it outside git, encrypted/private, delete
when no longer needed. Record the counts you will compare after migrating:

```powershell
npx wrangler d1 execute DB --remote -c wrangler.production.jsonc --command "SELECT (SELECT count(*) FROM bookings) b, (SELECT count(*) FROM bookings WHERE status='confirmed') c, (SELECT count(*) FROM booking_slot_locks) l, (SELECT count(*) FROM email_outbox) o, (SELECT count(*) FROM audit_log) a"
```

### 3. Inspect migration status

```powershell
npx wrangler d1 info uradynamo-prod                 # jurisdiction eu, expected id
npx wrangler d1 migrations list DB --remote -c wrangler.production.jsonc         # must list ONLY 0005_recurring_calendar.sql
```

Anything else listed → stop and investigate.

### 4. Apply migrations

```powershell
npx wrangler d1 migrations apply DB --remote -c wrangler.production.jsonc
```

Non-zero exit → go to **Database recovery / migration failed**. Do not deploy.

### 5. Verify schema

```powershell
npx wrangler d1 execute DB --remote -c wrangler.production.jsonc --command "SELECT name FROM d1_migrations ORDER BY id"
npx wrangler d1 execute DB --remote -c wrangler.production.jsonc --command "SELECT type,name FROM sqlite_master WHERE name IN ('booking_series','booking_groups','booking_series_exceptions','availability_blocks','availability_block_series','availability_block_exceptions','booking_no_block_overlap','booking_no_recurring_block_overlap','block_no_booking_overlap','block_series_no_booking_overlap','bookings_series','bookings_group') ORDER BY type,name"
npx wrangler d1 execute DB --remote -c wrangler.production.jsonc --command "PRAGMA quick_check"          # ok   (integrity_check is not allowed on D1)
npx wrangler d1 execute DB --remote -c wrangler.production.jsonc --command "PRAGMA foreign_key_check"    # no rows
npx wrangler d1 execute DB --remote -c wrangler.production.jsonc --command "SELECT count(*) n FROM bookings WHERE series_id IS NOT NULL OR group_id IS NOT NULL OR occurrence_index IS NOT NULL"   # 0
```

Expect 12 objects in the second query, and the step-2 counts unchanged.
The pre-calendar Worker is still serving and keeps working on this schema.

### 6. Deploy the Worker

```powershell
$env:URADYNAMO_PRODUCTION_RELEASE = "YES"
$env:URADYNAMO_RELEASE_SHA = "<full approved SHA>"   # must equal HEAD of this clean worktree
npm run release:production:check   # all guards, no build/deploy
npm run release:production         # guards → build → same-SHA recheck → deploy (message "release-<SHA>")
```

Record the printed **Current Version ID** with the commit SHA (docs/CLOUDFLARE-MIGRATION.md).

### 7. Verify health

```powershell
curl.exe -s https://uradynamo-webpages.t3jato02.workers.dev/api/health          # {"ok":true}
curl.exe -s https://uradynamo-webpages.t3jato02.workers.dev/api/config          # emailConfigured true, production sitekey
npx wrangler deployments list --name uradynamo-webpages                          # new version at 100%
```

Use `https://uradynamo.fi` instead once the domain is attached (APP_BASE_URL decides
which host accepts POSTs and Turnstile tokens).

### 8. Single-booking smoke (real browser, your own mailbox)

`/ajanvaraus` → service → a date ≥ 2 days ahead → one time → own name/email → confirm.
Expect: confirmation page; **one** customer email (with .ics); **one** owner email.

### 9. Multi-booking smoke

"Valitse useampi aika" → two times on two dates (change date/month in between) →
"Valitut ajat" lists both → details once → "Vahvista 2 aikaa".
Expect: confirmation lists both; **one** customer email listing both times and
"Ajat (2)"; one owner email. In the admin calendar both rows carry the same group.

### 10. Admin calendar smoke

Sign in → `/admin/kalenteri` → week view loads with the two smoke bookings →
create a weekly series (3 times, preview "Luodaan 3 aikaa") → open one occurrence
("Kuuluu sarjaan") → cancel **one** occurrence, then cancel **another one** of the
same series (regression for the fixed 2nd-cancel defect) → the rest stays.
Create and remove a one-off block. Finally cancel all smoke bookings/series
(cancellation emails go to your own address).

### 11. Inspect outbox / queue

`/admin` outbox view: smoke messages `sent`, nothing `failed`/`uncertain`.

```powershell
npx wrangler queues info uradynamo-email-dlq        # no messages
```

### 12. Verify Turnstile

- `/api/config` site key is the "UraDynamo production" widget key.
- The host in `APP_BASE_URL` is in that widget's hostname list.
- Steps 8–9 succeeded (a token from the wrong host/action is rejected server-side).
- Local test overrides (`TURNSTILE_VERIFY_URL`, `RESEND_API_URL`) are ignored on any
  non-loopback `APP_BASE_URL`; they must not be set in production anyway:
  `npx wrangler secret list --name uradynamo-webpages` must not list them.

### 13. Monitor immediate errors (30–60 min)

```powershell
npx wrangler tail uradynamo-webpages --status error
```

Watch for 5xx on `/api/booking*` and `/api/admin/*`, `server.exception` log events,
outbox `failed`, DLQ growth. Spot-check the calendar once more.

## ROLLBACK APPLICATION

Roll back only to a **recorded, verified** version (deploy logs print `RELEASE OK … live as <version>`). Workers Builds history also contains failed or unverified uploads; never promote one of those.

Return the Worker to the previous version. Data and bindings are untouched.

```powershell
npx wrangler deployments list --name uradynamo-webpages
npx wrangler rollback <previous-version-id> --name uradynamo-webpages --message "rollback booking release"
```

Rolling back code does **not** require rolling back the schema: the pre-calendar
code runs on the 0005 schema. Recurring/group occurrences are ordinary `bookings`
rows, so they still occupy their times; one-off/recurring blocks are still enforced
by database triggers (old code reports such a time as taken). The old admin simply
cannot show series/blocks or cancel series. Re-deploy the release when fixed.

## DATABASE RECOVERY

There is **no automatic schema rollback** in D1 and no down-migration in this repo.

### Migration failed (step 4 exited non-zero)

Verified behaviour on real D1: the failed file is applied atomically. Nothing from
it remains and it is **not** recorded in `d1_migrations`.

1. Do **not** deploy. Production keeps running the old Worker on the old schema.
2. Confirm: `wrangler d1 migrations list DB --remote -c wrangler.production.jsonc` still lists 0005;
   `SELECT name FROM sqlite_master WHERE name = 'booking_series'` returns nothing.
3. Fix forward: understand the error, correct the migration in a new commit (it was
   never applied, so changing it is allowed), re-run the RC verification, apply again.

### Migration applied, but data or behaviour is wrong

Preferred: **restore-forward**. Roll back the Worker (above) if needed, write a new
migration `0006_…` that corrects the problem, verify it with
`tests/release/rc-db-verify.mjs`, apply, re-deploy.

Last resort: **Time Travel restore** to the bookmark recorded in step 2.

```powershell
npx wrangler d1 time-travel info uradynamo-prod           # record the CURRENT bookmark first
npx wrangler d1 export uradynamo-prod --remote --output C:\secure\before-restore.sql
npx wrangler rollback <pre-release-version-id> --name uradynamo-webpages   # old code FIRST (new code needs 0005)
npx wrangler d1 time-travel restore uradynamo-prod --bookmark=<step-2 bookmark>
```

A restore rewinds **everything** after the bookmark, including real customer
bookings and cancellations made since the release. Before restoring, list them from
the `before-restore.sql` export / admin and re-enter or contact those customers.
The current bookmark printed by the restore lets you undo the restore itself.

## Release-candidate preview (temporary, delete after sign-off)

Preview resources created for verification only (none is used by production):
Worker `uradynamo-rc-preview`, D1 `uradynamo-rc-preview`, R2 `uradynamo-media-rc-preview` (eu),
queues `uradynamo-email-rc-preview` + `-dlq`, Turnstile widget "UraDynamo RC preview (temporary)".
Config: `wrangler.rc-preview.jsonc` (untracked). Smoke: `playwright.preview.config.ts`.

Preview admin smoke needs a session (admin login is Turnstile-gated): insert a
password-session row for a preview-only admin account into the **preview** D1
(`token_hash` = SHA-256 of a random 64-hex token, 3 h expiry) and write the token as
the `__Host-uradynamo_session` cookie to `test-results/admin-e2e/.auth/admin.json`,
plus `{token,csrf}` to `.wrangler/rc/preview-session.json`. Never do this on production.

```powershell
npx wrangler delete --name uradynamo-rc-preview
npx wrangler d1 delete uradynamo-rc-preview
npx wrangler r2 bucket delete uradynamo-media-rc-preview --jurisdiction eu
npx wrangler queues delete uradynamo-email-rc-preview
npx wrangler queues delete uradynamo-email-rc-preview-dlq
# Turnstile widget: Cloudflare dashboard → Turnstile → "UraDynamo RC preview (temporary)" → Delete
```
