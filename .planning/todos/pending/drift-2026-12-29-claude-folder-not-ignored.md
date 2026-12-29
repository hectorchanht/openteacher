# .claude/ is not git-ignored

Priority: low
Source: `.planning/audits/drift-2026-12-29-crosscheck.md` X3

## Evidence

.gitignore lists only `node_modules` and `dist`; `git status` in the main checkout shows `?? .claude/`.

## Why it matters

`git add -A` would stage the session worktrees.

## Suggested fix

Add `.claude/worktrees/` to .gitignore, which leaves room for tracked skills or settings later.
