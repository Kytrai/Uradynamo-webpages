# ⛔ PRODUCTION DEPLOYMENT POLICY — READ BEFORE ANY DEPLOY, PUSH OR WRANGLER COMMAND

UraDynamo production is the Cloudflare Worker `uradynamo-webpages` with D1 `uradynamo-prod`.
It holds real customer bookings. These rules apply to every person and coding agent:

- **Do not deploy UraDynamo production as part of feature work.**
- **Do not deploy production because tests passed.**
- **Do not deploy production from a branch tip, automatically, or "to check something".**
- **Do not deploy production without an explicit owner instruction naming the exact SHA.**
- **Do not deploy application code before the D1 migrations it needs are applied.**
- **Do not overwrite the current production release with unrelated work.**
- **Use the preview environment** (`uradynamo-rc-preview`, `wrangler.rc-preview.jsonc`,
  `playwright.preview.config.ts`) for feature and browser verification.

How this is enforced in the repo:

- `wrangler.jsonc` is **local/CI only**. Its Worker name, D1, R2 and queues do not exist,
  so `wrangler deploy` with it fails. The production config is `wrangler.production.jsonc`.
- `npm run deploy` is disabled. The only release path is `npm run release:production`
  (`scripts/release-production.mjs`), which refuses unless `URADYNAMO_PRODUCTION_RELEASE=YES`,
  `URADYNAMO_RELEASE_SHA=<full SHA>` equals `HEAD`, the tree is clean, Wrangler is on the
  production account, and production D1 already has **every** migration in `migrations/`.
  It never applies migrations itself.
- **Pushing is deploying** while the Cloudflare Git integration (Workers Builds) is connected
  to `uradynamo-webpages`: a push to its production branch builds and deploys production.
  Do not push to that branch unless the owner asked for a production release.
  See docs/BOOKING_RELEASE_RUNBOOK.md ("Production deploy lock").

<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
