// Dependency security gate (CI: readiness.yml).
//
// Production dependencies: any high/critical advisory fails, no exceptions.
// Dev/build tooling: any high/critical advisory fails unless it is listed below.
// Only advisories with NO patched release may be listed, each with a reason and an
// expiry date; an expired entry fails the gate so the exemption gets re-reviewed.
import {execFileSync} from 'node:child_process';

const allowDevOnly = {
  // braces <=3.0.3 (latest): stack exhaustion on deeply nested glob patterns. Reached
  // only via eslint/fast-glob/micromatch with patterns from this repo's own config.
  'GHSA-vfj7-8cjw-p6xm': '2027-01-07',
  // extract-zip <=2.0.1 (latest): symlink entries in a malicious archive. Reached only
  // via @lhci/cli -> lighthouse -> puppeteer's browser downloader (Lighthouse CI budgets).
  'GHSA-jmr9-qjv8-65gv': '2027-01-07',
  'GHSA-7pqw-9j4j-h8q3': '2027-01-07',
};

const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const audit = (...args) => {
  let out;
  try {
    out = execFileSync(npm, ['audit', '--json', ...args], {encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], shell: process.platform === 'win32'});
  } catch (error) {
    out = error.stdout; // npm audit exits non-zero whenever it finds anything
  }
  const advisories = new Map();
  for (const [name, vuln] of Object.entries(JSON.parse(out).vulnerabilities ?? {})) {
    for (const via of vuln.via) {
      if (typeof via !== 'object' || !['high', 'critical'].includes(via.severity)) continue;
      const id = via.url.split('/').pop();
      advisories.set(id, {name, severity: via.severity, title: via.title});
    }
  }
  return advisories;
};

const today = new Date().toISOString().slice(0, 10);
const failures = [];
for (const [id, a] of audit('--omit=dev')) failures.push(`production ${a.severity}: ${a.name} ${id} - ${a.title}`);
for (const [id, a] of audit()) {
  const expires = allowDevOnly[id];
  if (expires && expires >= today) console.log(`allowed until ${expires} (dev tooling, no fix released): ${a.name} ${id}`);
  else if (expires) failures.push(`allowlist entry expired ${expires}, re-review: ${a.name} ${id} - ${a.title}`);
  else failures.push(`${a.severity}: ${a.name} ${id} - ${a.title}`);
}

if (failures.length) {
  console.error(`Dependency security gate failed:\n  ${failures.join('\n  ')}`);
  process.exit(1);
}
console.log('Dependency security gate passed: no unlisted high/critical advisories; production clean.');
