# Cloudflare migration runbook

Status: implementation in progress; production cutover has **not** occurred.
Do not treat a successful Next build or local D1 test as production verification.

## Audit and existing identity

Initial branch: `ccr-e59b745f-7jl4vp`. Initial SHA:
`3b5acf8b1ebbee56af272b1a67d297c632965922`.
The checkout initially had user edits in deployment/configuration, environment,
logging, media, privacy, and lockfile files, plus deletion of `vercel.json`.
Another process committed `d360800`, `a61d159`, and `3af0ddc` during this work.
Those commits are preserved; do not reset them or mix unrelated files into a commit.

Frontend: Next 16.3.8 App Router, React 19.2.8, Tailwind 4, TypeScript, npm lockfile.
Existing CI originally used Vitest, Playwright, and local Supabase Docker services.
Original Postgres exclusion constraints, SQL availability functions, password auth,
CMS revisions, image processing, signed video uploads, and Resend outbox are still
retained as legacy code until replacement verification permits removal.
Original contact handler sent directly to Resend and could lose requests on outage.

Verified Cloudflare account: `16945ab3a63add670c69246f14f317a5`.
Verified existing Worker: `uradynamo-webpages`, originally a dashboard template.
Its initial deployed version was `3ffe45b5-61de-4f2b-b7bd-7c7e18eed752`.
The audit found no D1 databases, Queues, Worker bindings, Worker secrets, enabled
workers.dev endpoint, or custom domain for this Worker. No deployment branch or
Git build integration was verifiable from the local repository configuration.
R2 listing failed with HTTP 403 / code 10042: enable R2 in the account dashboard.
The migration subsequently created only missing resources: D1 `uradynamo-prod`
(`00ef88e3-ae18-4769-9624-896b0d754316`, verified jurisdiction `eu`, zero tables)
and Queues `uradynamo-email-prod` / `uradynamo-email-dlq`. A managed Turnstile
widget named `UraDynamo production` covers `uradynamo.fi` / `www.uradynamo.fi`.
The existing Worker now has `TURNSTILE_SECRET_KEY`, `NEXT_PUBLIC_TURNSTILE_SITE_KEY`,
and a generated `RATE_LIMIT_SECRET`. Values were never printed or committed.
No customer data, Worker application code, DNS, or unrelated resource was changed.

## Target application

`worker.ts` wraps the existing OpenNext frontend in the **same** Worker.
`/api/*` uses the D1 backend and never falls through to HTML. `/media/*` serves
immutable R2 objects. Queue and scheduled handlers run in that same Worker.
The frontend pages and Finnish visual style remain in `src/app` and components.
Wrangler preserves the existing Worker name, self-reference, and Images binding.
The D1 ID is verified against the newly created empty EU database. Production
migrations remain unapplied pending configuration and cutover readiness.
Pre-migration recovery bookmark captured on 2026-10-06:
`00000002-00000004-000050fc-91fe910e65ac075394f762a52d03501f`.
All three migrations were listed as pending remotely; no application migration
was applied remotely. The source checkpoint at inspection was Git `3327468`.

Bindings: `DB` (D1), `MEDIA` (EU R2), `EMAIL_QUEUE` (Queue producer), `ASSETS`.
Queue consumer: `uradynamo-email-prod`; DLQ: `uradynamo-email-dlq`.
Cron: every five minutes. Planned database: `uradynamo-prod`.

Server-only secret names: `RESEND_API_KEY`, `TURNSTILE_SECRET_KEY`,
`RATE_LIMIT_SECRET`. Server configuration: `ADMIN_EMAIL`, `EMAIL_FROM`,
`EMAIL_REPLY_TO` (optional), `APP_BASE_URL`. Public widget key:
`NEXT_PUBLIC_TURNSTILE_SITE_KEY` is returned by `/api/config`.
Never paste secret values into documentation, terminal output, or a commit.
Still missing: `RESEND_API_KEY`, `ADMIN_EMAIL`, and `EMAIL_FROM`. Confirm the
canonical `APP_BASE_URL` and route/domain before cutover. The Turnstile/rate-limit
configuration above is already stored on the existing Worker; do not rotate it
or create a duplicate widget as part of routine setup.

## Local verification

Use `npm ci`, `npm run typecheck`, `npm run lint`, and `npm test`.
The Cloudflare tests use real ephemeral workerd D1/R2 bindings through Miniflare,
not a mock database. They use a fixed test clock and isolated test customer data.
`npm run db:migrate:local` applies versioned migrations to Wrangler local state.
`npm run build:cloudflare` builds the existing Next application via OpenNext.
The deploy script rejects placeholder D1 IDs and missing production configuration
names before building or making a deployment.
`node scripts/local-smoke.mjs` checks frontend routes, assets, D1 health, API routing,
and authorization in Wrangler. It writes only dummy local values when `.dev.vars`
does not exist, never overwriting an existing local secret file.

OpenNext's native Windows build can fail on backslash paths and package copying.
Use `bash scripts/build-cloudflare-linux.sh` from WSL/Linux. The helper downloads
a checksum-verified Node binary when necessary, installs Linux dependencies in
`.cloudflare-linux/app`, and copies only generated output back to `.open-next`.
It never overwrites Windows source or Windows `node_modules`.

Next dev alone still exposes the legacy Next API handlers; use the Worker preview
for the migrated API until the remaining legacy cleanup is completed.
Automatic approval review rejected wholesale replacement of those handlers before
the Cloudflare replacement was fully verified. They remain untouched. A concrete,
unapplied proposal is `docs/LEGACY-API-DISPATCH-PROPOSAL.patch`; `git apply --check`
passes. Obtain approval before applying that proposal, then rerun all checks.
This proposal routes Next dev to the same D1 API; it does not remove legacy data
or Supabase infrastructure. Final legacy cleanup remains a separate verification gate.

