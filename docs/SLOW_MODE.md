# Slow Mode (local performance testing)

Slow Mode makes the site feel about 3× or 10× slower, so we can check that it
stays usable when the server and network are very slow.

> **Production status: ON at the owner's request since 2026-12-18, ~20× slower
> since 2026-12-22** (`EXTREME` with `SLOW_MODE_MULTIPLIER=20` and
> `SLOW_MODE_MIN_DELAY_MS=400`). The added delay stays capped at 10 s, so answers
> that normally take over about 0.5 s are slowed by less than 20×: the booking
> form's own requests time out after 10–15 s, and a higher cap would break real
> bookings. It is slow only part of
> the day (`SLOW_MODE_SCHEDULE=VARYING`, see Schedule). Set in
> `wrangler.production.jsonc` (`vars`). To turn it
> off, change `"SLOW_MODE_ENABLED": "true"` to `"false"` there (and update the
> expectation in `tests/unit/slow-mode.test.ts`), then release through `main`.

There are two independent parts:

| Part | What it slows down | How to turn it on |
| --- | --- | --- |
| Server delay (`src/lib/slow-mode.ts`) | Every answer from the Worker: `/api/*` (booking, contact, admin login/logout, search, saving, uploads, deletions), `/media/*` downloads, and Next.js pages, RSC navigation and server actions | `SLOW_MODE_*` variables |
| Network throttling (`tests/slow-mode/network.ts`) | The browser's connection: latency, download and upload speed, packet loss | `NETWORK_PROFILE` (Playwright, Chromium only) |

## Profiles

| `SLOW_MODE_PROFILE` | Multiplier | Min delay | Max delay |
| --- | --- | --- | --- |
| `NORMAL` | 1× (off) | 0 | 0 |
| `SLOW` | 3× | 100 ms | 4 000 ms |
| `EXTREME` | 10× | 200 ms | 10 000 ms |

| `NETWORK_PROFILE` | Latency | Download | Upload | Packet loss |
| --- | --- | --- | --- | --- |
| `NONE` (default) | – | – | – | – |
| `SLOW` | 400 ms | 500 kbit/s | 250 kbit/s | – |
| `EXTREME` | 1 500 ms | 250 kbit/s | 100 kbit/s | 2 % (if the Chromium build supports it) |

## Variables

```bash
SLOW_MODE_ENABLED=true        # true/1 on, false/0 off (false wins over a profile)
SLOW_MODE_PROFILE=EXTREME     # NORMAL | SLOW | EXTREME (EXTREME if only ENABLED=true is set)
SLOW_MODE_MULTIPLIER=10       # optional, overrides the profile (1–100)
SLOW_MODE_MIN_DELAY_MS=200    # optional, overrides the profile (0–30000)
SLOW_MODE_MAX_DELAY_MS=10000  # optional, overrides the profile (0–30000, never below min)
SLOW_MODE_SCHEDULE=VARYING    # optional: slow only part of the day (unset = always slow)
NETWORK_PROFILE=NONE          # NONE | SLOW | EXTREME (browser tests only)
```

How the delay is computed: the Worker measures how long it took to answer a
request (`elapsed`), then waits `(multiplier − 1) × elapsed` more, clamped to
`[min, max]`. So an answer takes about `multiplier` times as long as normal. The
minimum keeps very fast local requests (a few milliseconds against local D1)
from staying instant. Each delayed response carries the header
`X-Slow-Mode-Delay: <ms>`.

## Schedule

With `SLOW_MODE_SCHEDULE=VARYING` the site alternates between slow and normal
speed. Every 4-hour block (counted in UTC) has one slow period of 1–3 hours at a
varying point, so the site is slow about half of the day and the times differ from day to
day. The periods are computed from the clock (`slowPeriod()` in
`src/lib/slow-mode.ts`), so every Worker instance agrees and nothing is stored.
During normal speed responses have no `X-Slow-Mode-Delay` header.

