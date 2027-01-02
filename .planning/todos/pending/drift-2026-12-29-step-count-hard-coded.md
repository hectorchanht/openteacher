# "6 steps" is hard-coded although the step count is data

Priority: low
Source: `.planning/audits/drift-2026-12-29.md` D13

## Evidence

src/lib/StepCard.svelte:9 (`of 6`), src/lib/data.js:18 and :46 (`mapMid`). src/lib/state.svelte.js:9 already uses `STEPS.length` (fix e5548f1).

## Why it matters

Pitfall fixed once in saved progress and left in the text: a seventh step would read "Step 7 of 6".

## Suggested fix

Use `STEPS.length` in the kicker and pass the total to `mapMid`.
