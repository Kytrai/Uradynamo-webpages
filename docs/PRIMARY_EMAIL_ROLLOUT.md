# Latest D1 verification - 2026-10-23

Latest RC SHA: b51d4f7762c6c943c2aa1a2a15d4eb961911665e
Branch/worktree: release/primary-email-2026-10-23 / .worktrees/primary-email-release.

D1 Read now works for production and preview. Production has exactly all six required migrations, and published content contains none of the searched obsolete or known test addresses. Preview has a separate, additive publication migration 0007; its booking/contact/outbox schema is unchanged. Preview resources are isolated. No remote write or email send was performed. Application code and its successful automated test results are unchanged; the latest commit updates documentation only.

Remaining blockers: preview D1 Edit/API setup and actual Resend delivery plus test-mailbox receipt verification. The active Gmail connector is for another mailbox. Details are in the RC worktree's docs/PRIMARY_EMAIL_ROLLOUT.md.

---

# Current candidate status - 2026-10-23

Continue in worktree .worktrees/primary-email-release, branch release/primary-email-2026-10-23.
Release candidate SHA: 990dfe56e07ece348e6e5faafac2817851eb82fe

The authoritative candidate report is [.worktrees/primary-email-release/docs/PRIMARY_EMAIL_ROLLOUT.md](../.worktrees/primary-email-release/docs/PRIMARY_EMAIL_ROLLOUT.md).

Typecheck, ESLint, production-config build, 340 unit/regression tests and the full direct-workerd browser suite (23 passed, 15 existing project-specific skips) passed. Preview recipients, Reply-To, mailto links and JSON-LD are isolated to topejar@gmail.com; production defaults remain Johanna's Gmail. No real test email was sent.

RELEASE_STATUS: BLOCKED. D1 still returns HTTP 403 for production and preview; published content and remote migration state remain unverified. Real Resend delivery events and Gmail receipt remain unverified. Owner actions and the exact inspection command are in the candidate report. No main merge, push, production deployment, remote setting mutation or production D1 write was performed.

The original implementation record is preserved below.

---

﻿# Primary contact email rollout

The canonical address is defined in `src/lib/email-config.ts`:

- `CONTACT_EMAIL`: public links, structured data, contact notifications, customer reply address.
- `BOOKING_NOTIFICATION_EMAIL`: new booking, group/series booking and cancellation notifications.
- Both default to Johanna's verified address. Worker bindings with these names override the defaults.
- `ADMIN_EMAIL` remains the existing authentication/bootstrap owner. Do not change it for this rollout.
- `EMAIL_FROM` remains the verified Resend sender. Never set it to the Gmail recipient.

## Release requirements

Follow AGENTS.md and docs/BOOKING_RELEASE_RUNBOOK.md. Do not push main or release without owner authorization naming the exact full SHA. The current feature branch includes other feature commits and must not be released as an email-only change without review.

`wrangler.production.jsonc` declares both recipient bindings. Before the approved release, check that no same-named secret overrides those bindings. Existing `ADMIN_EMAIL`, `EMAIL_FROM` and `RESEND_API_KEY` secrets must be preserved. No new D1 migration is required by this change; the release guard still requires all existing migrations.

## Operational verification

1. Inspect published D1 `content_entries` for obsolete addresses in custom rich text. Do not rewrite revisions, billing records or admin identities. The available API token could read Worker settings but received HTTP 403 for D1, so this inspection remains pending.
2. Verify the Resend sender/domain and recipient restrictions. A configured API key alone does not establish successful delivery.
3. Use an explicitly labelled synthetic contact request and an owner-approved synthetic booking in preview. Check both the customer's confirmation and Johanna's notification, including Reply-To. Do not create real customer bookings.
4. Confirm Resend delivery events and receipt in the intended inboxes. Outbox `sent` records provider acceptance and a provider message ID, not proof of Gmail inbox receipt.
5. Check cancellation notifications for both individual appointments and series. Customer cancellation/move requests currently arrive through contact or replies to confirmations; there is no separate customer self-service move endpoint or English site in this checkout.

Contacts and bookings are persisted with their outbox entries before queue delivery. Temporary provider errors retain pending jobs and use exponential retries with stable idempotency keys. Permanent failures remain visible; ambiguous deliveries beyond the provider idempotency window require review. Do not blindly reset or reroute already attempted historical jobs.

## Changed files

- `.env.example`
- `wrangler.production.jsonc`
- `src/lib/email-config.ts`
- `src/content/site.ts`
- `src/lib/seo.ts`
- `src/app/(site)/tietosuoja/page.tsx`
- `src/components/layout/SiteFooter.tsx`
- `src/components/views/ContactView.tsx`
- `src/components/admin/CloudflareAdmin.tsx`
- `src/lib/cloudflare/types.ts`
- `src/lib/cloudflare/auth.ts`
- `src/lib/cloudflare/outbox.ts`
- `src/lib/cloudflare/api.ts`
- `src/lib/cloudflare/recurrence.ts`
- `tests/unit/cloudflare.test.ts`
- `tests/unit/admin-runtime.test.ts`
- `tests/unit/calendar-api.test.ts`
- `tests/unit/recurrence.test.ts`
- `tests/booking-e2e/serve.mjs`
- `tests/booking-e2e/contact-email.spec.ts`
- `docs/PRIMARY_EMAIL_ROLLOUT.md`

The pre-existing change to `tests/unit/booking-group-public.test.ts` and other untracked documentation were preserved.

## Validation

- Typecheck: passed; final `tsc --noEmit` also passed.
- ESLint: passed with `--ignore-pattern '.worktrees/**'` to exclude unrelated local checkouts.
- Cloudflare build: passed with network access for the existing Google Fonts. Wrangler log and registry paths were directed into `.wrangler/`.
- Unit/regression tests: 281 passed across 19 files (`--maxWorkers=1 --testTimeout=30000 --hookTimeout=30000`). Initial parallel execution hit resource-related timeouts; three existing calendar test cases also needed their clock fixed to the fixture date.
- Full booking browser run: 34 scheduled cases, 15 passed, 4 failed, 15 intentionally skipped by project. The failed desktop cases timed out waiting for UI transitions. The test process was interrupted after all case results because Windows web-server cleanup did not exit. Primary email links and JSON-LD passed on desktop and mobile, as did the provider outage/retry scenario.
- Real email delivery: unverified. All automated mail deliveries use local mocks.
- Production release SHA: none. No push, production deploy, production setting mutation, or production customer booking was performed.

- Focused browser rerun with a 20-second assertion timeout: 8 passed, 1 failed, 3 project-specific skips. New contact form tests passed on desktop and mobile, including recorded customer Reply-To. Single booking, duplicate-click protection and pending-response recovery passed. One existing stale-slot correction scenario still failed; the local ProxyWorker logged a dropped network connection during this run. This remains an unresolved browser verification failure. Windows web-server cleanup again required interruption after all case results.
- Final ESLint on source and all changed test files: passed.
