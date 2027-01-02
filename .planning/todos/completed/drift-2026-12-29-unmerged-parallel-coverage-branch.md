# A second coverage branch holds 5 test commits and one bug main does not know

Priority: medium
Source: `.planning/audits/drift-2026-12-29.md` D5

## Evidence

`git cherry main origin/worktree-coverage-burn-2026-12-28`: fb00b68, 6c85da7, 45a99d3, fec9915, ffab646. Seven test files are not on main, among them `analytics.test.mjs`. 45a99d3 `test/ingest.test.mjs:139` pins: `add` writes the manifest and file before `rebuild()` verifies (canon/ingest.mjs:77 and :108), so a rejected add leaves `check` and the build failing.

## Why it matters

Two lines of sessions tested the same modules twice. The local branch of the same name points at a different commit (3d7c0eb).

## Suggested fix

Port what main lacks (analytics test, the add-before-verify pin, the `----` rule pin), then retire the branch as superseded.

## Closed 2026-12-29

Both coverage lines are merged (d35dc18); nothing test-related is left only on `origin/coverage-burn-2026-12-28-teachback-handlers`. See `.planning/audits/coverage-2026-12-29.md`.