## Booking integrity

D1 is canonical. A single transactional batch inserts the booking, UTC minute
slot locks, both confirmation outbox jobs, and an audit row. UNIQUE locks and
an exact interval overlap trigger prevent simultaneous or nonaligned overlaps.
The locks are independent of the editable display slot step. A calendar revision
guard rejects writes if services/rules/exceptions/settings changed after validation.
Public and admin booking creation use `createD1Booking`.

Unique idempotency keys and canonical request hashes return the original booking
on identical retries and reject mismatched payloads. UTC instants use epoch
milliseconds. Temporal uses the IANA Europe/Helsinki timezone and rejects
nonexistent or ambiguous local times at daylight saving changes.
Cancellation releases locks through a database trigger. Rescheduling is currently
rejected at the database layer; implement atomic replacement before exposing it.

## Email recovery and authentication

Email outbox rows are committed with bookings/contact requests. Queue send failure
never removes these records. The cron re-enqueues pending jobs and expired leases.
A compare-and-set lease prevents concurrent consumers from intentionally sending
the same job. Resend keys are deterministic `event_type/entity_id` strings.
Temporary errors back off; permanent errors become `failed` and appear in admin.
Unknown delivery older than 23 hours becomes `uncertain`: automatic resend stops
before Resend's 24-hour idempotency retention expires. Reconcile with Resend before
any manual resend. Provider response bodies and PII are never logged or stored as errors.

Magic links use random 256-bit tokens, SHA-256 hashes in the auth table, 15-minute
expiry, and atomic single-use redemption. Link tokens are in URL fragments so they
do not enter HTTP access logs. The owner explicitly confirms redemption by POST.
Server sessions use hashed random tokens, eight-hour expiry, revocation on logout,
and Secure/HttpOnly/SameSite=Strict `__Host-` cookies. API mutations require the
session CSRF token and the configured exact Origin. Opaque magic-link URLs are
necessarily present in the email outbox until delivery; their payload is erased on
successful delivery or expired-link processing. Authorization is never localStorage.

## CMS and media

Structured existing page definitions control editable fields. Rich text is sanitized
on save and render. Draft saves use optimistic version checks; preview is separate
from publication, and prior revisions can be restored into the editor.
Images use server-generated immutable keys. Size, content type, dimensions, container
signature, and extension are checked. Browser uploads re-encode images before sending;
the Worker checks containers but does not yet fully decode/re-encode hostile images.
Do not claim parity with the original sharp validation until that limitation is resolved.
D1 triggers prevent deleting an image/video referenced by stored content.
Uploaded videos retain the existing staged upload/complete flow through session-protected
same-origin R2 routes, without browser write credentials. Video range delivery and browser
playback still requires final browser smoke verification; validated byte-range serving is tested.

Verification checkpoint: Windows typecheck and lint pass, and 109 Vitest tests pass.
42 tests exercise the Cloudflare implementation. One bundles the real API and Queue
consumer into workerd, submits concurrent HTTP bookings, and verifies exactly one
booking, 60 locks, two sent outbox jobs, and deterministic provider keys using a
test-only outbound transport. All three migrations apply through Wrangler locally.
Browser control is currently blocked by a sandbox ACL process-launch error.
The complete OpenNext build and Worker HTTP smoke pass in both Linux and Windows:
homepage, four service pages, booking, login, assets, health, services, admin API
authorization, direct admin route access, and JSON-only handling of unknown APIs.
The dependency audit reports nine high findings; its suggested fixes downgrade
framework/tooling versions and require compatibility review before adoption.

## Production cutover: remaining gates

1. Establish a single owner for the checkout; verify branch, HEAD, and clean diff.
2. Enable R2. Confirm account and existing Worker identity again.
3. Create only missing resources: `wrangler d1 create uradynamo-prod --jurisdiction=eu`,
   `wrangler r2 bucket create uradynamo-media-prod --jurisdiction=eu`, and both Queues.
   D1 and both Queues have already been created; verify/reuse them rather than
   creating duplicates. The verified D1 ID is already in Wrangler. R2 remains missing.
4. Configure the secret **names** above on the existing Worker. Set trusted recipient,
   verified Resend sender, canonical URL, and Turnstile hostname/action configuration.
5. Inventory/export any existing Supabase production bookings, CMS content, and media.
   Do not replace a populated source with the defaults migration. Write a reviewed,
   repeatable data migration and verify booking/lock parity before cutover.
6. Run typecheck, lint, all tests, Cloudflare build, fresh local migrations, browser tests,
   and local Worker smoke. Resolve all limitations documented here.
7. Before remote migrations: verify database ID, list pending migrations, record deployment
   SHA and `wrangler d1 time-travel info <database>` bookmark if supported.
8. Apply migrations with Wrangler; do not use dashboard SQL or reset the database.
9. Deploy to `uradynamo-webpages` only. Preserve its Git deployment branch and domains.
10. Verify actual production pages, direct refresh, assets, APIs, admin magic login,
    one identifiable booking/contact, D1 locks, outbox, Queue, and Resend delivery.
    Cancel test bookings via admin. Never claim PASS based only on deployment output.
11. Only after replacement paths are proven, remove legacy Supabase/Postgres modules,
    old tests/scripts/config/environment names, and update the original README/runbooks.

Rollback: redeploy the previously recorded Worker version with compatible bindings;
keep D1/R2/Queue resources and customer data. Prefer forward corrective migrations.
Use D1 Time Travel only after impact review and a preserved current bookmark; never
delete/recreate a production database. A frontend rollback does not justify restoring
an obsolete Supabase booking writer alongside the D1 booking writer.
