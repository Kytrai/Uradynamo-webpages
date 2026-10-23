# UraDynamo — production completion audit, 19.10.2026

## Binding infrastructure requirement (owner instruction, 20 October 2026)

Cloudflare Workers Free is a permanent production constraint. The acceptance budget is 10 ms CPU per invocation. Workers Paid and new paid services are excluded solutions. Booking locks, authentication, Turnstile, email delivery and customer functionality must not be weakened to meet this budget. HTTP 200 alone does not prove compliance: CPU and invocation outcome must be measured together, including cold requests.

The findings below retain the scope and timestamps of the 19 October audit. Read-only verification on 20 October confirms the subsequently approved production release is now d66036f38b8ee079793bff41fcb51349c1041a88, Worker version f13a557a-c9cf-4131-aad0-bc6e531fffc2 (100%). This optimization task does not reverse that historical release approval or the completed footer correction. New optimization work is isolated in branch optimize/workers-free; no production merge or deployment is authorized by this task before optimizations and regressions are ready.

## Decision

### 23 October development verification checkpoint

Workers Free and Pages Free remain mandatory; neither paid services nor GitHub Actions are used by CMS publication. Production, DNS and billing have not been changed by this work.

Candidate `9565c6bc89671cc9a7d8687256f6bf06daef7566` passed [CI](https://github.com/arcticpearl-tech/Uradynamo-webpages/actions/runs/39773138833) and [the full readiness workflow](https://github.com/arcticpearl-tech/Uradynamo-webpages/actions/runs/39773220866): 347 unit/integration tests, 220 public browser cases, 19 booking cases, 26 admin cases, migration/race checks, security gate, and mobile/desktop Lighthouse budgets (20 runs each). Existing project/device selection accounts for 1/15/13 skipped browser cases; these are not new failure waivers. The three previously failing booking/admin browser scenarios pass in this Linux run.

Real Pages RC evidence now proves automatic publication, coalescing two edits into one build, intentional build failure, automatic successful retry, and preservation of the previous working publication. An already-open browser navigated to the new revision without JavaScript/asset errors. All 11 static public routes, contact topic preselection and live booking configuration/service requests passed a deployed-preview browser check. CMS publication did not deploy Worker code: RC version `eeeaf7a6-fda0-4079-839f-e5d6fef0152d` remained unchanged across publications.

The 20-minute build watchdog was tested using an isolated 23-minute-old job fixture, followed by an exhausted application-budget fixture. Both preserved the active publication; the real 500-build provider quota was not exhausted. Retry and next-month quota behavior also have D1 integration coverage.

CPU acceptance remains **incomplete**. Admin HTML fell from 30–699 ms to 1–5 ms with live session authorization. The subsequent verified public load run received **60/60 CPU samples**, including concurrency 5: home 2–5 ms, service pages 1–4 ms, booking/contact 1–3 ms and login 0–1 ms, with no Error 1102 (`test-results/cpu/public-verified-load.json`). On candidate `9d2b16a`, all 50 protected admin API samples were below 10 ms (maximum 6 ms); cold CMS-content access fell from 53 ms to 2 ms (`cold-admin-api.json`). Availability still had a 12 ms sample and requires further optimization and remeasurement. These measurements do not validate subsequent uncommitted changes. Do not merge or release production on the strength of this checkpoint.

Additional measured constraint: the existing PBKDF2-SHA256 (100,000 iterations) verification was exercised through the authenticated account endpoint using only a temporary RC fixture. One verification returned the expected 403 in 35–37 ms CPU; two verifications returned the expected password-reuse 422 in 69–107 ms. All six CPU samples were received. No password/account change occurred. This is a credential-computation measurement, not a successful Turnstile-gated login measurement. Its current synchronous computation does not fit the ordinary Worker Free 10 ms budget; reducing its security parameters is excluded. The owner has now explicitly approved private password computation using **SQLite Durable Objects Free**, whose documented per-request budget is 30 seconds. Development now routes password hashing/checking and unknown-account timing equalization through private RPC, retaining 100,000 iterations. Missing binding or RPC/quota failure returns 503 without native CPU fallback. D1 identities, sessions, lockouts, authorization and Turnstile remain in their existing handlers. The namespace uses SQLite migration `password-crypto-v1`, with no password storage or public HTTP endpoint. This change is **not yet remotely deployed or CPU-verified**. [Cloudflare limits](https://developers.cloudflare.com/durable-objects/platform/limits/), [Free quotas and fail-closed exhaustion](https://developers.cloudflare.com/durable-objects/platform/pricing/).

The Next 16.4.1 security update passed CI (`39943189596`, 348 tests), but readiness `39943196727` exposed SSR incompatibility in OpenNext 1.20.8. The development adapter update to 1.20.13 and the nested glob security override require lock refresh, complete regressions and a new preview build. A tool approval-review usage limit currently blocks escalated operations; this is not a passing release gate. No production, DNS or billing change is authorized or performed.

Later 23 October checkpoint: `7e14dd7da2e9aa19b32a4845cde1c4b3bf6a9da5` passed CI `39981486343` (**352/352**, 24 files, types/lint/migrations/Cloudflare build) and the readiness fast/security gate. OpenNext 1.20.13 restores the runtime smoke; browser readiness `39981487494` is still running. The temporary tool-approval usage block expired and the lock refresh/security gate passed. A local full-suite repetition under memory pressure timed out initializing one workerd group (333 passed, 19 skipped); it is not counted as a pass. The same SHA's isolated CI suite passed all 352.

Only RC preview was deployed, version `23bef0c5-47d9-43c4-9a28-ff8eb9e5b35d`, with SQLite `PasswordCrypto`, startup 76 ms, gzip bundle 2715.45 KiB. Actual private password RPC works: one verification now uses **6–11 ms** of caller Worker CPU (previously 35–37), two verifications **5–7 ms** (previously 69–107). All 6 events were received, with expected 403/422 and no account mutation; the cold 11 ms sample still fails the strict Free gate. This is still not a successful real-Turnstile login measurement. Availability remains FAIL: one day 7–16 ms; 28 days 9–14 ms (10/10 events, HTTP 200). Ordinary admin shells remain 1–5 ms, but full profiling exposed draft-preview SSR **30–393 ms** and booking deep-link rendering **28–64 ms**, plus one 15 ms outbox API outlier. No false PASS is inferred from HTTP success.

The next development diff batches the public availability service/status/settings reads, replaces per-request date-schema construction with the existing strict calendar-date validator, converts draft previews to identity-free static shells using live authenticated APIs and the existing view components, and reuses the bookings shell for its identical legacy deep-link UI. Drafts are never packaged into static assets; only the selected preview page uses draft content, surrounding pages use current published content. Live page authorization, forced password changes, API authorization, sanitizer and no-store headers remain. Targeted availability regressions: 43 PASS; preview/auth/content regressions: 37 PASS. New browser coverage checks all nine preview variants, fresh draft reload and surrounding published content. This diff needs complete CI/E2E, actual browser navigation checks and new CPU measurements before acceptance.

The account endpoint also batches its unchanged 10-attempt/15-minute rate-limit increment with the fresh current-user read, after bounded body parsing and live session/CSRF/origin checks. The snapshot is an internal server argument, never client-supplied, and is not cached across requests. The rate-limit count is checked before using its read result. Combined account/security/admin-gate regressions: **85/85 PASS**. Types and targeted lint passed. The Next-only Node test shim is not used by the real workerd RPC tests.

Candidate `7cac09db27010092e7eaf67beead927676d9ebae` passed CI `39984883521` (**353/353**, 24 files, types/lint/migrations/build). In deployed RC version `db67e1b9-0818-46c8-be5a-52c75fdfe391`, all nine preview layouts, actual draft/API consistency, 111 private no-store API responses, anonymous denial, retained booking deep-link URL and client back navigation passed the real browser proof. The complete password component run is now **6/6 PASS**: one verification 3–6 ms, two 2–3 ms (`batched-do-credentials.json`). The static admin run observed 73/75 CPU events, all 0–4 ms (preview 1–2 ms, deep link 1 ms); two missing events prevent a complete PASS. Availability observed 9/10 events: warm one-day requests 2 ms, 28 days 4–9 ms, but a cold 11 ms sample still fails. Saved-log retrieval is unavailable with the current OAuth permissions (403); missing values are not inferred.

Readiness `39981487494` passed its functional browser suites and mobile Lighthouse budgets but failed desktop contact-page CLS (median 0.1273, limit 0.1); it is not green. The next diff keeps the entire contact form in initial HTML and suspends only the invisible query-topic reader, retaining Turnstile and topic preselection. It adds a no-JavaScript initial-form browser regression. Pure Intl timezone formatting is prepared from a fixed public instant at isolate startup to reduce the remaining cold availability cost; no availability data is cached. Time regressions: 12 PASS; types/lint PASS. The CPU collector gains a secondary sample header, sanitized diagnostic counts and an allowlisted single-route mode; completeness and the <10 ms gate remain mandatory. This newer diff still needs full CI/E2E, Lighthouse and preview CPU verification.

The 23 October security gate also identified newly published Next.js advisories affecting 16.3.8. The development dependency update targets Next.js and eslint-config-next 16.4.1, the patched release; it requires a new full regression run. No production advisory is allowlisted or waived. [Upstream patched versions](https://github.com/advisories/GHSA-673q-mjm6-r5xr).

### 21 October implementation update

The owner approved development of the Cloudflare Pages Free publication architecture and removed the five-minute completion requirement. Automatic publication, durable D1 jobs, coalescing, retry, visible admin status and preservation of the previous working release remain mandatory. No production, DNS or billing changes are authorized.

Implementation and current incomplete validation are documented in [PAGES_PUBLICATION_IMPLEMENTATION_2026-10-21.md](PAGES_PUBLICATION_IMPLEMENTATION_2026-10-21.md). The isolated Pages project uradynamo-content-rc now exists; this alone is not proof of successful CMS publication. Current full-test, browser, actual Pages failure/retry and post-change CPU acceptance are still pending. The candidate is NOT production-ready.

### 20 October update: automatic static CMS publication

The owner accepts delayed public CMS content, with an automatic publication target of at most five minutes. GitHub Actions must not be used for CMS publication. Investigate Cloudflare-native free services, including Pages Free, before architecture changes. Retry, an admin-visible error/status, preservation of the previous working version, and no Worker application-code deployment for each CMS edit are required. Booking availability, booking creation/confirmation, authentication and admin data must remain authoritative and uncached.

The feasibility review is in [CLOUDFLARE_FREE_PUBLICATION_FEASIBILITY_2026-10-20.md](CLOUDFLARE_FREE_PUBLICATION_FEASIBILITY_2026-10-20.md). Pages can run the renderer outside the Workers CPU budget, but its 500 builds/month and one concurrent build do not establish an unconditional five-minute deadline. No Pages project or publication architecture has been deployed. A read-only account check found no existing Pages projects.

Current local optimization validation: 332 unit tests PASS; typecheck/lint/build PASS; public browser suite 220 PASS, zero failures, one intentional skip. The latest booking suite has two unresolved failures and admin has one. Public content routes still use dynamic rendering; static publication and post-change remote CPU/load acceptance are pending. The optimization candidate is not release-ready. Historical results below must not be read as validation of this candidate.

The release acceptance gate fails on the existing production deployment. Three ordinary browser navigations returned HTTP 503 / Cloudflare Error 1102 on 19 October. Cloudflare GraphQL independently reports three `exceededResources` invocations in the same window. A fourth production browser test failed on a Turnstile cross-origin frame error in WebKit. No production application deployment, migration, booking submission or CMS edit was performed during this audit. Production GET availability checks update the application's normal rate-limit counters; they are not literally free of every database write.

The footer correction is preserved in draft PR [#7](https://github.com/arcticpearl-tech/Uradynamo-webpages/pull/7), commit `b9b46eb24c080493b9a544926fdc0700a5732d25`. It must not be promoted while the production acceptance gate is red. Domain activation and final customer photographs are excluded from the decision.

```text
URADYNAMO_FINAL_RELEASE = FAIL

MAIN_SHA = 486f2f158aff99585f6bc5a52e36a6b0f1aca7e1
ORIGIN_MAIN_SHA = 486f2f158aff99585f6bc5a52e36a6b0f1aca7e1
PRODUCTION_SHA = 486f2f158aff99585f6bc5a52e36a6b0f1aca7e1
MAIN_EQUALS_PRODUCTION = YES
CANDIDATE_RELEASE_SHA = b9b46eb24c080493b9a544926fdc0700a5732d25

PR6_STATUS = MERGED (2026-10-11)
OPEN_RELEVANT_PRS = #7, DRAFT
UNMERGED_RELEVANT_BRANCHES = audit/final-production-2026-10-12
UNMERGED_RELEASE_COMMITS = b9b46eb24c080493b9a544926fdc0700a5732d25

MIGRATION_0006 = APPLIED IN PRODUCTION; PRESENT IN MAIN
DATABASE_SCHEMA = MATCH, 68/68 objects; quick_check OK; foreign_key_check empty
PRODUCTION_DEPLOY = EXISTING MAIN RELEASE VERIFIED; NO NEW DEPLOY

UNIT = 323/323 PASS (combined unit/integration suite)
INTEGRATION = 121/121 PASS (six Miniflare runtime files, subset of 323)
MIGRATION = 109/109 PASS (fresh, upgrade, failure recovery, API/race/invariants)
BOOKING = 17/17 local E2E PASS; 15 intentional project skips
AUTH = 44/44 password/admin-runtime tests PASS (subset of 323); local browser flows PASS
ADMIN = 26/26 local E2E PASS; 13 intentional project skips
PUBLIC_E2E = 220/220 local PASS; production 216 PASS, 4 FAIL, 1 SKIP
MOBILE = public Chromium 18 PASS; public WebKit 17 PASS, 1 intentional SKIP
ACCESSIBILITY = 195 public WCAG/axe tests PASS; tablet audit described below
SEO = 14/14 readiness/security tests + 28/28 host-policy tests PASS (subsets of 323)
SECURITY = 64/64 security-script tests PASS (subset of 323); dependency gate PASS
TYPECHECK = PASS
LINT = PASS, 0 errors, 1 existing unused-import warning
BUILD = PASS, production-config OpenNext build of candidate SHA
PRODUCTION_SMOKE = 9/9 GET smoke PASS; 16/16 broader HTTP checks PASS; browser gate FAIL
TABLET = 4/4 PASS (one setup + three tablet profiles, 15 authenticated page audits)
PERFORMANCE_MOBILE = PASS, 20 runs; LCP medians 3.228–3.494 s; CLS 0; TBT medians 32.5–76 ms
PERFORMANCE_DESKTOP = PASS, 20 runs; LCP medians 0.740–0.961 s; CLS 0–0.00027; TBT medians 0 ms
PREVIEW = b9b46eb24c080493b9a544926fdc0700a5732d25 / cf9dfd0d-de49-45eb-a661-45cb6e896b2f; 3/3 read-only footer/health checks PASS
TOTAL_LOCAL = 699 PASS; 0 FAIL; 29 intentional project skips (category subsets not added twice)

APPLICATION_READY = NO (production 1102/503)
DOMAIN_READY = PENDING
FINAL_CLIENT_IMAGES = PENDING_CONTENT

REMAINING_BLOCKERS = production 1102/503; full current live Turnstile/admin proof; footer not released
CI_RELEASE_CHECKS = FAIL (artifact storage quota and separate automatic PR Preview configuration)
REMAINING_NON_BLOCKING_ITEMS = LCP optimization; existing lint warning
```

Category counts overlap: the 323-test suite includes the listed integration, auth, SEO and security tests. They must not be added again when computing totals. The separate migration verification contains 109 checks, not 109 additional Vitest test cases.

## A. Repository forensics

Canonical repository: [arcticpearl-tech/Uradynamo-webpages](https://github.com/arcticpearl-tech/Uradynamo-webpages), HTTPS remote `https://github.com/arcticpearl-tech/Uradynamo-webpages.git`.

GitHub's default branch incorrectly remained `ccr-e59b745f-7jl4vp`. This audit changed it to `main` and verified `origin/HEAD -> origin/main`. This did not push application code or alter the production deployment.

The original checkout remains on `feature/admin-responsive-integration`, SHA `ffc77c535605b8c0a8bce2c333c4e68d895946c8`. Its pre-existing modified test and untracked saved environment file were preserved. A separate clean main worktree was created at `.worktrees/production-main`; the candidate is in `.worktrees/final-readiness`. No stash was found.

Local branches inspected:

- `ccr-e59b745f-7jl4vp` — old ancestor, no missing release commit.
- `ci-auto-release` — old ancestor, no missing release commit.
- `feature/admin-responsive-integration` — four Git-only commits absent by ancestry, but its functional work is already incorporated and improved in main.
- `feature/palvelut-ja-etusivu-2026-10` — two Git-only commits; service/home content is included in main.
- `fix/final-readiness` — RC `022176f0e7c43908a95f6c86fd9fa5a49fcb8d49`, merged in PR #6.
- `production-deploy-guard` — one differently based commit; guard functionality is superseded in main. Direct diff shows later LCP/image-loader/validation work rather than missing guard code.
- `release-finalize` — merged in PR #5.
- `wip/admin-responsive-2026-10-07` — preserved original WIP; main includes the responsive work plus later recovery, calendar and accessibility improvements.
- `main` — clean, tracking origin/main.
- `audit/final-production-2026-10-12` — the new six-line footer correction, draft PR #7.

Remote branches inspected: `ccr-e59b745f-7jl4vp`, `fix/final-readiness`, `fix/release-windows-args`, `main`, `rc/main-2026-10-08`, `release-finalize`, and the newly pushed audit branch. All pre-existing remote branches have zero commits absent from main by ancestry. The audit branch has one new commit.

PRs #1–#6 are all merged. No PR was open at audit entry; only draft #7 was opened by this audit. PR #6's head is the stated RC SHA; main is its merge commit plus the already merged release infrastructure.

Commit and file comparisons were made, including `main...feature/admin-responsive-integration`, `main...production-deploy-guard`, `5eea288` versus `42e2ccf`, and `8867b58` versus `d098814`. The old feature source diff would remove retry recovery, labels, empty state handling, host policy and bounded race retries from main. It is not an outstanding newer implementation to merge.

All 11 original registered worktrees were inspected for tracked and untracked changes: the original checkout, final-readiness, `C:/dev/urc`, `C:/dev/urm`, `C:/dev/urp`, `C:/dev/urrel`, `C:/dev/urs`, `C:/tmp/uradynamo-lock-fix`, the Kilo `alder-tarantula` worktree, and temporary `udbase`/`udlcp-base`. The detached `121f829` lock-fix commit is already an ancestor of main. Only the original checkout reported a pre-existing tracked modification. Other untracked items were the preserved RC config in `C:/dev/urc` and local Miniflare cache files in the lock-fix worktree; no additional untracked release source was found. The new main worktree makes 12 registered worktrees. No branch, stash, worktree or recovery commit was deleted. Local Git excludes now protect the saved environment file, managed worktrees and local RC config from accidental staging; their contents were not committed.

Before any merge (none performed):

```text
MAIN_BEFORE = 486f2f158aff99585f6bc5a52e36a6b0f1aca7e1
CANDIDATE_RELEASE_SHA = b9b46eb24c080493b9a544926fdc0700a5732d25
MISSING_FROM_MAIN = required Kytrai footer attribution only
OPEN_RELEVANT_PRS = #7, DRAFT
UNMERGED_RELEVANT_BRANCHES = audit/final-production-2026-10-12
```

## B. Changes prepared

Added the exact text `Sivuston toteutus: Kytrai Oy`, with `Kytrai Oy` linking to `https://kytrai.fi`. The attribution sits below the legal row, uses small subdued text, and was visually checked on desktop and mobile. An initial grid placement was corrected after visual QA; all final source references use `b9b46eb24c080493b9a544926fdc0700a5732d25`.

No old feature implementation was merged over main. The candidate is backed up remotely in draft PR #7. Its CI/build evidence and outstanding automatic PR Preview check are recorded separately below. The separate named RC preview is successfully deployed and must not be confused with that optional beta PR integration.

## C. Production and migrations

Production Worker: `uradynamo-webpages`. D1: `uradynamo-prod`, ID `00ef88e3-ae18-4769-9624-896b0d754316`. R2: `uradynamo-media-prod` (EU). Email queue: `uradynamo-email-prod`; DLQ: `uradynamo-email-dlq`. Runtime `APP_BASE_URL` is the production workers.dev origin.

Production D1 records migrations `0001` through `0006` in order, with no pending migration. `PRAGMA quick_check` returns `ok`; `PRAGMA foreign_key_check` returns no rows. Comparing the non-internal `sqlite_master` objects against a database created from the migrations gives 68 local objects and 68 production objects, with no differences or extras.

Migration 0006 changes service availability data and inserts the upcoming services; it does not change the schema. Tests cover populated upgrades, preservation of previous rows, transactional failure, corrected retry and bookkeeping. Re-running the migration runner is a no-op. The SQL file should not be manually replayed after application: its UPDATE could disable a service an owner subsequently enabled. No applied migration was edited or replayed, and no production data was deleted.

The original RC config was recovered from `C:/dev/urc`, copied locally, and checked against the exact separate preview Worker, D1 `dad6c072-255c-4709-8e08-87d7f1a6dbaf`, R2 and queue names. Its old generated migration-directory path was normalized to canonical `migrations/`; unused loopback-only mock URL overrides were removed. Preview alone lacked migration 0006, so it was applied there before deployment. Preview then reported no pending migrations. Production already had 0006 and was not migrated.

Candidate `b9b46eb24c080493b9a544926fdc0700a5732d25` was deployed only to https://uradynamo-rc-preview.t3jato02.workers.dev, version `cf9dfd0d-de49-45eb-a661-45cb6e896b2f`, with matching SHA tag/message. Desktop and iPhone/WebKit checks verify the correct footer text/link, visibility and no overflow; health also passed (3/3 checks). No preview booking or email was submitted.

## D. Verification and limits

The final candidate was built in an isolated Linux directory with the locked dependencies and `wrangler.production.jsonc`. An initial Windows attempt failed because its worktree `node_modules` junction pointed outside Turbopack's filesystem root; this environment problem was resolved by the Linux build.

The public matrix uses Chromium, Firefox and WebKit, Android/Pixel and iPhone profiles, plus 14 widths/heights from 320×568 through 1920×1080, including tablet portrait and landscape. It checks public pages, admin login, navigation, keyboard behavior, forms, metadata, schema, crawl files, overflow and WCAG/axe rules. Final local public results: Chromium desktop 159 PASS; Firefox desktop 13 PASS; WebKit desktop 13 PASS; Chromium mobile 18 PASS; WebKit mobile 17 PASS and one intentional Tab behavior skip. The public suite contains 195 successful WCAG/axe scans.

The separate authenticated tablet audit passed 4/4 tests: one sign-in setup and three profiles (768×1024 iPad portrait, 1024×768 iPad landscape, 800×1280 Android tablet). Each profile checks overview, CMS, media, calendar and bookings with WCAG/axe and overflow assertions, followed by an orientation change. All 15 page audits passed. Final desktop/mobile footer screenshots were inspected after correcting the initial narrow grid placement.

Admin skips deliberately avoid duplicating the full creation, password/editor and mobile-only matrices across projects, and keep shared test-account rate limits low. Booking skips similarly run desktop edge cases once and mobile-specific flows on mobile. None is a newly skipped failure. One public WebKit skip reflects its default link-Tab behavior. Visual snapshot comparison is opt-in (`READINESS_VISUAL_REGRESSION=1`) and was not enabled; screenshots were inspected, but no baseline snapshot-diff pass is claimed.

Local tests prove booking validation, availability/timezones, all-or-nothing groups, limited retries, same-slot races, idempotency, double submit, refresh, lost response, email outage after commit, admin login/password/session/authorization, CMS publishing, long Finnish text and recovery states. Local email and Turnstile endpoints are mocks guarded to loopback; they do not prove real managed challenge completion or inbox delivery.

Performance was measured from the final candidate's production-config build, five runs per page and device profile (40 runs total). Mobile LCP medians: `/` 3.476 s, `/ajanvaraus` 3.397 s, `/yhteystiedot` 3.228 s, `/ura-ja-osaaminen` 3.494 s. Desktop LCP medians respectively: 0.961 s, 0.740 s, 0.765 s, 0.852 s. Mobile CLS medians are zero; desktop maximum median CLS is 0.00027. Mobile TBT medians range 32.5–76 ms; desktop medians are zero. INP field data was not measured: TBT is a laboratory proxy, not an INP result. Both configured budget gates passed. The mobile measurements meet the repository's 3.8 s limit but do not meet a 2.5 s LCP target.

Measured JavaScript transfer per page is about 151.6–187.4 kB; this is transferred resource size, not raw build bundle size. The home image transfer was about 131.4 kB mobile and 142.6 kB desktop. Production HTTP responses were gzip-compressed. Public dynamic HTML uses private/no-store; static/media caching and image paths are distinct. Fonts use Next's self-hosted Google-font build output with `display: swap`. Lighthouse accessibility and SEO category scores were 100 throughout these local runs; canonical-host indexability was intentionally excluded for the loopback host, not claimed from those scores.

Security evidence includes origin/CSRF checks, server-side admin authorization, strict HttpOnly/Secure session cookies, login throttling/lockout, reset/magic-link handling, parameterized database access, server validation and CMS HTML sanitization. No application high/critical security defect was identified in these checks. A high-confidence pattern scan of 234 tracked files and a separate reachable Git history pattern scan found zero secret matches; these are bounded scans, not proof that no possible secret exists. The dependency gate passed with three documented dev-tool-only advisories expiring 2027-01-07; production has no high/critical advisory under that gate. CSP/HSTS/nosniff and compression were observed on public production pages. No destructive security tests were run against production.

Production email secrets exist, and `/api/config` reports email and booking enabled. Aggregated production outbox evidence shows two booking confirmations, two admin booking notices and one cancellation marked `sent`, all five with provider message IDs; there were no pending/failed/uncertain rows. The local saved Resend credential returns 401 and was not used as proof of the live secret's validity. The live secret value is not readable and was not printed.

Independent Gmail verification closes the inbox/authentication uncertainty: an actual production confirmation from `UraDynamo <ajanvaraus@kytrai.com>` was received in the connected Gmail Inbox on 11 October at 22:47:18 UTC, after deployment of the unchanged current production SHA. Gmail's Authentication-Results show SPF PASS, DKIM PASS for kytrai.com and DMARC PASS (policy NONE). Current DNS reads confirm `rsend.kytrai.com` has `v=spf1 include:amazonses.com ~all`, `resend._domainkey.kytrai.com` has a DKIM public key, and `_dmarc.kytrai.com` has `v=DMARC1; p=none;`. No customer name, recipient, message body or authentication credential is included in the saved delivery evidence.

A parameterized aggregate query correlating the received message time to the outbox within two seconds found exactly one existing `source=web`, `status=confirmed` booking with the expected count of minute locks. This verifies an existing live booking and delivery on the current deployment without adding a booking or sending mail. Temporal correlation is the method used; it is not a new end-to-end submission by this audit.

The production Turnstile widget is managed and allows `uradynamo-webpages.t3jato02.workers.dev`, `uradynamo.fi` and `www.uradynamo.fi`. Local tests cover missing/invalid/expired tokens and server hostname/action validation. A new successful managed challenge and authenticated production admin edit/logout were not exercised in this audit: no safe existing test slot/service or production admin access was supplied, and no connected browser is available for human challenge completion. The existing production booking/inbox proof is distinguished above. No session bypass, arbitrary booking, email or calendar modification was introduced to obtain a pass.

## E. Production proof

Production origin: https://uradynamo-webpages.t3jato02.workers.dev

Cloudflare version `3787b79f-d864-4cba-967b-1d9ad75c6715` serves 100% of traffic. The recorded production build `1eaabb3f-08f2-4cbc-98c3-a699249ebdc9` names built SHA `486f2f158aff99585f6bc5a52e36a6b0f1aca7e1`, deploys that SHA as this exact Worker version and records a successful post-deploy smoke. This corroborates the version tag/message and GitHub Workers Builds check.

Current production build trigger is exactly one trigger, branch `main`, root `/`, build command `npm run ci:production:build`, deploy command `npm run ci:production:deploy`. The release guard checks the production account, Worker, D1 and completed migrations before promoting application code. Production secrets were listed by name only.

The 19 October GET smoke passed 9/9 checks, and the broader route/status/header audit passed 16/16 checks. These snapshots do not override the longer production browser run: 216 PASS, 4 FAIL and 1 SKIP.

Exact production failures:

1. Chromium mobile, `/`: HTTP 503; captured page is Cloudflare Error 1102.
2. WebKit mobile, `/fysioterapia-ja-toimintakyky`: HTTP 503 / Error 1102.
3. WebKit mobile, `/yhteystiedot`: HTTP 503 / Error 1102.
4. WebKit desktop, `/yhteystiedot`: uncaught cross-origin frame error involving `challenges.cloudflare.com`.

GraphQL for 13:10–13:20 UTC on 19 October reports three `exceededResources` invocations. Successful invocations have CPU p50 22,240 μs and p99 653,779 μs. The owner subsequently confirmed a Free account in chat; this is owner-supplied evidence, not an independently successful billing API read. Billing subscription reads return 403 and no connected authenticated browser is available. The [Cloudflare limits documentation](https://developers.cloudflare.com/workers/platform/limits/) specifies 10 ms CPU per HTTP request on Workers Free. The owner explicitly confirmed Workers Free as the permanent production requirement on 20 October. The measurements support CPU exhaustion as the cause of the observed 1102 errors; they do not establish a route-specific CPU distribution. Paid Workers or new paid services must not be used as a solution. No paid subscription or CPU setting was changed.

There is a separate optional PR Preview configuration defect. PR #7's Cloudflare preview build successfully compiled the app, then ran `npx wrangler preview` and failed because `wrangler.jsonc` has no `previews` block. This is not the main production release trigger and did not deploy production. The [Worker Previews documentation](https://developers.cloudflare.com/workers/ci-cd/builds/build-branches/) describes the separate setting. It needs a deliberate preview-safe configuration or disabling of this optional beta integration; production bindings must not be copied into it. No unsupported API mutation or production binding change was attempted to silence the check.

The PR workflow's `post-deploy-smoke` job is intentionally skipped for pull requests: it requires a manual workflow dispatch with a production origin. The audit independently ran production GET smoke. This job skip is distinct from the 29 intentional local test-project skips.

GitHub readiness run [39258124664](https://github.com/arcticpearl-tech/Uradynamo-webpages/actions/runs/39258124664) independently executed candidate SHA `b9b46eb24c080493b9a544926fdc0700a5732d25`. Every build, fresh/upgrade/race, local smoke, public/admin browser and mobile/desktop performance step succeeded. The `worker-browser` job failed only at `actions/upload-artifact@v4`: “Artifact storage quota has been hit.” The repo currently lists 20 retained artifacts totaling 1,810,581,793 bytes. None was deleted, and no paid storage limit was increased. The separate fast job and both CI check jobs passed. This external artifact-upload failure must not be mislabeled as a failed test, but the overall CI check is still red.

## F. Outstanding work

Release blockers:

- Resolve production `exceededResources` / 1102 responses. Cloudflare Workers Free is a permanent, explicit infrastructure requirement confirmed by the owner on 20 October. Workers Paid and new paid services are excluded solutions. The application must reduce CPU demand safely within the Free budget. Re-run the production browser gate after the change. No paid plan change is permitted within this project.
- Restore green PR infrastructure checks: resolve the GitHub artifact storage quota and configure or explicitly disable the separate automatic PR Preview integration. The named RC preview already works. No test assertion or upload error was silently ignored to turn a check green.
- Complete current live Turnstile and authenticated admin verification, including a safe reversible edit/logout. The owner has supplied a controlled test email address. A new controlled booking still requires a safe existing test slot/service; none has been supplied. An existing booking and Gmail delivery on the current deployed SHA have already been independently verified.
- Release the footer correction only after the release gate is green; presently it is in draft PR #7, not main or production.

Non-blocking application follow-up: the existing lint warning and further LCP optimization below the project's accepted mobile budget. The automatic PR Preview feature itself is optional, but its current failing check and the artifact quota must be resolved or explicitly accepted before describing all release checks as green. Plan/billing details are not a substitute for fixing the observed production errors. No new recurring charge has been authorized.

Domain: pending, intentionally excluded. Final client photographs: pending content, intentionally excluded. Existing stock images render and use responsive Unsplash sizes/formats. CMS media supports validated JPEG/PNG/WebP, dimensions, alt text and immutable object caching; local/R2 originals are served as supplied, so final uploaded images should be appropriately prepared. Replacing CMS-managed images requires no application code change. No automatic resize/transcode guarantee is claimed for original R2 uploads.

## G. Direct answers

1. All previously approved PRs #1–#6 and their release work are in main. The new footer correction, PR #7, is not.
2. Main has no commit absent from the recorded production release: both are `486f2f158aff99585f6bc5a52e36a6b0f1aca7e1`.
3. Production is exactly the latest merged release, but it is not the new final candidate containing the required footer correction.
4. Migration 0006 is applied in production.
5. No: production resource failures and the remaining live Turnstile/admin acceptance remain unresolved. Existing production booking, inbox receipt and sender authentication have been independently verified.
6. No: four production browser tests fail, as listed above. The separate automatic Cloudflare PR Preview build fails, and GitHub readiness's artifact upload fails after all its tests pass. Successful local checks must not be described as a green production gate.
7. No. There is work beyond the domain and final images, so the requested final technical acceptance statement cannot be issued.

## Evidence files

The session's generated files are archived in [the local evidence directory](../.wrangler/audits/2026-10-19/index.json), outside tracked source. Key files:

- `audit-final-unit.json`, `audit-final-database.log`, `audit-final-admin.log`, `audit-final-booking.log`.
- `audit-final-public-summary.json`, `audit-tablet-summary.json` and their raw reports.
- `audit-production-browser-summary.json`, `audit-current-browser-failures.json`, `audit-worker-metrics.json`.
- `audit-final-performance-summary.json`, with the selected final-SHA report filenames and time ranges.
- `audit-gmail-delivery.json`, `audit-email-dns.json`, `audit-booking-proof.json`, `audit-outbox.json` (only bounded, non-customer-data summaries).
- `audit-schema.json`, `audit-worktree-inventory.json`, `audit-history-secret-scan.txt`.
- `audit-ci-final-steps.json`, `audit-ci-failure.log`, `audit-ci-artifacts.jsonl`.
- `audit-production-version-proof.txt`, `audit-pr-preview-failure-proof.txt`, `audit-preview-deploy.log`, `audit-preview-footer.json`.
- `audit-final-footer-chromium-desktop-crop.png`, `audit-final-footer-chromium-mobile-crop.png`, and the RC preview footer screenshots.

The main and candidate worktrees are clean. The original checkout retains its pre-existing modified test plus this uncommitted report. No recovery branch or old artifact was deleted. Local audit servers and the abandoned slow cache build were stopped; remote production and the verified RC preview remain available.

