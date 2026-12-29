# Lessons promise spaced review that does not exist

Priority: medium
Source: `.planning/audits/drift-2026-12-29-crosscheck.md` X2

## Evidence

src/lib/data.js:87-88 says OpenTeacher brings material back after a day, three days and a week; :20 and :48 say mastery is re-tested later. The app stores no dates (src/lib/state.svelte.js:25) and does not import `intervalsDays` (src/lib/ladder.js).

## Why it matters

It tells learners a feature is live when it is not built.

## Suggested fix

Build the 1/3/7/21-day review from the playbook, or reword the copy as a plan. The copy is Hector's (src/lib/data.js:2), so rewording needs his approval.
