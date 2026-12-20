# TriAD Performance Audit

## Purpose

This document defines a repeatable Lighthouse lab procedure for the production build on mobile and desktop. Lab reports support investigation and comparison; they do not establish real-user Core Web Vitals compliance.

## Prerequisites

- Node.js 24 and npm (the versions used by CI).
- Google Chrome or Chromium available to Lighthouse.
- Dependencies installed with npm ci.
- A clean production build.

The audit runner invokes Lighthouse through npm exec; Lighthouse is not a runtime dependency. The first run may download the CLI package.

## Reproducible local run

**PowerShell window 1 — build and serve the production output:**

~~~powershell
Set-Location -LiteralPath 'B:\Duong'
npm ci
npm run build
npm run preview -- --host 127.0.0.1 --port 4173 --strictPort
~~~

Keep this window open.

**PowerShell window 2 — run both Lighthouse profiles:**

~~~powershell
Set-Location -LiteralPath 'B:\Duong'
npm run performance:audit -- --url http://127.0.0.1:4173
~~~

The runner executes a default mobile profile and a desktop profile. It writes machine-readable reports to:

- artifacts/performance/lighthouse-mobile.json
- artifacts/performance/lighthouse-desktop.json

The output directory is local evidence and should not be committed by default. Preserve the reports when comparing runs.

## Metrics and interpretation

The runner prints Performance score, FCP, LCP, INP (when exposed by the report), CLS and TBT. A Lighthouse lab run may not produce an INP value; do not substitute TBT and label it INP.

Lighthouse results vary with CPU load, browser version, network conditions, cache state and concurrent processes. For a defensible comparison:

1. Record commit SHA, date/time, Node/npm versions, Chrome version, OS, target URL and Lighthouse version.
2. Run each profile at least three times under the same conditions.
3. Compare medians, not the single best run.
4. Keep mobile and desktop results separate.
5. Treat lab LCP/CLS as diagnostics. Use CrUX or real-user monitoring before making field Core Web Vitals claims.
6. Claim improvement only when the same environment and methodology show a repeatable change.

## Measured image-delivery update — 6 December 2026

