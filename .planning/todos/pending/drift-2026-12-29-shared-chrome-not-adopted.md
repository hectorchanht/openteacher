# Header and footer are a hand copy; the shared Dawn chrome adoption was never merged

Priority: medium
Source: `.planning/audits/drift-2026-12-29.md` D6

## Evidence

Footer is hand-written in src/App.svelte; canon/index.html has its own header and footer. db45695 on `origin/dawn-chrome` (2026-12-10) replaces them with `dawnstudio.app/lib/dawn-chrome/v1` and a drift check in the build.

## Why it matters

Copy of an existing shared module: fleet chrome changes do not reach this site. Reuse: `dawn-chrome/v1`.

## Suggested fix

Rebase db45695 onto main. App.svelte has moved since, so expect conflicts. The component URL still serves (200 on 2026-12-29).
