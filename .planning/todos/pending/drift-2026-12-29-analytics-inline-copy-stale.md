# Inlined Dawn Analytics is v1.3.0; the canonical module is v1.5.0

Priority: medium
Source: `.planning/audits/drift-2026-12-29.md` D7

## Evidence

index.html:147 (`$lib_version: '1.3.0'`). `node scripts/check-inline.mjs` in the dawn-analytics repo: `FAIL ... stale or edited copy`, canonical 1.5.0.

## Why it matters

`session_end` sends `duration_bucket`, which the canonical file calls undeclared since v1.5.0 (it is `duration_s` now), so a report that reads `duration_s` would miss this product (reports not checked). Nothing in this repo checks the copy.

## Suggested fix

Re-inline the canonical file and run check-inline in the tests or build. Reuse: dawn-analytics `browser/dawn-analytics.js`.
