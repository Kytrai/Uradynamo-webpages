# Manual acceptance and release procedure

All items below start **MANUAL_REQUIRED**. Record tester, date, deployed SHA,
device/OS/browser, evidence location, result and defect reference per item.
Desktop emulation, WebKit, axe and mocked email cannot satisfy these items.

## Devices and accessibility

- Current iPhone Safari and one older supported iPhone Safari: complete navigation,
  booking calendar/form, validation and confirmation; portrait/landscape; keyboard
  opening, safe areas and back/forward/refresh.
- Android Chrome, Samsung Internet and iPad Safari: same tasks, touch targets,
  no overlap/clipping, screen rotation and virtual keyboard behavior.
- Actual Chrome, Edge, Firefox and macOS Safari: complete critical flows and zoom.
- Keyboard only: skip link, menu Escape, focus visibility/order, calendar dates
  and month switching, slot choice, form errors, review, dialogs and admin editor.
- NVDA/Firefox or VoiceOver/Safari: meaningful landmarks/headings, date labels,
  error announcements, slot/confirmation announcements and modal focus handling.
- 200%/400% zoom, enlarged text, reduced motion; inspect contrast, text clipping,
  touch target spacing and every critical calendar/form state.

## Human usability

Ask real participants to find career guidance; find physiotherapy/wellbeing;
book a designated test appointment; send a designated contact request. Ask a
non-technical administrator to login, change homepage text, cancel an edit,
publish, restore a revision, and replace an image. Measure completion, time,
confusion, unnecessary clicks and dead ends. Automated review may only receive
HEURISTIC_PASS; real-user status stays MANUAL_REQUIRED until observed.

## Controlled staging and provider verification

Use an isolated staging deployment with synthetic data, provider sandbox or
approved test recipients. Never run the legacy `verify:production` automatically:
it mutates data and uses obsolete password login. Confirm magic-link inbox delivery,
single-use/expiry, logout across tabs, CSRF rejection and direct protected routes.
Edit/save/cancel/publish content and inspect public rendering; test image MIME,
extension, corruption, size/dimension limits and content references.

Observe one approved booking and contact event end to end through browser →
Worker → D1 → outbox → Queue → Resend → recipient inbox. Verify sender, reply-to,
subject, Finnish Unicode, HTML/plain text, queue retries, dead letters and uncertain
delivery reconciliation. Exercise provider failure and DB failure only in isolated
staging. Record provider IDs privately, with no customer data in shared reports.

## Cloudflare and discoverability

Inspect custom domain/DNS/HTTPS redirects, exact deployment version and bindings,
D1 EU jurisdiction/migrations/backups, R2, queue/DLQ, scheduled recovery, secrets
presence (names only), WAF/bot/cache rules and HSTS. Verify Googlebot, Bingbot and
OAI-SearchBot access without disabling general protections. User-agent GET checks
alone do not prove verified-bot treatment. Confirm apex/www and any old domain
redirect each equivalent page correctly. Check production canonical origin, robots,
sitemap, schema facts, rendered company/expert/services/contact information,
social preview and accidental indexing of preview environments.

## Release gates

`npm run test:fast` runs typecheck/lint/isolated tests. `npm run test:integration`
requires a local disposable Supabase; its skipped tests are not passes.
`npm run build:cloudflare` builds the actual Worker. Run migrated local D1 and
Worker preview before `test:public`, `test:a11y`, `test:visual` and
`test:performance`; set READINESS_BASE_URL to the local origin. Browser tests
reject remote targets and block mutations. Approve visual baselines by human
review before using them as release evidence; updating a baseline is not a pass.
Production smoke uses GET only: `READINESS_BASE_URL=https://<controlled-domain>
npm run test:production-smoke`. Do not invoke arbitrary third-party targets.

Lighthouse budgets: median LCP ≤2500 ms, CLS ≤0.1, TBT ≤200 ms, SEO ≥0.90,
accessibility ≥0.95 over three runs; total bytes warning at 2 MB. Run mobile and
LHCI_DESKTOP=1 independently. TBT is a lab signal, not a measurement of field INP.
Field INP ≤200 ms and real-user LCP/CLS require CrUX or first-party measurement.

CI retains evidence and fails on high dependency advisories; it never autofixes,
weakens auth or deploys. The existing Supabase CI is retained alongside target
Worker checks. A completed CI config is not evidence that hosted CI passed.
Release status remains PARTIAL/BLOCKED until all critical automated gates and
required human acceptance items have recorded passes.
