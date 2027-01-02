# 16 known bugs were recorded in audits and none was filed as a todo

Priority: high
Source: `.planning/audits/drift-2026-12-29.md` D4

## Evidence

`.planning/todos/pending/` was empty; 15 failing `todo` tests (`npm test`: 159 tests, 143 pass, 15 todo, 1 skip). Bug list: `.planning/audits/coverage-2026-12-14.md` 1-9, `coverage-2026-12-21.md` 10-13, `coverage-2026-12-28.md` 14-16. Bug 13 has no test. Data loss: 14 (test/teachback.test.mjs:116, two tabs erase each other's words) and 4 (test/canon-ingest.test.mjs:181, `add` overwrites a committed source; canon/ingest.mjs:66).

## Why it matters

`todo` tests never turn the suite red, so the list only grows: 3, 9, 12, 15 over two weeks.

## Suggested fix

Fix 14 first, then 4, then 12 (page crash, test/components.test.mjs:382). Drop the `todo` flag with each fix.
