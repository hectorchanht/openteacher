# CI gates on 52 tests, the repo has 159: local main is 8 commits ahead of origin

Priority: high
Source: `.planning/audits/drift-2026-12-29.md` D3

## Evidence

`git status -sb`: `main...origin/main [ahead 8]`, oldest 424ba2e (2026-12-14). `.planning/audits/coverage-2026-12-28.md` records 52 tests on origin/main and 159 here.

## Why it matters

The deploy gate misses all coverage added since 2026-12-14. Repeated pitfall: the same gap already broke two tests when origin moved on (coverage-2026-12-28.md, "Two stale tests fixed").

## Suggested fix

Push main. It triggers a production deploy through the gated pipeline, so this read-only audit did not do it. Then make each audit cycle end with a pushed main.
