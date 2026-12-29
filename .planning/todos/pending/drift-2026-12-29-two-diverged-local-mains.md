# Two checkouts have divergent, unpushed main branches

Priority: high
Source: `.planning/audits/drift-2026-12-29-crosscheck.md` X1

## Evidence

Local `main` is ffab646 in one checkout and 3d7c0eb in another. Each is 8 commits ahead of origin/main 21a3e90, with different commits. A trial merge conflicts in `test/canon.test.mjs` and `test/live-check-cli.test.mjs`.

## Why it matters

Scheduled sessions repeat the same coverage and audit work in both, and CI sees neither line.

## Suggested fix

Merge both lines on one branch, resolve the two test files, run the full suite, then push `main` (this deploys production; the changes are tests and docs only). Reset neither checkout until that is on origin. Afterwards schedule sessions in one checkout only. Closes D3 and D5 as well.
