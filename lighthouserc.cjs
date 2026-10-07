const base = process.env.READINESS_BASE_URL || 'http://localhost:8787';
module.exports = {
  ci: {
    collect: {
      url: ['/', '/ajanvaraus', '/yhteystiedot', '/ura-ja-osaaminen'].map(path => new URL(path, base).href),
      numberOfRuns: 3,
      settings: {
        ...(process.env.LHCI_DESKTOP === '1' ? { preset: 'desktop' } : {}),
        // Readiness runs on a loopback/CI host, where worker.ts deliberately sends
        // X-Robots-Tag: noindex (only the canonical host is indexable). The other
        // SEO audits still count toward categories:seo.
        skipAudits: ['is-crawlable'],
      },
    },
    assert: {
      assertions: {
        'largest-contentful-paint': ['error', { maxNumericValue: 2500, aggregationMethod: 'median' }],
        'cumulative-layout-shift': ['error', { maxNumericValue: 0.1, aggregationMethod: 'median' }],
        'total-blocking-time': ['error', { maxNumericValue: 200, aggregationMethod: 'median' }],
        'categories:seo': ['error', { minScore: 0.9 }],
        'categories:accessibility': ['error', { minScore: 0.95 }],
        'total-byte-weight': ['warn', { maxNumericValue: 2000000 }],
      },
    },
    upload: { target: 'filesystem', outputDir: 'test-results/lighthouse' },
  },
};
