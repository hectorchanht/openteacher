# The "Your move" pill markup is written twice

Priority: low
Source: `.planning/audits/drift-2026-12-29.md` D15

## Evidence

dup-sweep: src/lib/BossGate.svelte:99 = src/lib/StepCard.svelte:56, 9 lines.

## Why it matters

The only clone in the repo; an icon or wording change must be made twice.

## Suggested fix

Extract `MovePill.svelte` beside `OptionButton.svelte`, which was split out for the same reason.
