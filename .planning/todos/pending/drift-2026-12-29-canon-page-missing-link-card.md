# /canon/ is in the sitemap without a canonical URL or social preview

Priority: low
Source: `.planning/audits/drift-2026-12-29.md` D14

## Evidence

public/sitemap.xml lists `/canon/`; canon/index.html has no `rel=canonical` and no `og:` tags. test/indexing.test.mjs checks only `index.html`.

## Why it matters

The indexing fix c2f5108 covered one of the two public pages.

## Suggested fix

Add the tags and extend the indexing test to both pages.
