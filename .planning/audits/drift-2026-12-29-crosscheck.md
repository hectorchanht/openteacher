# Drift audit 2026-12-29: cross-check from a second checkout

The same drift task ran twice on 2026-12-29. The first run, in another checkout, produced `drift-2026-12-29.md` (D1-D16, commit a5da854, branch `worktree-drift-2026-12-29`). This run audited local `main` ffab646 independently, found that branch on fetch, adopted its commit unchanged by cherry-pick, and records here only what differs. Numbers in `drift-2026-12-29.md` describe the other checkout's `main` (3d7c0eb); numbers here describe this one.

Read-only: no product code changed.

## New findings

| ID | Severity | Finding | Todo |
|---|---|---|---|
| X1 | high | Two checkouts have divergent, unpushed `main` branches and repeat each other's work | `two-diverged-local-mains` |
| X2 | medium | Lessons tell learners that material comes back after 1, 3 and 7 days; nothing schedules it | `lesson-promises-spaced-review` |
| X3 | low | `.claude/` (session worktrees) is not git-ignored | `claude-folder-not-ignored` |

### X1. Two checkouts have divergent, unpushed `main` branches

- Evidence: this checkout's `main` is ffab646, 8 commits ahead of origin/main 21a3e90. The other's is 3d7c0eb, also 8 ahead, with different commits (`git log origin/main..<sha>`). Both hold coverage burns dated 12-14, 12-21 and 12-28 over the same modules, and both ran this audit.
- Evidence: `git merge-tree --write-tree main origin/worktree-drift-2026-12-29` conflicts in `test/canon.test.mjs` and `test/live-check-cli.test.mjs`; everything else merges.
- Effect: this is the cause behind D3 and D5. Until one line reaches origin, each scheduled session extends its own copy.

### X2. Lessons promise spaced review that does not exist

- Evidence: src/lib/data.js:87-88 ("OpenTeacher schedules exactly that: what you learn returns after a day, three days, a week") and src/lib/data.js:20 and :48 ("mastery gets re-tested down the road").
- Evidence: the intervals exist only in src/lib/ladder.js (`intervalsDays`), which the app does not import. Saved progress is `{ steps, boss, lang }` with no dates (src/lib/state.svelte.js:25).
- Effect: a false statement to learners inside the honesty-first product. The playbook (rule 3, section 4 step 7) specifies the schedule, so this is an unbuilt feature described as live.

### X3. `.claude/` is not git-ignored

- Evidence: .gitignore lists only `node_modules` and `dist`; `git status` in the main checkout shows `?? .claude/`, which holds the session worktrees.
- Effect: `git add -A` there would stage nested worktrees.

## Correction to D5

D5 suggests retiring `origin/worktree-coverage-burn-2026-12-28` as superseded after porting three items. That branch is this checkout's `main` (ffab646), not a stray branch. Do not delete it before X1 is settled. The two lines should be merged, not one dropped.

## Confirmed here

- D1: `DA.init` at index.html:370; no `setOptOut` call in `src/`.
- D2: `/no-such-page` answers 200 on the live site.
- D3, D4 (from this side): `npm test` on ffab646 gives 130 tests, 122 pass, 0 fail, 7 todo, 1 skip; origin/main has 52.
- D8, D9, D13, D14, D15, D16: same evidence on ffab646.
- Live site equals the origin/main build (`live-check.mjs`: ok, 5 files), and the live teach-back contract test passes.
- D5, D6, D7, D10, D11, D12: evidence not fully re-run here.

## Duplicate code

`node /Users/muse/agent-board/tools/dup-sweep/sweep.js repo .` on ffab646: 1 clone, 9 duplicatedLines, 4455 lines. Same clone and same count as D15, so the baseline stands: **1 clone / 9 lines**.

## Lesson

Fetch and look for a branch with the same task before starting a scheduled sweep. Here `git fetch` was run only after the first round of checks.
