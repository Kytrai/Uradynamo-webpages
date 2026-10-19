# Performance verification

Build the Worker first. Use an isolated local test server, never production:

```powershell
npm run build:cloudflare -- -c wrangler.production.jsonc
node tests/booking-e2e/serve.mjs
```

The server recreates only `.wrangler/booking-e2e-state`, seeds local test accounts,
and uses local Turnstile and email API mocks. Stop other booking E2E runs first.

In another terminal, with no other CPU-intensive tests running:

```powershell
npm run test:performance:lab -- baseline 3
npm run test:performance:load -- baseline
```

After rebuilding the changed application and restarting that server, repeat with
`optimized` instead of `baseline`. Lighthouse uses cold browser caches for three
runs of four public pages on mobile and desktop. Retain the raw reports under
`test-results/performance`. Compare medians on the same machine, browser, server
and seed data. These are lab measurements, not real-user p75 Core Web Vitals.
Use five runs for release qualification. Existing Lighthouse budgets are retained:
mobile LCP 3800 ms / TBT 350 ms; desktop LCP 2500 ms / TBT 200 ms; CLS 0.1;
accessibility 0.95 and SEO 0.90. Local deliberate noindex is excluded from SEO.

The bounded load test sends 12 GETs per route at concurrency 1, 5 and 10. It covers
public pages, one-day and 28-day availability, and authenticated local admin pages
and APIs. It authenticates once with the local-only fixture account. Gates:
all responses 200 and each stage p95 <= 3000 ms. It creates no bookings or emails.
This short burst test does not establish sustainable capacity or measure Worker
CPU time. Race/integrity tests remain in the integration and booking E2E suites.

For a bounded hosted check, set `PERFORMANCE_BASE_URL` to the exact named RC
preview origin. Hosted mode omits authenticated admin routes and stops at the
first failing stage. The script rejects production and arbitrary remote hosts.
Do not raise concurrency on a resource-exhausted preview. Cloudflare CPU metrics
and Error 1102 must be assessed separately; faster local timings cannot establish
that a hosted Worker fits its CPU budget. No billing or production change is part
of this workflow.
