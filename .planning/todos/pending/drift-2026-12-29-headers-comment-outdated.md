# public/_headers explains a deploy path that is no longer used

Priority: low
Source: `.planning/audits/drift-2026-12-29.md` D16

## Evidence

public/_headers:2-7 describes a direct upload that ignores the file (checked 2026-11-29). Since c78b37d deploys run `wrangler pages deploy` (.github/workflows/deploy.yml), the path the comment says the file is kept for.

## Why it matters

The live `/assets/` header is correct (`max-age=31536000, immutable`), but its source is unclear: this file, the zone rule or both. Not determined here.

## Suggested fix

Probe once with a harmless header, then update the comment and drop the redundant carrier.
