# Unknown paths answer 200; the 404 page was built and never merged

Priority: high
Source: `.planning/audits/drift-2026-12-29.md` D2

## Evidence

`curl` on 2026-12-29: `/nope-xyz` 200 and `/assets/nope.js` 200. `public/404.html` exists only in 368d544 on `origin/dawn-404` (2026-12-10); no 404 file on main.

## Why it matters

Soft 404s get indexed, and a missing script is answered with HTML. The commit waited for "a deploy run"; push-to-deploy has existed since c78b37d (2026-12-14).

## Suggested fix

Merge 368d544 and add an unknown-path check to live-check.mjs.