[Issue #92](https://github.com/Thang4869/TriAD-12/issues/92) was reopened after PR #127 merged so the final field-data limitation could be recorded explicitly. The frontend lab audit, regression checks and CI performance workflow are merged; field Core Web Vitals remain not measured because CrUX has no eligible PHONE or DESKTOP record.

### Test environment

- HEAD at measurement: `45dd0dcbcfec1c7f6d8e0fe883cd0740edc01271` (local working tree; no commit created for this change).
- Windows 11 Home Single Language; Node.js `v24.14.0`; npm `11.20.0`; Vite `8.3.1`.
- Lighthouse `13.7.0`; Headless Chrome `158.0.0.0`.
- Target: production build served at `http://127.0.0.1:4173`.
- Mobile: `412 × 823`, device scale factor `1.75`; desktop: `1350 × 940`, device scale factor `1`.
- Three runs per profile before and after; values below are medians. INP was not exposed by these lab runs and is intentionally not inferred from TBT.

### Lighthouse medians

| Profile | Metric | Baseline | After image update |
| --- | --- | ---: | ---: |
| Mobile | Performance | 99 | 99 |
| Mobile | FCP | 1,359 ms | 1,313 ms |
| Mobile | LCP | 2,119 ms | 1,832 ms |
| Mobile | CLS | 0.0000 | 0.0031 |
| Mobile | TBT | 26 ms | 30.5 ms |
| Desktop | Performance | 100 | 100 |
| Desktop | FCP | 321 ms | 340 ms |
| Desktop | LCP | 464 ms | 449 ms |
| Desktop | CLS | 0.0006 | 0.0015 |
| Desktop | TBT | 0 ms | 0 ms |

LCP median improved by approximately **13.5% on mobile** and **3.1% on desktop**. Performance scores stayed at 99 (mobile) and 100 (desktop); FCP/TBT changes are recorded rather than presented as improvements.

### Change and verification

- Added `11-680.webp`, `12-640.webp` and `13-448.webp` as intermediate responsive candidates.
- Updated the homepage hero and about-preview `srcset`/`sizes`, and added the new assets to the Vite production asset list.
- Lighthouse Image Delivery changed from score `0.5` with estimated savings of 79 KiB (mobile) and 33 KiB (desktop) to score `1` with no remaining estimated savings in the final runs.
- Playwright confirmed the expected candidates load at mobile and desktop viewports with no image request failures.
- `npm run build` passed; `npm test -- --run` passed: 68 files, 1,166 tests.

Machine-readable reports are retained locally under `artifacts/performance/` as `lighthouse-{mobile,desktop}-run1..3.json` and `lighthouse-{mobile,desktop}-post-run1..3.json`. They are local evidence and should not be committed by default.

These are lab measurements only. They do not establish field INP or real-user Core Web Vitals compliance. The earlier merged work remains relevant:

- [PR #97](https://github.com/Thang4869/TriAD-12/pull/97): reduce homepage layout shifts and image payload.
- [PR #98](https://github.com/Thang4869/TriAD-12/pull/98): remove a mismatched hero-image preload.
- [PR #99](https://github.com/Thang4869/TriAD-12/pull/99): load only the required regular and fill icon weights.


## Production bundle budgets — 6 December 2026

A dependency-free production bundle check is merged into `.github/workflows/test.yml` on `main` (PR #127, merge commit `d54c926`). CI runs it after the production build. It measures gzip output from built JavaScript and CSS assets, reports each chunk, and fails the job when a budget is exceeded.

| Budget | Current build | CI limit |
| --- | ---: | ---: |
| Total JavaScript gzip | 40.21 KiB | 48 KiB |
| Largest JavaScript chunk gzip | 27.19 KiB | 32 KiB |
| Total CSS gzip | 14.32 KiB | 18 KiB |

Run locally with `npm run build` followed by `npm run performance:budget`. The limits intentionally leave a modest growth margin while catching material regressions; they are guardrails, not a claim that all code splitting or dependency work is complete. No bundle-visualizer dependency was added.
### Dependency and duplicate-package audit

The root package declares **zero runtime dependencies** and 14 development dependencies; `npm ls --omit=dev --depth=0` returns an empty production dependency tree. A package-lock inspection found 19 package names with more than one locked version among 388 package names, but **none has a production dependency path**. The duplicates are confined to build, lint and test tooling (for example, `magic-string`, `debug` and `lightningcss`). No duplicate runtime dependency was identified, so no dependency upgrade or deduplication was justified by this audit. Avoid running `npm dedupe` blindly because separate toolchains may require different versions.
### JavaScript loading and code splitting

The latest Vite production build transformed 102 modules and emitted separate chunks for `AdminController`, `AdminProductController`, `AdminManagementController`, `AuthService`, `ScrollRevealService`, `HeaderService` and `verifyEmail`. The three admin controller chunks are approximately 2.18�2.96 KiB gzip each; the shared `AuthService` chunk is 3.03 KiB gzip. The main application chunk is 27.19 KiB gzip. The latest build emitted no `INEFFECTIVE_DYNAMIC_IMPORT` warning. The existing multi-page entry configuration and route-conditional dynamic imports already defer the admin-only modules; no additional splitting change was justified by the measurements.

## Browser journey coverage

The Playwright suite now explicitly exercises the product detail modal: open from a product card, verify the selected product, enforce the minimum quantity, increment quantity, and dismiss with Escape. Existing E2E coverage also exercises product listing, cart drawer, and a complete authenticated checkout using controlled API fixtures.

Local verification on 6 December 2026: **8/8 Playwright E2E tests passed**. The local Vite server was run on port 3001 because port 3000 was already occupied. Some unrelated page tests still log a failed attempt to reach the absent local API before their fixtures take over; the E2E suite passed, but that log remains a signal to avoid interpreting these fixture tests as a live-backend acceptance run. The separate full-stack CI job remains the authoritative FE↔BE checkout test.

## Real-user Core Web Vitals — outstanding dependency

Field data retrieval is implemented and the repository secret `CRUX_API_KEY` is configured. The API requests completed successfully, but the 5 December 2026 page-level and origin-level queries returned **no eligible CrUX record** for PHONE or DESKTOP. This is an expected limitation for a portfolio/demo site with low real-user traffic, not a performance failure. Lighthouse lab runs cannot establish field Core Web Vitals. The repository currently has no configured RUM ingestion endpoint, analytics provider, or documented consent/data-retention policy for sending browser measurements. Adding a beacon to an arbitrary URL would either fail silently or transmit user telemetry without a verified receiver and privacy contract, so this audit deliberately does not do that.

For a field assessment, use the public production origin in PageSpeed Insights / Chrome UX Report when the origin has sufficient eligible Chrome traffic. Evaluate the 28-day field distribution at the 75th percentile, separately for mobile and desktop. If the site needs first-party RUM beyond CrUX availability, first approve an ingestion endpoint, data minimization, consent/legal basis, retention, and dashboard ownership; then instrument the standard `web-vitals` metrics against that endpoint. Until the workflow returns an eligible CrUX record, field INP and real-user CWV status must remain **not measured**, not PASS.


## Field Core Web Vitals — CrUX monitoring

A scheduled GitHub Actions workflow queries the [Google Chrome UX Report (CrUX) API](https://developer.chrome.com/docs/crux/api/) for the public GitHub Pages demo URL, separately for PHONE and DESKTOP. It requests the rolling field dataset and reports p75 for LCP, INP, CLS, FCP and TTFB. LCP, INP and CLS are assessed against Google's "good" thresholds (2,500 ms, 200 ms and 0.1 respectively); the report retains the raw p75 values and does not convert missing data into a passing result.

### Enable the monitor

1. In Google Cloud Console, enable the Chrome UX Report API for a project and create an API key. Restrict the key to the Chrome UX Report API.
2. In the GitHub repository, open **Settings → Secrets and variables → Actions → New repository secret**.
3. Name the secret `CRUX_API_KEY` and paste the key. Never put the key in a checked-in file or a `VITE_*` variable.
4. Run **Actions → CrUX Field Web Vitals → Run workflow**, or wait for the weekly Monday schedule.

The workflow skips the API request with an explicit warning when the secret is absent. A successful API response with no eligible record is reported as **no data**, not PASS. The JSON report is uploaded as a 30-day workflow artifact. The default URL is the GitHub Pages demo; update `CRUX_URL` in the workflow only when the intended public page changes.

Run locally after setting the key in the current PowerShell session:

~~~powershell
$env:CRUX_API_KEY = 'YOUR_RESTRICTED_CRUX_API_KEY'
$env:CRUX_URL = 'https://thang4869.github.io/TriAD-12/'
npm run performance:crux
Remove-Item Env:CRUX_API_KEY
~~~

The API key is sent only from the Node.js process to Google's CrUX API over HTTPS. It is not included in the report or console output. The monitor does not install browser analytics, set cookies, or collect identifiable first-party user data. CrUX is aggregated Chrome field data and may not have sufficient traffic for every URL/device class. Until an eligible record is returned, field Core Web Vitals remain **not measured**. This monitor does not prove Vercel staging or authenticated flows meet field thresholds.


## Synthetic browser traffic — repeatable lab simulation

Synthetic traffic is used to test how the site behaves under controlled concurrent browser sessions. It is explicitly **not real-user traffic**, not first-party RUM, and not CrUX data. The runner is intentionally restricted to loopback URLs so a test cannot accidentally generate artificial traffic against the public GitHub Pages site or contaminate field measurements.

### Local run

**PowerShell window 1 — build and serve the production output:**

~~~powershell
Set-Location -LiteralPath 'B:\Duong'
npm run build
npm run preview -- --host 127.0.0.1 --port 4173 --strictPort
~~~

Keep this window open.

**PowerShell window 2 — run simulated sessions:**

~~~powershell
Set-Location -LiteralPath 'B:\Duong'
npm run performance:synthetic -- --url http://127.0.0.1:4173 --users 5 --iterations 2
~~~

The runner launches independent Chromium contexts, alternates mobile-sized and desktop-sized viewports, visits the homepage and product listing, expands the paginated fixture, opens/dismisses a product modal, authenticates a synthetic test user, adds a product to the cart, opens the cart drawer, loads a checkout quote, applies a test discount, and submits a mocked COD checkout. All `/api/**` requests are intercepted with local fixtures; no request reaches a real backend and no real account, order, or payment is created. Defaults are five concurrent sessions and two journey iterations per session (20 page views). Limits are 10 concurrent sessions and five iterations to keep local resource use bounded.

### Evidence and interpretation

Each JSON artifact under `artifacts/performance/synthetic-traffic/` records:

- Explicit `classification: synthetic` and a warning that the measurements are simulated.
- Timestamp, Git commit SHA, working-tree dirty state, Node/platform metadata, target origin and scenario configuration.
- Per-page TTFB, FCP, LCP (when the browser exposes it), CLS calculated with the largest session-window algorithm (1-second gap / 5-second window) and the largest layout-shift entry with its affected element/geometry when supported, DOMContentLoaded, load event, transferred resource bytes, resource count, HTTP status, JavaScript errors, server errors and failed requests.
- Journey-action outcomes and elapsed time for product modal, synthetic login, add-to-cart, cart drawer, checkout quote, discount application and mocked COD checkout. Each API request is logged with method, path, fixture name, status and elapsed time; request bodies and personal data are not recorded.
- Synthetic INP estimate from Event Timing entries grouped by `interactionId` (nearest-rank p98 of observed interaction durations), alongside sample count, median, p75, min and max. If the browser does not expose usable entries, the value remains null. This is a lab-only interaction estimate, not field INP.

The `.github/workflows/synthetic-performance.yml` workflow is merged into `main` with PR #127. GitHub Actions run [#4](https://github.com/Thang4869/TriAD-12/actions/runs/47582881475) passed all steps and uploaded a 30-day JSON artifact (`triad-synthetic-performance-47582881475`). Reports are generated evidence and should not be committed by default. Compare runs only when the commit, runner/browser, viewport mix and scenario configuration are understood; synthetic percentiles are not Google's field Core Web Vitals.

### Current limitations

- The simulated sessions do not reproduce the diversity of real devices, networks, geographies, browser extensions, user behavior or cache histories.
- Synthetic INP is now observed with the browser Event Timing API for interactions at or above the 16 ms observation threshold. It is explicitly labelled synthetic and must not be presented as CrUX or real-user INP.
- The frontend runner uses deterministic local API fixtures. It validates frontend login/cart/checkout behavior and interaction timings, but does not itself validate backend authentication, inventory, persistence, checkout service latency, payment, or database load. A separate local k6 backend/database load validation is recorded below; the Frontend ↔ Backend auth/checkout E2E acceptance check passed in CI.
- CrUX remains **not measured** until eligible Chrome field data exists. Do not increase artificial traffic or relabel synthetic runs as real-user evidence.

### Initial synthetic diagnostic — 6 December 2026

One local smoke benchmark used five concurrent browser contexts, two iterations each and 20 total page views against the production preview. This is an initial diagnostic sample, **not a stable release baseline**.

| Metric | Median | p75 | Samples |
| --- | ---: | ---: | ---: |
| TTFB | 14.9 ms | 61 ms | 20 |
| FCP | 472 ms | 512 ms | 20 |
| LCP | 512 ms | 928 ms | 20 |
| Raw sum of layout-shift entries (not spec-compliant CLS) | 0.18 | 0.31 | 20 |

No JavaScript page errors or HTTP 5xx responses were observed in this run. The product listing showed a repeatable layout-shift signal: the largest shift source was `#footer-container`, moving from y=80 to approximately y=661 on desktop and y=64 to approximately y=685 on mobile while asynchronously loaded product content expanded the page. The single-run fixture is deterministic and does not represent the complete live catalog; investigate the layout reservation with the real expected page size before accepting a fix.

The first diagnostic runner version summed every layout-shift entry; that aggregate is not the CLS metric defined by Web Vitals. Treat the table's CLS-like row as diagnostic only. The valid evidence from this run is the layout-shift attribution and footer geometry; later reports use the correct session-window algorithm.

Artifact: `artifacts/performance/synthetic-traffic/synthetic-2026-12-05T21-24-32-967Z.json` (local, intentionally not committed). The result must not be compared directly with CrUX or interpreted as real-user CWV.

### Issue #92 — final engineering disposition (status reconciled 21 December 2026)

The engineering work tracked by Issue #92 is merged. Do not treat the historical implementation notes above as pending work:

- Production JavaScript/CSS gzip budgets are enforced by the merged Test & Coverage workflow (PR #127).
- Responsive image candidates and homepage image delivery changes are merged; the dated Lighthouse measurements above remain historical lab measurements, not a current performance baseline.
- Synthetic browser traffic and its GitHub Actions workflow are merged and active. The latest verified run on current HEAD `f5c20d9393d105511e896be3f9ea94fd80b4bd3f` is [Synthetic Performance run #86](https://github.com/Thang4869/TriAD-12/actions/runs/50605427866), completed successfully on 21 December 2026.
- The latest Test & Coverage run on that HEAD is [run #401](https://github.com/Thang4869/TriAD-12/actions/runs/50605427885), completed successfully. The latest Deploy run is [run #114](https://github.com/Thang4869/TriAD-12/actions/runs/50605427819), completed successfully.
- Vercel staging cache policy was deployed and its response headers were verified in the dated evidence below. API responses retain `no-store`.
- Responsive-image, bundle-budget, E2E and synthetic-journey evidence above is historical evidence with its stated test scope; it must not be represented as a fresh measurement of today's deployment.

**Still not measured:** field Core Web Vitals / field INP. The recorded CrUX queries returned no eligible PHONE or DESKTOP records. Synthetic Event Timing estimates are lab-only and are not field INP. Missing CrUX data is neither PASS nor a performance failure.

Issue #92's implementation scope is complete; the remaining limitation is the availability of eligible real-user Chrome field data. Keep the weekly CrUX monitor active and update this document only when a new eligible record or a materially new verified deployment measurement exists.

### CLS reservation change — corrected local post-change verification

Based on the synthetic attribution above, `src/styles/main.css` now reserves one viewport of space for `#products-container` while the product partial and API data are injected asynchronously. This keeps the footer below the initial viewport instead of allowing it to jump into view during loading.

A corrected five-session/two-iteration run produced 20 page views and 10/10 successful product-modal open/dismiss actions. The CLS algorithm now follows the largest session-window calculation rather than summing every shift entry. The latest aggregate CLS was median **0.00** / p75 **0.00**. The pre-fix diagnostic's largest individual shift was 0.585 on mobile and 0.272 on desktop, both attributed to `#footer-container`; its earlier aggregate sum is not comparable. The latest per-page/per-viewport breakdown was:

| Page / viewport | CLS median | CLS p75 | LCP median | LCP p75 | Samples |
| --- | ---: | ---: | ---: | ---: | ---: |
| Home / mobile | 0.01 | 0.01 | 280 ms | 304 ms | 4 |
| Home / desktop | 0.00 | 0.00 | 200 ms | 620 ms | 6 |
| Products / mobile | 0.00 | 0.00 | 172 ms | 496 ms | 4 |
| Products / desktop | 0.00 | 0.00 | 312 ms | 740 ms | 6 |

Bundle budgets remained within limits after the CSS change: JavaScript 40.21/48 KiB gzip, largest chunk 27.19/32 KiB, CSS 14.32/18 KiB. This is a local synthetic post-change result, not a field CWV claim. The reservation is a minimum viewport-height safeguard; a much taller real catalog may still need content-aware skeleton sizing and must be verified with the real product count. After the CSS change, Playwright E2E passed 8/8 with one worker. The review E2E initially timed out because its fifth rating star was below the viewport; the test now calls `scrollIntoViewIfNeeded()` before clicking. The full serial E2E suite subsequently passed 8/8.

Latest artifact: `artifacts/performance/synthetic-traffic/synthetic-2026-12-05T21-36-50-518Z.json` (local, not committed).

## Static asset cache audit — 6 December 2026

### Live response-header baseline

A direct HTTP GET/HEAD check against the deployed Vercel staging site (`https://triad-staging-three.vercel.app/`) returned HTTP 200, but first-party hashed JavaScript, CSS and an image all used `Cache-Control: public, max-age=0, must-revalidate`. The HTML document used the same revalidation policy. This means browser/CDN caches must revalidate these resources rather than reuse them for a meaningful freshness window.

The GitHub Pages demo (`https://thang4869.github.io/TriAD-12/`) returned `Cache-Control: max-age=600` for the HTML and checked same-origin JS, CSS and image resources. GitHub Pages response headers are controlled by the hosting platform; the Vercel configuration below does not change GitHub Pages behavior.

### Vercel configuration deployed to staging

`vercel.json` now declares:

- `/assets/:path*`: `public, max-age=31536000, immutable`. Vite emits fingerprinted asset filenames, so a changed bundle receives a new URL.
- `/images/:path*`: `public, max-age=86400, stale-while-revalidate=604800`. These image URLs are stable names rather than content-hashed names, so they are not marked immutable.
- `/api/:path*`: existing `no-store` policy is preserved for dynamic and authenticated API responses.

The configuration was committed as `7c30846` and deployed to the stable Vercel staging hostname. Post-deployment response headers were rechecked on 6 December 2026 and are recorded in the final verification section below.

## Paginated synthetic catalog stress test — 6 December 2026

The local-only synthetic runner now accepts `--catalog-size` (default 100; bounded to 500). It creates deterministic product fixtures and serves them through the same 12-item pagination flow used by the frontend. The browser automatically exercises every Load more page before recording the final CLS sample. Each product-page report records expected/rendered item counts, pages loaded, expansion duration and complete/incomplete status. An incomplete catalog expansion fails the run. The benchmark uses a DOM click for the off-screen Load more control rather than programmatic scrolling, avoiding scroll-induced viewport movement being misclassified as layout shift.

The merged GitHub Actions workflow exposes `catalog_size` as a manual input (default 100, maximum 500). The fixture is synthetic and does not contact the backend, create orders, or measure database load.

### Local results

| Synthetic catalog | Viewport | Products rendered | Pages | Catalog expansion | CLS | LCP |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| 100 | Desktop | 100/100 | 9 | 779 ms | 0.0002 | 476 ms |
| 100 | Mobile | 100/100 | 9 | 855 ms | 0.0036 | 428 ms |
| 500 | Desktop | 500/500 | 42 | 2,286 ms | 0.0016 | 360 ms |
| 500 | Mobile | 500/500 | 42 | 2,268 ms | 0.0019 | 420 ms |

The 500-item run used two concurrent browser sessions (one desktop and one mobile), one iteration and four total page views. Both sessions rendered all 500 fixture products, with no page errors and 2/2 product-modal journeys passing. Across the four page views, CLS median was 0.0016 and p75 was 0.0019. These are single-run local synthetic observations, not a release baseline or field Core Web Vitals claim.

Artifacts are retained locally and ignored by Git:

- `artifacts/performance/synthetic-traffic/synthetic-2026-12-05T21-48-47-146Z.json` (100 products)
- `artifacts/performance/synthetic-traffic/synthetic-2026-12-05T21-49-59-693Z.json` (500 products)

### Remaining limitation

The live Vercel staging API is now reachable and reports `total = 3`. Therefore, 500 products is a bounded synthetic stress fixture, **not proof that the complete live catalog was measured**. Repeat the stress test with the actual catalog total if it grows materially. PR #127 is merged and its required CI checks passed; the remaining external limitation is the absence of eligible CrUX field data.


### Live staging catalog and cache re-check � 6 December 2026

The deployed staging API `https://triad-staging-three.vercel.app/api/products?page=1&limit=50` returned HTTP 200 with `data.total = 3`. These are staging fixtures, not a commercial production catalog. The frontend also contains a static fallback list of five products; these data sources must not be conflated. The 500-product benchmark below is a synthetic stress fixture, not the live catalog.

### Deployed Vercel cache policy � verified 6 December 2026

The cache configuration from commit `7c30846ab960fc356a4517d197818c6419acfb11` is deployed to the stable staging hostname `https://triad-staging-three.vercel.app/`. Direct HTTP checks returned HTTP 200 and the expected headers:

| Resource | Cache-Control | Result |
| --- | --- | --- |
| HTML `/` | `public, max-age=0, must-revalidate` | PASS � HTML revalidates |
| Fingerprinted JS `/assets/src-C-FmJW_1.js` | `public, max-age=31536000, immutable` | PASS |
| Fingerprinted CSS `/assets/src-UpQIJJRy.css` | `public, max-age=31536000, immutable` | PASS |
| Stable image `/images/11.webp` | `public, max-age=86400, stale-while-revalidate=604800` | PASS |
| API `/api/products?page=1&limit=50` | `no-store` | PASS � dynamic response is not cached |

The deployed image response was `image/webp`; the API returned the three staging fixture products and `total = 3`. This verifies the live staging response policy, not GitHub Pages headers. The same cache policy is tracked in `main` `vercel.json` at merge commit `d54c926`; the stable staging hostname was checked after deployment.

### Latest 500-product synthetic journey � 6 December 2026

The latest local run used two independent Chromium sessions (desktop and mobile), one iteration each and four total page views. Both sessions rendered all 500 synthetic products over 42 pages and completed the entire storefront journey using intercepted local API fixtures:

1. Open and dismiss product detail modal
2. Authenticate a synthetic test user
3. Add product to cart
4. Open cart drawer
5. Open checkout and load quote
6. Apply synthetic discount `SAVE5`
7. Submit mocked cash-on-delivery checkout

| Viewport | Catalog expansion | CLS | LCP | Synthetic INP estimate | Interactions observed |
| --- | ---: | ---: | ---: | ---: | ---: |
| Desktop | 2,100 ms (500/500) | 0.0004 | 308 ms | 80 ms | 9 |
| Mobile | 2,102 ms (500/500) | 0.0036 | 264 ms | 88 ms | 9 |

Across four page views, CLS median was 0.0036 / p75 0.0045; LCP median was 196 ms / p75 264 ms. Synthetic INP estimate median was 80 ms / p75 88 ms (two product-page samples). All 14/14 journey actions passed. The runner recorded 100 API calls: 86 product-list calls, two synthetic logins, four cart reads, two cart adds, four checkout quotes and two mocked COD submissions. There were zero unhandled API fixtures, JavaScript page errors, HTTP 5xx responses or failed requests.

The report includes each action's elapsed time and each API call's method, path, fixture name, status and duration; request bodies are not retained. Artifact: `artifacts/performance/synthetic-traffic/synthetic-2026-12-05T22-49-27-267Z.json` (local and ignored by Git). The report records HEAD `7c30846ab960fc356a4517d197818c6419acfb11` and `workingTreeDirty: true`, so these figures describe the local working tree on top of that commit, not the commit alone. All `/api/**` requests were intercepted; no real backend was contacted and no real account, order or payment was created.

The Event Timing estimate groups browser event entries by `interactionId` and uses the nearest-rank p98 of grouped durations. With this small number of interactions, p98 is effectively the slowest observed interaction. It is a useful lab signal only and is **not field INP**. The run is a single synthetic observation, not a release baseline, RUM or CrUX evidence.

### Latest CI failure analysis and local re-verification — 6 December 2026

The first PR #127 Actions run passed Test & Coverage but failed the synthetic browser workflow. Local reproduction identified two harness defects: the mock did not handle `GET /api/auth/csrf`, and the second journey iteration attempted to log in again even though the browser context retained the authenticated session. The mobile account control also closes its menu through the outside-click handler, so the repeat-session assertion now checks the authenticated header identity instead of requiring the menu to remain open.

The synthetic fixture now returns a per-user CSRF token, repeated iterations verify the existing synthetic session, and the workflow explicitly trusts its checked-out workspace for Git metadata. The same five-session/two-iteration/100-product local run then completed **70/70 journey actions**, with zero skipped or failed actions, zero unhandled API fixtures, zero page errors, zero HTTP 5xx responses and zero failed requests.

A high CLS outlier in the first corrected run (0.182, mobile homepage) exposed a separate layout issue: the eager hero image had no intrinsic dimensions, so the text column moved vertically when the image dimensions became known. Adding its verified 1535 × 1024 intrinsic dimensions to `pages/hero-content.html` reserves the image aspect ratio before load. The follow-up run reduced maximum observed CLS to 0.0324. Across 20 page views, CLS median was 0.0035 / p75 0.0076; LCP median was 340 ms / p75 436 ms; synthetic INP estimate median was 152 ms / p75 224 ms (10 product-page samples). These remain single-run local synthetic observations, not field CWV or a release baseline.

Latest local artifact: `artifacts/performance/synthetic-traffic/synthetic-2026-12-05T23-12-19-009Z.json`. It records the pre-fix HEAD `b5f9563dfbbc72b03078b41bbeb6d26632169fa5` and a dirty working tree; the corrected source changes were subsequently committed as `6827a6d9d7223431aa0bdb7617a48c29411c8a1b`.

## Backend and database synthetic load validation — 6 December 2026

The frontend mock benchmark is complemented by the existing k6 scenarios in `Thang4869/TriAD-Backend` at main commit `be47887335ddba8f95762b580ea8fa4a692a4ce0`. Both scenarios ran against a disposable local API, PostgreSQL 16 and Redis 7; the API readiness endpoint reported database, cache and queue components healthy. The test used 10 synthetic accounts and product fixtures. No staging or production endpoint was contacted.

| Scenario | VUs | RPS cap | Completed checkout cycles | HTTP / cart / checkout failures | Checkout p50 | p95 | p99 | Max |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Checkout baseline | 5 | 10 | 603 | 0 / 0 / 0 | 51.68 ms | 106.50 ms | 209.62 ms | 344.03 ms |
| Hot-product contention | 10 | 20 | 1,208 | 0 / 0 / 0 | 48.56 ms | 108.74 ms | 169.97 ms | 368.91 ms |

Observed throughput was 9.89 and 19.69 HTTP requests/second respectively. The contention scenario recorded zero transaction conflicts and zero retries. PostgreSQL connection monitoring sampled every five seconds for two minutes (24 samples): maximum 13 total connections and five active connections; averages were 12.62 total and 1.54 active.

Point-in-time resource snapshots (not peak values): PostgreSQL used 83.4 MiB at 18.53% CPU during baseline and 102.7 MiB at 39.65% CPU during contention. Redis used 8.38 MiB at 1.32% CPU and 12.09 MiB at 3.10% CPU respectively.

The test set `RATE_LIMIT_MAX=10000` only in the disposable local API and applied k6 request-rate caps; rate-limiter capacity was therefore not measured. The email worker was disabled and checkout used the synthetic COD path only. No email was delivered and no external payment provider was called. This is repeatable local load evidence, not a production or hosted-staging capacity guarantee. Sanitized results are retained locally at `E:\DNEK-issue92-perf\reports\performance\issue92r3-sanitized.json`; token-bearing temporary summaries were deleted.

## Final disposition — Issue #92 ready for closure after evidence update

PR [#127](https://github.com/Thang4869/TriAD-12/pull/127) was merged into `main` as `d54c92659d14e8df41ecd4f7a853c5a27e3c3f21`. Its five required checks passed. On the merge commit, GitHub Actions Synthetic Performance run [#4](https://github.com/Thang4869/TriAD-12/actions/runs/47582881475) passed and uploaded its artifact; Test & Coverage run #304 passed; the CrUX monitor run #3 completed successfully but returned no eligible PHONE or DESKTOP field record. The bundle budget check is enforced in CI, and the deployed staging cache headers were verified.

The frontend engineering scope and acceptance criteria are now evidenced by production bundle budgets, Lighthouse medians, responsive image delivery, code splitting, cache headers, synthetic storefront journeys, full-stack E2E, and the supplemental local backend/database load test. The only item that cannot be produced without eligible real visitors is **field Core Web Vitals / field INP**. Keep it explicitly **not measured**; synthetic INP is a lab estimate and must not be presented as field INP. The weekly CrUX monitor remains active so this evidence can be added if real Chrome field data becomes available.

After this documentation update is merged, Issue #92 can be closed as engineering work complete with the CrUX limitation retained in the issue.