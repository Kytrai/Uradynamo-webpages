# Architecture and test gaps — 2026-10-06

> Historical snapshot taken before Supabase was removed. Current state: docs/CLOUDFLARE-MIGRATION.md.

Starting branch: `ccr-e59b745f-7jl4vp`; HEAD `3327468820e9add51bdabc714085d1e275e03471`.
The checkout contains prior uncommitted Cloudflare migration edits. Preserve them.

Next.js 16.3.8 App Router, React 19, TypeScript, Tailwind 4, npm/package-lock.
OpenNext builds a single Cloudflare Worker. Its wrapper handles `/api/*`, R2
media, email Queue consumers, and five-minute outbox recovery. D1 migrations
define transactional bookings, minute locks, overlap triggers, idempotency,
revision guards, CMS revisions, magic-link auth and sessions. Resend sends
durable outbox messages; Turnstile and origin/rate-limit checks protect forms.
The migration runbook says cutover has not occurred: configuration is a target,
not evidence of a deployed architecture. Legacy Supabase/Postgres/password-auth
modules remain and Next-only development still serves legacy API handlers.

Vitest unit tests include ephemeral Miniflare D1/R2 integration and a bundled
workerd HTTP/queue test. Separate integration and browser tests require local
Supabase and mocked Resend. Existing GitHub CI runs typecheck, lint, unit,
Supabase integration, Next build and Chromium E2E. These do not fully prove
the target Cloudflare deployment. No current Firefox/WebKit, axe or Lighthouse
release gate was found. README architecture claims need interpretation alongside
the migration runbook. No analytics instrumentation was found in this audit.

Critical workflows: booking availability → atomic persistence → outbox → delivery;
same-slot concurrency; retry/status reconciliation; admin magic-link → session →
CSRF-protected mutation; contact persistence → outbox; CMS publication and data
integrity. HIGH: media validation, revisions, cancellation, accessibility,
crawlability, performance and recovery. NORMAL: presentation, social previews,
informational navigation. Auth, contact and all booking/email areas are CRITICAL.

Public routes: `/`, `/ura-ja-osaaminen`, `/opetus-ja-koulutus`,
`/fysioterapia-ja-toimintakyky`, `/liike-ja-hyvinvointi`, `/uradynamo`,
`/ajanvaraus`, `/yhteystiedot`, `/tietosuoja`, `/ajanvarausehdot`;
discovery/assets: `/robots.txt`, `/sitemap.xml`, `/opengraph-image`, `/icon.svg`,
`/media/*`. Unknown paths must return 404.

Admin routes: `/admin/login`, `/admin`, `/admin/kalenteri`, `/admin/palvelut`,
`/admin/aukioloajat`, `/admin/poikkeuspaivat`, `/admin/ajanvarausasetukset`,
`/admin/varaukset`, `/admin/varaukset/[id]`, `/admin/kuvat`, `/admin/videot`,
`/admin/sisalto/[key]`, `/admin/esikatselu/[key]`.

Worker endpoints: config, health, booking services/availability/status/create,
contact; admin login/verify/session/logout, bookings/create/cancel, outbox,
content/read/save/revisions, media/read/upload/replace/update/delete,
videos/read/start/upload/complete/delete, availability/read/write,
services/read/write, settings/read/write. Authoritative route matching is
`src/lib/cloudflare/api.ts`; Worker media ranges are `media-route.ts`.
Legacy Next handlers additionally expose `/api/cron/outbox`; do not confuse
those with the target Worker routes.

SEO: metadata helpers, canonical origin, sitemap, robots, Organization/WebSite/
service/breadcrumb JSON-LD, Finnish SSR content, OG image and noindex admin headers.
Production canonical configuration and preview indexing need explicit verification.
No llms.txt found; it is optional. Live Cloudflare WAF/crawler responses, verified
Resend inbox delivery, physical devices, screen readers and real-user acceptance
cannot be proven by local mocks or desktop emulation.

Existing `verify:production` creates real bookings and sends email. It is excluded
from automatic readiness gates. The new production smoke must use GET only.
