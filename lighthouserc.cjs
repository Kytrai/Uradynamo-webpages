const base = process.env.READINESS_BASE_URL || 'http://localhost:8787';
const desktop = process.env.LHCI_DESKTOP === '1';
// Lab LCP budgets. 2500 ms is the Core Web Vitals "good" target for real users
// (field p75); Lighthouse's simulated mobile profile (slow 4G, 4x CPU) cannot
// reach it with the Next.js App Router runtime: blocking all JS still gives
// ~2.5 s. Mobile is calibrated from CI medians after the 2026-10-07 fixes
// (3119-3406 ms) plus ~10% headroom, below Lighthouse's 4000 ms mobile midpoint.
const lcpBudget = desktop ? 2500 : 3800;
// Mobile TBT is almost entirely React/Next runtime evaluation on the 4x-throttled
// CPU (app code < 20 ms); CI medians ran 166-288 ms with ~700 ms single-run
// outliers on shared runners. Limit set below Lighthouse's 600 ms mobile midpoint.
const tbtBudget = desktop ? 200 : 350;
module.exports = {
  ci: {
    collect: {
      url: ['/', '/ajanvaraus', '/yhteystiedot', '/ura-ja-osaaminen'].map(path => new URL(path, base).href),
      numberOfRuns: 5, // median of 5: one noisy run cannot decide the result
      settings: {
        ...(desktop ? { preset: 'desktop' } : {}),
        // Readiness runs on a loopback/CI host, where worker.ts deliberately sends
        // X-Robots-Tag: noindex (only the canonical host is indexable). The other
        // SEO audits still count toward categories:seo.
        skipAudits: ['is-crawlable'],
      },
    },
    assert: {
      assertions: {
        'largest-contentful-paint': ['error', { maxNumericValue: lcpBudget, aggregationMethod: 'median' }],
        'cumulative-layout-shift': ['error', { maxNumericValue: 0.1, aggregationMethod: 'median' }],
        'total-blocking-time': ['error', { maxNumericValue: tbtBudget, aggregationMethod: 'median' }],
        'categories:seo': ['error', { minScore: 0.9 }],
        'categories:accessibility': ['error', { minScore: 0.95 }],
        'total-byte-weight': ['warn', { maxNumericValue: 2000000 }],
      },
    },
    upload: { target: 'filesystem', outputDir: 'test-results/lighthouse' },
  },
};
