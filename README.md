# OpenTeacher

**Everything you want to learn, handed to you.**

OpenTeacher is the teaching hall of OpenSchool (Dawn Studio): a teaching engine that turns any verified canon into a learnable path. AI as teacher, not answer machine — the one measure is *are you smarter afterwards?*

**Live:** https://openteacher.dawnstudio.app/

## v2 — Svelte

A single-page, offline-first static app built with **Svelte 5 + Vite** (no trackers). The build output in `dist/` is uploaded as-is to the Cloudflare Pages project `openteacher`; the custom domain is `openteacher.dawnstudio.app`.

```bash
npm install
npm run build   # → dist/
```

Deployed == GitHub: everything needed to reproduce the deployed site is in this repo (source in `src/`, static assets in `public/`, content in `src/lib/data.js`).

- **The first path — "The OpenTeacher Way"**: the six Dawn teaching rules from the pedagogy playbook, each as a short teach card followed by a check. Wrong answers get a hint and a retry — never a punishment. Checks carry the affordance treatment: a "Your move — tap one answer" pill, A/B/C/D letter chips, press states, and a "Needs your answer" marker until answered.
- **Boss gate**: a mixed 3-question check drawn from all six steps (interleaved teach-back). One shot each; clear all three or retry until you do — the gate visibly opens (spring animation) when you clear it. Failure is part of the design.
- **Progress map** persisted in `localStorage` (same key/shape as v1 — progress carries over); bilingual EN / 繁中 toggle. Map nodes light up with spring motion; all animation collapses to instant under `prefers-reduced-motion`.
- **Subjects coming, honestly labelled**: Bible (OpenBible), Law (OpenLaw), Health (OpenHealth), Papers, Buddha, Earth.

## v1

Was a single-file static page (no build step). v2 carries its content, behaviour and chrome over exactly, and adds the Svelte animation/interaction layer.

Doctrine: [`docs/pedagogy/pedagogy-playbook-v1.md`](docs/pedagogy/pedagogy-playbook-v1.md) (the constitution; mirror of `~/workspace/openteacher/` on the VM) — teach-back, spaced + mixed checks, honesty labels, level from the learner never from age, discovery first. §11 adds the 五十三參 multi-teacher relay architecture, §12 the five 善知識 patterns as teach-back-ladder acceptance criteria, §13 + [`harvest-v1.md`](docs/pedagogy/harvest-v1.md) the Zen / chavruta / Montessori / Freire harvest through the concept gate.

## Tests

```bash
npm test   # node:test, no extra deps
```

`test/ladder.test.mjs` checks the live path content (`src/lib/data.js`) against the playbook §12 acceptance criteria (`src/lib/ladder.js`), checks that the §12 table and the code criteria list match, and proves each automatic criterion fails on a deliberately broken fixture. `ladder.js` is not imported by the app, so the deployed bundle is unchanged.

`test/progress.test.mjs` pins the saved-progress seam in `src/lib/state.svelte.js` (compiled with the Svelte compiler already in devDependencies and run against a fake `localStorage`): the v1 key and shape, corrupt or blocked storage falling back to a fresh start, one progress slot per step in `data.js`, plus en/zh parity of the UI copy and that every `t.<key>` a component reads exists.

## Canon DB + Explorer (`/canon/`)

The one OpenSchool canon DB (Hector 2026-11-21): every MD Muse generates for the school is a row in `public/canon/canon.json`, with truth labels, jurisdiction, sources and label damage kept **as fields**. Built only by `canon/ingest.mjs` from `canon/manifest.json` (+ `canon/queue.jsonl` for Space seeds) — never hand-edited.

```bash
node canon/ingest.mjs                     # rebuild + verify (exit 1 on any problem)
node canon/ingest.mjs check               # verify committed DB vs sources; loose MD under canon/sources fails
node canon/ingest.mjs add <f.md> --hall <hall> --kind <kind> --origin <origin>   # FUTURE RULE: an MD is done once added
node canon/ingest.mjs seed <f.md> --hall <hall> --space <name>                   # SPACES ARE SEEDS
node canon/ingest.mjs sweep <root> [--add]                                       # PAST SWEEP
```

`npm run build` runs `check` first, so a stale DB cannot deploy. The Canon Explorer (`canon/index.html` → `/canon/`) is a live query over that JSON: combinable facets (hall, label, jurisdiction, source type, topic, origin, date, link degree), shelf / timeline / link graph / charts / table / integrity views, full-text search. Known gaps live in the manifest's `missing` rows and show in the Explorer.

## Chrome (shared Dawn component)

The header and footer come from the ONE shared Dawn chrome component, https://dawnstudio.app/lib/dawn-chrome/v1/dawn-chrome.mjs (source: hectorchanht/dawn-studio `lib/dawn-chrome/v1`). This repo keeps only its props in `dawn-chrome.json`: `src/App.svelte` carries the generated header + footer regions (Svelte keeps them verbatim, so `{t.hall}` and the language buttons' `onclick` work), `index.html` the style region, `canon/index.html` the footer. Never hand-edit a `<!--dawn-chrome:…-->` region: edit the props and run `npm run chrome:sync`. `npm run build` runs `node scripts/dawn-chrome.mjs check` first (it fetches the current component), so drift or a canon change not yet synced cannot deploy.
