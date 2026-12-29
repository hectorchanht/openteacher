# Public copy says "no trackers"; the page sends PostHog events

Priority: high
Source: `.planning/audits/drift-2026-12-29.md` D1

## Evidence

README.en.md:13 and README.md:13 ("no trackers"), src/lib/data.js:11 ("nothing taken from the student") vs index.html:38 onward and :370 (`DA.init`, pageview, anonymous ID, error capture). index.html:38 says "opt-out supported", but no code in `src/` calls `DA.setOptOut`, so a learner has no control to opt out with (Do-Not-Track is honoured).

## Why it matters

False privacy claim to learners. The README line predates analytics (fd7799a, 2026-11-30) and was carried into the 2026-12-27 translation.

## Suggested fix

Correct both READMEs ("anonymous analytics, no ads, no profile") and add an opt-out control beside Reset. The data.js sentence is Hector's copy: ask before changing it.
