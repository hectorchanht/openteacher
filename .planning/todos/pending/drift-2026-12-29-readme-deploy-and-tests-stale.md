# README does not describe the deploy pipeline or most tests

Priority: low
Source: `.planning/audits/drift-2026-12-29.md` D10

## Evidence

README.en.md:13 says only that `dist/` is "uploaded as-is"; neither README mentions .github/workflows/deploy.yml, `PROD_DEPLOY`, the live check or the rollback. The Tests section names 3 of the 12 files in `test/`.

## Why it matters

A reader cannot tell that pushing main ships to production.

## Suggested fix

Add a Deploy section; replace the per-file test prose with one line per area. Update both languages.
