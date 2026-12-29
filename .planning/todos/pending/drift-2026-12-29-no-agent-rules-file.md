# The repo has no CLAUDE.md or AGENTS.md

Priority: medium
Source: `.planning/audits/drift-2026-12-29.md` D9

## Evidence

`git ls-files` lists neither. Binding rules are scattered: src/lib/data.js:2 (do not edit Hector's copy without his say), README.en.md "Canon DB" (never hand-edit canon.json), .github/workflows/deploy.yml header (a push to main deploys production).

## Why it matters

Agent sessions work here weekly and see none of these unless they open the right file.

## Suggested fix

Add a short CLAUDE.md with those three rules, the Node version and `npm test`.