## Where it applies (and why only once)

The delay is applied in one place: `worker.ts`, around the dispatch to the API,
media and Next.js handlers. Every request the Worker answers passes through
that point exactly once, so there is no double delay. Under `next dev` (where
`worker.ts` does not run) the API route `src/app/api/[...path]/route.ts`
applies the same wrapper to `/api/*`; in the built Worker that route is never
reached for `/api/*`.

Static files (`/_next/static`, images in `public/`) are served by Workers
Assets before the Worker runs, so they are not delayed by the server part. Use
`NETWORK_PROFILE` to slow them down too.

Queue (email outbox) and cron handlers are not delayed: they are not part of
the user's interaction.

## Where it can run

Slow Mode runs wherever the variables are set, production included (the
original loopback-only guard was removed at the owner's request on
2026-12-18). The preview and local Wrangler configs set no `SLOW_MODE_*`
variables. Slow Mode changes no business logic, D1 query or stored data. It
only waits before returning a response that was already produced; queue and
cron jobs are never delayed.

## Running it

Build first (the browser tests run the built Worker):

```bash
npm run build:cloudflare
```

Slow Mode journeys (default: server `EXTREME`, network `NONE`):

```bash
npm run test:slow
SLOW_MODE_PROFILE=SLOW npm run test:slow
NETWORK_PROFILE=EXTREME npm run test:slow                # 10× server + bad network
SLOW_MODE_PROFILE=NORMAL NETWORK_PROFILE=SLOW npm run test:slow   # network only
```

The existing browser suites also accept the variables. Their test and
assertion timeouts grow automatically (`tests/slow-mode/profile.mjs`):

```bash
SLOW_MODE_PROFILE=EXTREME npm run test:booking:e2e
SLOW_MODE_PROFILE=EXTREME npm run test:admin
```

To click around by hand under Slow Mode, start the local test server with the
variables and open <http://127.0.0.1:8801>:

```bash
SLOW_MODE_PROFILE=EXTREME node tests/booking-e2e/serve.mjs
```

Under `next dev`, export the variables in the shell (the API route reads
`process.env`), or put them in `.dev.vars`:

```bash
SLOW_MODE_ENABLED=true npm run dev
```

To turn Slow Mode off, unset the variables or set `SLOW_MODE_ENABLED=false`
(or `SLOW_MODE_PROFILE=NORMAL`).

## What the Slow Mode journeys check

`tests/slow-mode/slow-mode.spec.ts`, desktop and mobile:

1. Initial load: the page is delayed once (`X-Slow-Mode-Delay` is one number),
   one H1, layout shift (CLS) below 0.1.
2. Navigation between pages, plus a quick change of mind: the later page wins.
3. Contact form (create, save): "Lähetetään…" and a disabled, `aria-busy`
   button while waiting, values kept, a double click sends one request, one email.
4. Contact form error: a dropped connection ends loading, shows the Finnish
   error and keeps the text.
5. Booking (create): the confirm button shows "Vahvistetaan…" and is disabled;
   a double click creates exactly one booking and one email.
6. Two customers booking at the same time: both succeed, nothing duplicated.
7. Admin (desktop): sign in ("Odota…" while waiting), the "Ladataan…" state
   while data loads, search and open a booking, cancel it (update), upload an
   image and delete it (files), sign out.

## Known limitations

- `next dev` delays only `/api/*`; page navigation is delayed only in the built
  Worker (`wrangler dev`, the test servers).
- Static assets are not delayed by the server part; use `NETWORK_PROFILE`.
- Network throttling works in Chromium only (Chrome DevTools Protocol).
  Packet loss needs a Chromium that supports the CDP `packetLoss` parameter;
  otherwise it is skipped silently.
- The whole delay is added before the first byte of the response; a streamed
  page then streams at normal speed (combine with `NETWORK_PROFILE` for slow
  transfer).
- Turnstile and the email API are local mocks in these tests, so their real
  latency is not simulated.
