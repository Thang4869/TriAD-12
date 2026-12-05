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

## Current project status — 20 November 2026

[Issue #92](https://github.com/Thang4869/TriAD-12/issues/92) remains open even though its issue body currently has all acceptance checkboxes marked complete. Treat that checklist state as a tracking inconsistency, not proof that the measurement deliverable is accepted. Recent implementation changes associated with the performance work have merged:

- [PR #97](https://github.com/Thang4869/TriAD-12/pull/97): reduce homepage layout shifts and image payload.
- [PR #98](https://github.com/Thang4869/TriAD-12/pull/98): remove a mismatched hero-image preload.
- [PR #99](https://github.com/Thang4869/TriAD-12/pull/99): load only the required regular and fill icon weights.

The repository does not currently publish reproducible Lighthouse baseline and post-change medians in this document. Therefore no numerical performance gain, Lighthouse score or field Core Web Vitals pass is asserted here. Generate and review the reports above before adding such claims or closing the measurement work.

## Field Core Web Vitals — CrUX monitoring

Field data retrieval is implemented, but remains inactive until the repository secret `CRUX_API_KEY` is configured and the workflow returns an eligible CrUX record.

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
