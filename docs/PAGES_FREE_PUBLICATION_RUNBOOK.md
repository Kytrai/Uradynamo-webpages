# Static CMS publication on Workers Free and Pages Free

Development branch: `feature/pages-free-cms-2026-10-21`.
Production approval is separate. This document does not authorize a main push,
production migration, deployment, billing change or DNS change.

## Publication protocol

CMS publication writes validated content, its revision, audit entry and an
immutable public-only snapshot in one D1 transaction. Drafts do not enqueue jobs.
Only media referenced by published content is included; bookings, sessions,
passwords and email outbox data are excluded.

The minute dispatcher waits at least 60 seconds after the newest edit. It
supersedes earlier waiting revisions and reserves one durable lease and one
monthly build attempt transactionally before calling a Pages deploy hook.
Git auto-builds must be disabled for this dedicated Pages project. GitHub Actions
are not involved. A build still requires the repository branch to exist remotely.

The Pages Node builder checks its Git HEAD and `CF_PAGES_COMMIT_SHA` against
`PUBLICATION_APPROVED_SHA`, claims one job with a secret bearer credential, and
verifies the snapshot digest. Next prerenders the eleven public routes. Only
public HTML, RSC, static assets and a digest manifest enter the Pages artifact;
admin pages, API code and Worker functions are not exported into it.

The Worker separately packages explicitly allow-listed admin and draft-preview
UI shells into its own static assets. It checks live D1 session validity,
revocation, expiry and mandatory password changes before every HTML/RSC shell
response. Shells contain no personal data; authenticated APIs load it afterward.
Draft preview uses the same visual components and sanitization in the browser,
with the selected draft and other pages' published data. The Next adapter is
initialized lazily only for legacy/local rendering. Publication-mode metadata
and unmatched routes use packaged static assets too; missing artifacts fail
closed. The packaged 404 uses the same UI/footer components and build settings
defaults, without reading live CMS data. Custom
publication/cron fetches retain the platform fetch instead of Next's patched
request-context fetch. API HTTP failure codes are recorded without secret URLs.

Pages redirects `.html` URLs to extensionless URLs. The publisher stores HTML as
`.html.txt` to permit exact, redirect-free artifact requests. The Worker supplies
the browser's HTML content type. See [Pages serving rules](https://developers.cloudflare.com/pages/configuration/serving-pages/).

The builder signs the manifest with HMAC-SHA256 using its scoped publication
secret. The dispatcher verifies that signature, the approved code SHA,
snapshot digest, route list and all 22 HTML/RSC hashes before atomically advancing
the active pointer. Verification stores a durable cursor in migration 0008 and
hands each file to a dedicated single-message Queue consumer after authenticating
the manifest. Each invocation checks one file and atomically advances the cursor;
redelivery cannot skip files. The minute dispatcher recovers a lost continuation.
The old publication stays active until all files pass. Without the Queue binding,
the local test fallback checks two files per minute; it is not Free-qualified.
A late older build cannot move that pointer backwards.
The previous successful pointer and its media remain available. An unpinned
HTML request can use the previous artifact on a server/network failure. An open
tab pins its RSC and asset requests to the original revision to avoid mixing
bundles. A versioned request never falls back to a different version.

Public route handling with `PUBLICATION_ENABLED=1` fails closed if no validated
active publication exists; it never silently invokes public SSR. Booking and
contact forms load their live configuration through APIs. Admin, D1 booking
locks, R2, Turnstile, Queue and outbox remain in the Worker.

## Retries and limits

Ambiguous hook timeouts retain their lease because a build may have started.
There is no immediate second POST. A lease expires after 22 minutes. Automatic
attempts stop after three failures; an authenticated, CSRF-protected, rate-limited
admin action can request another attempt without resetting the monthly counter.
Artifact read outages retain in-flight work. A 404 during the Pages upload
retains the bounded lease. Invalid artifacts never activate. Worker fetches use
manual redirects and reject redirect responses: deployed workerd does not support
redirect:error. Runtime tests execute this protocol in workerd.
The admin distinguishes saved content from the currently active publication.

