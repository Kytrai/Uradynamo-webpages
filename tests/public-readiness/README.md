# Public readiness browser checks

This suite is separate from `playwright.config.ts`: it never invokes Supabase setup, resets data, submits forms, logs in, or uploads files. Its target must be a loopback origin. Browser mutation requests are blocked; APIRequestContext tests only issue GET requests. GET rendering can still perform normal application work, so use an isolated local environment without production bindings.

Start a local production build or Cloudflare preview, then run:

```powershell
$env:READINESS_BASE_URL = "http://127.0.0.1:3000"
npx playwright test --config playwright.readiness.config.ts
```

Install missing browser binaries separately with `npx playwright install chromium firefox webkit`. For a focused run append `--project chromium-desktop`. No server is automatically started and no application environment variables are overwritten.

Coverage: ten public routes, five desktop/mobile browser projects, render status, Finnish language, main/H1 landmarks, skip-link focus, missing image alternatives, ARIA description references, horizontal overflow, canonical paths, descriptions, Open Graph titles, parseable structured data, uncaught browser errors, menu Escape/focus/navigation, sitemap, robots, and 404 behavior.

Visual comparison is opt-in: set `READINESS_VISUAL_REGRESSION=1` and run with `--update-snapshots` to produce initial reference images. Initial references are **unreviewed** until a person checks and approves them. Commit approved references, then rerun without `--update-snapshots` to detect changes (0.5% maximum changed pixels). Use matching browser versions, OS, fonts, local CMS content, and preview build for reproducibility. The default run only captures evidence and makes no visual-regression claim.

Home, booking, and contact screenshots are attached to the HTML report for visual review. They are evidence captures, **not** approved regression baselines or proof of visual correctness. Screenshots may contain locally configured CMS content. Each public route also runs axe WCAG 2.0/2.1 A/AA checks with JSON evidence attached; passing automated checks does not establish full WCAG conformance. Manual screen-reader, zoom/reflow, form error, and real-device checks remain required. Booking/contact submission and admin/security workflows belong in a separately isolated integration suite.
