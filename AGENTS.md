# ⛔ PRODUCTION RELEASE POLICY: READ BEFORE ANY PUSH, MERGE OR WRANGLER COMMAND

UraDynamo production is the Cloudflare Worker `uradynamo-webpages` with D1 `uradynamo-prod`.
It holds real customer bookings.

**Releases are automatic.** Every commit that lands on `main` (the only production branch)
is built, tested and deployed to production by Cloudflare Workers Builds, without a manual
approval step:

1. **Build command** `npm run ci:production:build`: typecheck, lint and the full unit
   suite, then `opennextjs-cloudflare build -c wrangler.production.jsonc`.
   Any failure stops the release.
2. **Deploy command** `npm run ci:production:deploy`: the release guard (Workers Builds
   production branch, production account, exact built commit, pinned Worker and D1,
   **production D1 already has every migration in `migrations/`**), then
   `opennextjs-cloudflare deploy -c wrangler.production.jsonc`, then the production
   smoke (site, booking page and booking-times API, admin login, admin API refusal).
   If the smoke finds an application failure, it **rolls back automatically** to the
   previous version and fails the build.

Rules for every person and coding agent:

- **Merging or pushing to `main` releases to production.** Only merge work that is
  finished and tested. Do feature work on other branches and in the preview environment
  (`uradynamo-rc-preview`, `wrangler.rc-preview.jsonc`, `playwright.preview.config.ts`).
- **Schema first.** A change that needs a new D1 migration is blocked by the guard until
  the migration is applied to production (explicit step, see the runbook). Never edit an
  applied migration.
- **Do not deploy production from your machine.** `npm run deploy` is disabled, and
  `wrangler.jsonc` is local/CI only (its Worker, D1, R2 and queues do not exist).
  `npm run release:production` with `URADYNAMO_PRODUCTION_RELEASE=YES` and
  `URADYNAMO_RELEASE_SHA=<full SHA>` is an owner-only emergency path.
- **Rollback only to a recorded, verified version**
  (`npx wrangler rollback <version-id> --name uradynamo-webpages`). Never promote an
  arbitrary uploaded version.
- Do not change the Workers Builds commands, production branch or bindings without the owner.

Details: docs/BOOKING_RELEASE_RUNBOOK.md ("Automatic production release").

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
