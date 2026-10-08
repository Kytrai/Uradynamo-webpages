#!/usr/bin/env bash
set -euo pipefail
# Run from WSL/Linux. Keeps Linux dependencies out of the Windows checkout.
repo_root="$(cd "$(dirname "$0")/.." && pwd)"
build_root="${URADYNAMO_BUILD_ROOT:-$repo_root/.cloudflare-linux}"
mkdir -p "$build_root/tools" "$build_root/app"
if ! command -v node >/dev/null 2>&1; then
  cd "$build_root/tools"
  archive=node-v22.19.0-linux-x64.tar.xz
  cached_tools="$repo_root/.cloudflare-linux/tools"
  if [[ "$build_root/tools" != "$cached_tools" && -f "$cached_tools/$archive" ]]; then
    cp "$cached_tools/$archive" .
    cp "$cached_tools/SHASUMS256.txt" .
  fi
  if [[ ! -f "$archive" ]]; then curl --max-time 120 -fsSLO "https://nodejs.org/dist/v22.19.0/$archive"; fi
  if [[ ! -f SHASUMS256.txt ]]; then curl --max-time 60 -fsSLo SHASUMS256.txt https://nodejs.org/dist/v22.19.0/SHASUMS256.txt; fi
  awk -v name="$archive" '$2 == name' SHASUMS256.txt | sha256sum -c -
  if [[ ! -x node-v22.19.0-linux-x64/bin/node ]]; then tar -xf "$archive"; fi
  export PATH="$build_root/tools/node-v22.19.0-linux-x64/bin:$PATH"
fi
cd "$repo_root"
for path in src public scripts migrations tests package.json package-lock.json next.config.ts open-next.config.ts wrangler.jsonc wrangler.production.jsonc worker.ts tsconfig.json postcss.config.mjs eslint.config.mjs vitest.config.mts vitest.integration.config.mts playwright.config.ts; do
  cp -R "$path" "$build_root/app/"
done
cd "$build_root/app"
export NEXT_TELEMETRY_DISABLED=1
npm install --package-lock-only
npm ci
npm run typecheck
npm run lint
npm test
npm run build:cloudflare
npm exec wrangler -- d1 migrations apply DB --local
node scripts/local-smoke.mjs
# Only generated artifacts are copied back. Source and Windows dependencies
# are never overwritten by the Linux build.
mkdir -p "$repo_root/.open-next"
cp -R .open-next/. "$repo_root/.open-next/"
node "$repo_root/scripts/relocate-cloudflare-build.mjs" "$build_root/app" "$repo_root"
