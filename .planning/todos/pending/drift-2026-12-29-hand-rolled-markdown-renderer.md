# src/canon/md.js is a hand-rolled Markdown renderer with three known bugs

Priority: low
Source: `.planning/audits/drift-2026-12-29.md` D12

## Evidence

src/canon/md.js (56 lines); pinned at test/canon-gaps.test.mjs:69 and :86; the third, `----` rendering as text, was reproduced here and is pinned only on the unmerged branch (6c85da7).

## Why it matters

Re-implements a vetted library. Reuse: `markdown-it` with `html: false`, which escapes raw HTML and rejects `javascript:` links by default.

## Suggested fix

Swap it in, keep the existing XSS tests, compare the /canon/ bundle size.