The default application budget is 450 hook attempts per UTC calendar month,
including retries, reserving 50 of Pages Free's 500 account builds for other work.
`PUBLICATION_MONTHLY_BUDGET` can lower it. Exhausted jobs remain durable until the
next month. This counter does not count builds started by other projects or by
someone using the dashboard/hook directly: account-wide usage must be monitored
and the application budget reduced accordingly. A five-minute publication SLA
is not guaranteed. See [Pages limits](https://developers.cloudflare.com/pages/platform/limits/).

The Worker proxies public artifacts, so these public requests still consume its
Free request and D1 read quotas. A normal verification uses 22 small Queue
messages (about 66 operations); retries and minute recovery add operations.
Monitor the shared account budget of 10,000 Queue operations/day, including
booking email traffic. See [Queues pricing](https://developers.cloudflare.com/queues/platform/pricing/).
This is not unlimited hosting. Historical
publication snapshots and retained R2 objects consume storage; retention and
storage usage must be assessed before sustained operation. Do not delete media
referenced by retained publication snapshots. The outbox recovery tick queues
at most ten jobs to leave subrequest capacity for artifact verification; durable
remaining jobs are recovered on later ticks.

## Isolated verification environment

Use only `wrangler.static-preview.jsonc` for this implementation's hosted tests:

- Worker: `uradynamo-static-free-test`.
- D1: `uradynamo-static-free-test`, `5dd27e75-3971-42da-93ad-8347abae63c5`.
- R2 and email Queue: `uradynamo-static-free-test`; DLQ has suffix `-dlq`.
- Publication Queue: `uradynamo-publication-free-test`, batch size one; separate DLQ
  `uradynamo-publication-free-test-dlq`. No email Queue configuration is changed.
- Pages: `uradynamo-cms-free-test`; its dedicated Git branch is the development
  branch above; automatic production and preview Git builds are disabled.

Never replace these with production bindings or shared RC resources. Test-only
credentials belong in ignored local files / Cloudflare secrets, never in logs,
Git, artifacts or admin responses. The application runtime needs no Cloudflare
account API token. Operator-only deployment SHA verification uses local credentials;
those credentials must not be copied into the publisher.

Required Worker settings: `PUBLICATION_CODE_SHA` (full tested SHA),
`PUBLICATION_PROJECT`, `PUBLICATION_ENABLED`, optional
`PUBLICATION_MONTHLY_BUDGET`; required hosted binding `PUBLICATION_QUEUE`; secrets `PUBLICATION_HOOK`,
`PUBLICATION_BUILD_SECRET`.
Pages build command: `node scripts/pages-publication-build.mjs`; output:
`.pages-publication`. Pages build variables: `PUBLICATION_WORKER_ORIGIN`,
`PUBLICATION_APPROVED_SHA`, and secret `PUBLICATION_BUILD_SECRET`.

## Release gates

Record exact code SHA and deployed Worker version. Require typecheck, lint,
all unit/integration tests, public/admin/booking browser suites, a real hook
build on Pages Free, successful manifest activation, coalescing, failure/retry,
previous-version behavior and actual Cloudflare CPU measurements under bounded
realistic load. Tail completeness, invocation outcome and Error 1102 are gates;
local wall-clock timings cannot substitute for CPU evidence. Profile the new
test Worker with `CPU_TEST_WORKER=uradynamo-static-free-test`; production targets
are rejected by the CPU profiler. Authenticated admin CPU needs explicit coverage.

Migrations 0007 and 0008 have only been authorized for isolated test databases. Production
requires separate migration approval and the repository's production runbook,
including backup/bookmark and exact owner-approved release SHA. Before any dev
branch push, verify the existing production build trigger still deploys only
`main`. Do not merge or push main as part of this task.

Before production enablement, first establish a verified active publication.
If verification fails, keep the active pointer unchanged and inspect the durable
job error. Disable new publishing dispatch if credentials or provider behavior
are uncertain. Production rollback must follow `BOOKING_RELEASE_RUNBOOK.md`;
never erase customer bookings or use ad hoc production D1 changes.
