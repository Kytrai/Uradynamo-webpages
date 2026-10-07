# Cloudflare migration record

Status: **PARTIAL_DOMAIN_AND_RESEND_ONLY**. The application runtime, D1, R2, Queue, Cloudflare HTTPS
routing and browser rendering are proven on the deployed Worker (temporary workers.dev URL); Supabase
is removed. Remaining: (1) register/delegate `uradynamo.fi` (NXDOMAIN on 2026-10-06) and attach it;
(2) configure Resend and complete email and magic-link acceptance. Operating runbook: docs/DEPLOYMENT.md.
Admin sign-in no longer depends on Resend: email + password accounts (migration 0004, default account
`admin@uradynamo.fi` with a forced password change) work once 0004 is applied, the code is deployed and
the site runs on `uradynamo.fi` (POST APIs and the Turnstile widget are pinned to that host).

## Current production state (2026-10-06)

| Item | Value |
| --- | --- |
| Account | `16945ab3a63add670c69246f14f317a5` |
| Worker | `uradynamo-webpages` (the pre-existing Worker; no other Worker created) |
| Deployed version | `15ad9788-efa2-4faf-8910-a480a4bb0772` from Git `812f5a0` (2026-10-07: admin email + password accounts; APP_BASE_URL temporarily the workers.dev URL) |
| Earlier versions (rollback) | `24bb814d-83b5-49a4-a591-1c44153606fe` (Git `c1bd54e`); `87c095d6-d002-414a-8747-b06c0446ea64` (Git `269e6fa`); `71ce7a59-3d6a-4d5b-b870-6004ed7bc989` (Git `12b32cc`); `d91bf5fd-f802-49b7-a661-2392a718c74f` (Git `556ac80`); `063f83dd-994f-45f1-8f7d-e791600c4369` (Git `dc5048a`); `f6930002-2703-48fd-bc73-e2b96623d157` (Git `05e5269`); `3afa884b-42d2-4937-a5b9-933666f69833` (original dashboard template + secrets) |
| Public hostname | TEMPORARY `https://uradynamo-webpages.t3jato02.workers.dev` (noindex, robots Disallow all; POST APIs answer 403 there because writes are pinned to `https://uradynamo.fi`). Disable `workers_dev` once the domain is attached. Preview URLs off. |
| D1 | `uradynamo-prod` `00ef88e3-ae18-4769-9624-896b0d754316`, jurisdiction `eu`, migrations 0001–0004 applied (0004 on 2026-10-07; Time Travel bookmark before it `00000087-00000000-000050fd-feb9e3c887bab903623ae6fc5ef14b6d`) |
| R2 | `uradynamo-media-prod`, jurisdiction `eu` (created 2026-10-06) |
| Queues | `uradynamo-email-prod` (producer + consumer), DLQ `uradynamo-email-dlq` |
| Cron | `*/5 * * * *` outbox recovery |
| Secret names present | `TURNSTILE_SECRET_KEY`, `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, `RATE_LIMIT_SECRET` |
| Missing (deferred) | `RESEND_API_KEY`, `EMAIL_FROM`, `ADMIN_EMAIL` (`EMAIL_REPLY_TO` optional) |
| Turnstile | managed widget "UraDynamo production" for `uradynamo.fi` / `www.uradynamo.fi` |

D1 Time Travel bookmarks: before migrations `00000004-00000000-000050fc-8b633f7bf14bdee38fab633cfac23625`;
before the production verification runs `00000006-00000002-000050fc-8757c690314d5576e22934e399d0f97a`
(version `f6930002`), `00000009-00000000-000050fc-8c44f7912c5982babdceb34f204cd0b3` (version `063f83dd`)
and `00000014-00000000-000050fc-bd8edc809e94ad9f8f7e46b3563d01d3` (version `24bb814d`).
After verification production holds only seed data (5 services, settings, 5 weekly rules) and no
bookings, contacts, outbox rows, media, sessions or magic links.

## Architecture

`worker.ts` wraps the OpenNext build of the existing Next.js frontend in the same Worker:
`/api/*` → D1 API (`src/lib/cloudflare/api.ts`, never falls through to HTML), `/media/*` → R2,
everything else → Next.js pages/assets; `www.` → apex 301; queue consumer and cron in the same Worker.
`next dev` uses the same handler through `src/app/api/[...path]/route.ts`.

Booking integrity, idempotency, outbox, timezone handling: docs/BOOKING.md.
Admin authentication: magic link (random 256-bit token, only SHA-256 stored, 15 min, single use,
token in URL fragment and redeemed by POST) → server-side session (hashed random token, 8 h,
`__Host-` cookie Secure/HttpOnly/SameSite=Strict, revoked on logout) → CSRF token + exact Origin on
every admin mutation. There is no password and no fallback login.

Without email configuration: Worker healthy; `/api/config` reports `emailConfigured:false`; public
booking API returns 503 `email_not_configured` and the booking page shows the unavailable state (no
email promise); admin login returns 503 `email_not_configured` before Turnstile, creating nothing;
contact messages are stored in D1; outbox jobs stay `pending` with zero attempts (consumer and cron
skip them) and are delivered normally once Resend is configured.

## Verification evidence (Git `dc5048a`, deployed)

`dc5048a` merges the remote build fixes (`npm run build` = OpenNext build, esbuild 0.28.1, npm 10 lockfile).
The same gates passed on `05e5269` (first deployment) and again on `dc5048a`:

- Clean `npm ci` (npm 10) + `npm ls` in a fresh worktree; typecheck; lint (0 warnings); Vitest 130/130
  (D1/R2 in workerd, concurrency, idempotency, DST, outage/recovery, auth, CSRF, CMS, media, no-email).
- OpenNext production build (`npm run build`).
- `scripts/local-smoke.mjs`: fresh local D1 migrations; 51/51 HTTP checks against the built Worker with
  `RESEND_API_KEY` unset (pages and direct refresh, assets, JSON 404 for unknown API, admin lockout,
  CSRF/Origin, concurrent same-slot bookings 201+409, 60 locks, idempotency, overlap, cancellation,
  availability exceptions, CMS publish, R2 upload/serve/metadata/delete, invalid upload) — 3 stable runs.
- `scripts/production-verify.ts` against production D1/R2/Queue: 20/20 checks, cleanup left 0 rows/objects.
  Two simultaneous bookings → exactly one, the other 409; 60 lock rows; idempotent replay; overlap 409;
  contact stored; 3 outbox jobs untouched 45 s after enqueueing to the production queue; R2
  upload/metadata/delivery/replacement/delete.
- Not verifiable yet: HTTP requests to the deployed Worker, TLS, `www` redirect and browser checks
  (no hostname); all email delivery and magic-link login (no Resend).

## Supabase removal

Supabase was confirmed empty by the owner; no data migration was needed. Removed: `supabase/`
(schema, seed, config), Postgres/Supabase modules (`lib/db`, `lib/env`, `lib/admin/supabase-auth`,
legacy booking/CMS/media/video/rate-limit modules), all legacy Next API handlers, unused admin server
actions and components, Supabase integration/E2E tests and mocks, `create-admin`/`db-migrate`/
`verify-production` scripts, the `postgres`, `supabase` and `sharp` packages, Supabase env variables,
CI services and Next image host. The privacy notice lists Cloudflare (EU D1/R2, Turnstile) and Resend.
No runtime, configuration or dependency reference to Supabase or Postgres remains.

## HTTPS and browser verification on workers.dev (version `24bb814d`)

- GET smoke 24/24: all public pages, booking, admin login, robots, sitemap, health, services,
  admin APIs 401, admin redirect, 404, crawler user agents.
- HTTP checks 37/37: security headers (nosniff, Referrer-Policy, Permissions-Policy, X-Frame-Options DENY,
  CSP with frame-ancestors 'none'), noindex + Disallow-all robots on workers.dev, canonical/og:url/sitemap
  only `https://uradynamo.fi`, JS/CSS/fonts/images 200, `/_next/static` immutable caching, direct
  refresh, JSON 404 for unknown `/api/*`, `/media/*` 404 without HTML fallthrough, HTML 404 page,
  malformed/cross-origin mutations 403, no Supabase reference in HTML, bundles or CSP.
- Real browser (Chromium, 1440×900 and iPhone 13): 12 pages each, no horizontal overflow, fonts and images
  loaded, no page errors, mobile menu and client navigation work, booking page shows the unavailable
  state without any email promise, no admin session cookie. Only third-party hosts: images.unsplash.com
  and challenges.cloudflare.com (Turnstile returns 400 on workers.dev because the widget is limited to
  uradynamo.fi; expected).
- `scripts/production-verify.ts` with `BASE_URL` 24/24, including HTTPS booking status, availability and
  `/media` delivery/404-after-delete; cleanup 0 rows/objects.
- Fixed during this run: canonical origin was `http://localhost:3000` in Cloudflare builds; hashed assets
  were not cached; booking page lead still promised an emailed confirmation while booking was closed.

## Remaining steps

1. Domain: register/delegate `uradynamo.fi` and add the zone to this account, then follow
   "Domain" in docs/DEPLOYMENT.md (custom domains for apex and `www`, verify TLS and redirect).
2. HTTP production smoke on `https://uradynamo.fi` (`READINESS_BASE_URL=https://uradynamo.fi npm run test:production-smoke`)
   and browser checks on desktop and mobile.
3. Resend: follow "Resendin käyttöönotto" in docs/DEPLOYMENT.md; only then is the migration PASS.

## History

- Start: branch `ccr-e59b745f-7jl4vp`, SHA `3b5acf8`; Next.js 16.3.8 on Supabase (Postgres, Auth,
  Storage) with Resend; the existing Worker ran a dashboard template with no bindings.
- Created only missing resources: D1 (EU), both Queues, R2 (EU, after R2 was enabled), Turnstile widget.
- The first remote migration attempt failed (Wrangler's remote splitter misparsed `CASE … END;` inside
  trigger bodies) and rolled back completely. The guards in 0001/0002 were rewritten to the equivalent
  `SELECT RAISE(…) WHERE …;` form before any remote database had them; the retry applied all three.
- Rescheduling stays disabled at the database layer until an atomic lock-swap is implemented.
- Uploaded images are validated (type, extension, signature, dimensions, size) and re-encoded in the
  browser before upload; the Worker does not fully decode hostile images.
