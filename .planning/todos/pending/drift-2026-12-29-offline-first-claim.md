# README says "offline-first"; there is no service worker

Priority: medium
Source: `.planning/audits/drift-2026-12-29.md` D8

## Evidence

README.en.md:13, README.md:13. No `serviceWorker` in `src/`, `public/`, `canon/index.html` or `vite.config.js`. The teach-back path also needs the network by design (README.en.md, "Teach-back paths").

## Why it matters

The site cannot be opened offline.

## Suggested fix

Drop the claim, or add a service worker (`vite-plugin-pwa`) if offline use is wanted.
