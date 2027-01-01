# OpenTeacher

**[繁體中文](README.md) | [English](README.en.md)**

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
- **Dark and light themes**: dark opens first, a saved choice wins; a header button switches (`@dawn-studio/theme`, `src/lib/theme.js`). Both sets of values sit side by side as `light-dark()` in `src/astryx-scope.css`, with text at 4.5:1 or better (`test/theme.test.mjs`). The Canon Explorer shares them.
- **Teach-back paths — OpenDeFi and OpenMetaphysics**: every OpenDeFi lesson, and every lesson of the OpenMetaphysics halls, as a card with its truth labels, check date, sources and a link to read it; then the learner explains it in their own words. See "Teach-back paths" below.
- **Subjects coming, honestly labelled**: Bible (OpenBible), Law (OpenLaw), Health (OpenHealth), Papers, Buddha, Earth.

## v1

Was a single-file static page (no build step). v2 carries its content, behaviour and chrome over exactly, and adds the Svelte animation/interaction layer.

Doctrine: [`docs/pedagogy/pedagogy-playbook-v1.md`](docs/pedagogy/pedagogy-playbook-v1.md) (the constitution; mirror of `~/workspace/openteacher/` on the VM) — teach-back, spaced + mixed checks, honesty labels, level from the learner never from age, discovery first. §11 adds the 五十三參 multi-teacher relay architecture, §12 the five 善知識 patterns as teach-back-ladder acceptance criteria, §13 + [`harvest-v1.md`](docs/pedagogy/harvest-v1.md) the Zen / chavruta / Montessori / Freire harvest through the concept gate.

## Offline

The first visit saves the whole school on the device: the lessons, the Canon Explorer and its database. After that it opens without a network. `offline.mjs` writes the list (`dist/sw.js`) from the build output, and the shared Dawn Offline module (dawn-studio `lib/dawn-offline`) does the saving. The teach-back paths below need a network, because their lessons belong to other products and are not copied here; without one, the path says so and links to the product.

## Teach-back paths (lessons another Dawn product owns)

`src/lib/teachback.js` reads the lesson file of each product in `PATHS` in the browser when the learner opens that path, never at build time, so a new lesson appears with no deploy here:

| Path | File | Format |
|---|---|---|
| `opendefi` | https://opendefi.dawnstudio.app/lessons.json | `opendefi.lessons/v1` |
| `openmetaphysics` | https://openmetaphysics.dawnstudio.app/lessons.json | `openmetaphysics.lessons/v1` |

The product owns every title, label, date and source; none is copied into this repo or into storage. The agreed contract is in OpenDeFi's `GRILLING.md`, "Q4a format fit".

- Needed fields: `format` and, per lesson, `id`, `url`, `title.en`, `title.zh`, `label`, `checked`, `sources[].url`, `sources[].title`. Optional: `group` (a heading above the lessons that share it, such as a hall), `labels` (every kind of claim in the lesson, shown instead of the one `label`), `sources[].title_zh`. Any other field is ignored. If one of these changes shape, or the file cannot load, the path says so and links to that product.
- Deep link: `https://openteacher.dawnstudio.app/#path=<path>&lesson=<id>`. An unknown id opens the path and says the lesson was not found.
- Progress is saved by lesson id in this browser (`openteacher-v1-teachback`), apart from the first path's key. "Reset my progress" drops the claims and keeps the learner's words.
- Finishing a card is the learner's own claim and is labelled so. It does not award ladder rung 2, which needs a judge.
- Another product joins with one entry in `PATHS`; the page shows every entry, and the daily contract check reads every entry.

## Tests

```bash
npm test   # node:test, no extra deps
```

`test/ladder.test.mjs` checks the live path content (`src/lib/data.js`) against the playbook §12 acceptance criteria (`src/lib/ladder.js`), checks that the §12 table and the code criteria list match, and proves each automatic criterion fails on a deliberately broken fixture. `ladder.js` is not imported by the app, so the deployed bundle is unchanged.

`test/progress.test.mjs` pins the saved-progress seam in `src/lib/state.svelte.js` (compiled with the Svelte compiler already in devDependencies and run against a fake `localStorage`): the v1 key and shape, corrupt or blocked storage falling back to a fresh start, one progress slot per step in `data.js`, plus en/zh parity of the UI copy and that every `t.<key>` a component reads exists.

`test/teachback.test.mjs` pins the teach-back reader, its deep link, its saved progress and the rendered card. With `TEACHBACK_LIVE=1` it also reads the real files; `.github/workflows/teachback-contract.yml` does that daily and turns red on drift, outside the deploy gate.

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
