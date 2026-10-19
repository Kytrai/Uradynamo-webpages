// Repeatable cold-cache lab measurements. Never targets production.
// node scripts/performance-lab.mjs baseline|optimized [runs=3]
import { mkdir, writeFile } from 'node:fs/promises';
import lighthouse from 'lighthouse';
import { launch } from 'chrome-launcher';
import desktop from 'lighthouse/core/config/desktop-config.js';
import { chromium } from '@playwright/test';

const phase = process.argv[2];
const runs = Number(process.argv[3] ?? 3);
if (!['baseline', 'optimized'].includes(phase) || !Number.isInteger(runs) || runs < 1 || runs > 5) throw new Error('Use baseline|optimized [1..5 runs]');
const base = new URL(process.env.READINESS_BASE_URL ?? 'http://127.0.0.1:8801');
if (!['http:', 'https:'].includes(base.protocol) || !['localhost', '127.0.0.1', '[::1]'].includes(base.hostname) || base.username || base.password || base.pathname !== '/' || base.search || base.hash) throw new Error('Local HTTP(S) origin required');
const dir = `test-results/performance/${phase}`;
await mkdir(dir, { recursive: true });
const chrome = await launch({ chromePath: chromium.executablePath(), chromeFlags: ['--headless', '--no-sandbox'] });
const rows = [];
try {
  for (const profile of ['mobile', 'desktop']) for (const path of ['/', '/ajanvaraus', '/yhteystiedot', '/ura-ja-osaaminen']) {
    for (let i = 0; i < runs; i++) {
      const result = await lighthouse(new URL(path, base).href, {
        port: chrome.port, output: 'json', logLevel: 'error',
        onlyCategories: ['performance', 'accessibility', 'seo'], skipAudits: ['is-crawlable'],
      }, profile === 'desktop' ? desktop : undefined);
      const r = result.lhr;
      if (r.runtimeError) throw new Error(JSON.stringify(r.runtimeError));
      const a = r.audits;
      const resources = a['resource-summary'].details.items;
      const row = { phase, profile, path, run: i + 1, at: r.fetchTime,
        lcpMs: a['largest-contentful-paint'].numericValue, fcpMs: a['first-contentful-paint'].numericValue,
        tbtMs: a['total-blocking-time'].numericValue, cls: a['cumulative-layout-shift'].numericValue,
        performance: r.categories.performance.score, accessibility: r.categories.accessibility.score, seo: r.categories.seo.score,
        bytes: Object.fromEntries(resources.map(x => [x.resourceType, x.transferSize])),
      };
      rows.push(row);
      await writeFile(`${dir}/${profile}-${path.replaceAll('/', '') || 'home'}-${i + 1}.json`, result.report);
      await writeFile(`${dir}/summary.json`, JSON.stringify(rows, null, 2));
      console.log(JSON.stringify(row));
    }
  }
} finally { await chrome.kill(); }
const median = values => [...values].sort((a,b) => a-b)[Math.floor(values.length / 2)];
const budgets = [];
for (const profile of ['mobile','desktop']) for (const path of ['/', '/ajanvaraus', '/yhteystiedot', '/ura-ja-osaaminen']) {
  const group = rows.filter(r => r.profile === profile && r.path === path);
  const result = { profile, path, runs: group.length,
    lcpMs: median(group.map(r => r.lcpMs)), tbtMs: median(group.map(r => r.tbtMs)), cls: median(group.map(r => r.cls)),
    lcpBudgetMs: profile === 'mobile' ? 3800 : 2500, tbtBudgetMs: profile === 'mobile' ? 350 : 200,
  };
  result.pass = result.lcpMs <= result.lcpBudgetMs && result.tbtMs <= result.tbtBudgetMs && result.cls <= .1
    && group.every(r => r.accessibility >= .95 && r.seo >= .9);
  budgets.push(result);
}
await writeFile(`${dir}/budgets.json`, JSON.stringify(budgets, null, 2));
console.log(JSON.stringify({ phase, budgets, pass: budgets.every(r => r.pass) }));
process.exitCode = budgets.every(r => r.pass) ? 0 : 1;
