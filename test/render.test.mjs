// Render tests: the Svelte components (App, ProgressMap, StepCard, BossGate) server-rendered
// against chosen progress states, so what the learner SEES for a given store is pinned.
// Run: npm test   (node:test, no extra deps — a module hook compiles .svelte / .svelte.js with
// the Svelte compiler already in devDependencies; @dawn-studio/astryx-svelte ships TS source,
// so it is swapped for three pass-through stubs: Button, Card, Theme).
//
// Seams pinned:
//  - AC-JC-3 (a [design] criterion with no automation until now): the boss stays locked
//    until EVERY step is lit; then it offers the start button; once cleared it shows cleared.
//  - The map note matches progress: start / mid (n of N) / ready / done.
//  - One step card and one map node per step in data.js, plus the boss node.
//  - A lit step shows its done badge and disables its options; an unlit one asks for a move.
//  - Language switch renders the zh copy, not the en copy.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { readFileSync } from 'node:fs';
import { I18N, STEPS } from '../src/lib/data.js';

const ROOT = new URL('../', import.meta.url).href;
const STUBS = {
  Button: '<script>let { children, ...rest } = $props();</script><button type="button" data-stub="Button" class={rest.class}>{@render children?.()}</button>',
  Card: '<script>let { children, ...rest } = $props();</script><div data-stub="Card" class={rest.class}>{@render children?.()}</div>',
  Theme: '<script>let { children } = $props();</script><div data-stub="Theme">{@render children?.()}</div>',
};

// Module hooks run off-thread from a data: URL, so every import they need is absolute.
const hooks = `
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { compile, compileModule } from ${JSON.stringify(import.meta.resolve('svelte/compiler'))};
const ROOT = ${JSON.stringify(ROOT)};
const STUBS = ${JSON.stringify(STUBS)};
export async function resolve(spec, ctx, next) {
  if (spec === '@dawn-studio/astryx-svelte') return { url: 'astryx-stub:index', shortCircuit: true };
  if (spec.startsWith('astryx-stub:')) return { url: spec, shortCircuit: true };
  if (ctx.parentURL && ctx.parentURL.startsWith('astryx-stub:')) return next(spec, { ...ctx, parentURL: ROOT + 'package.json' });
  return next(spec, ctx);
}
export async function load(url, ctx, next) {
  if (url === 'astryx-stub:index')
    return { format: 'module', shortCircuit: true,
      source: Object.keys(STUBS).map((n) => 'export { default as ' + n + ' } from "astryx-stub:' + n + '.svelte";').join('\\n') };
  if (url.startsWith('astryx-stub:')) {
    const name = url.slice('astryx-stub:'.length, -'.svelte'.length);
    return { format: 'module', shortCircuit: true, source: compile(STUBS[name], { generate: 'server', filename: name + '.svelte' }).js.code };
  }
  if (url.startsWith('file:') && url.endsWith('.svelte')) {
    const src = readFileSync(fileURLToPath(url), 'utf8');
    return { format: 'module', shortCircuit: true, source: compile(src, { generate: 'server', filename: fileURLToPath(url) }).js.code };
  }
  if (url.startsWith('file:') && url.endsWith('.svelte.js')) {
    const src = readFileSync(fileURLToPath(url), 'utf8');
    return { format: 'module', shortCircuit: true, source: compileModule(src, { generate: 'server', filename: fileURLToPath(url) }).js.code };
  }
  return next(url, ctx);
}`;
register(`data:text/javascript,${encodeURIComponent(hooks)}`);

// state.svelte.js reads localStorage at import time: give it an empty one (fresh start).
const mem = new Map();
globalThis.localStorage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };

const { render } = await import('svelte/server');
const { store } = await import('../src/lib/state.svelte.js');
const App = (await import('../src/App.svelte')).default;
const ProgressMap = (await import('../src/lib/ProgressMap.svelte')).default;
const StepCard = (await import('../src/lib/StepCard.svelte')).default;
const BossGate = (await import('../src/lib/BossGate.svelte')).default;

const N = STEPS.length;
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const html = (C, props = {}) => render(C, { props }).body;
const count = (s, re) => (s.match(re) || []).length;
function setProgress({ lit = 0, boss = false, lang = 'en' } = {}) {
  store.steps = STEPS.map((_, i) => i < lit);
  store.boss = boss;
  store.lang = lang;
}

test('AC-JC-3: the boss stays locked until every step is lit', () => {
  for (let lit = 0; lit < N; lit++) {
    setProgress({ lit });
    const h = html(BossGate);
    assert.ok(h.includes(esc(I18N.en.bossLocked)), `${lit}/${N} lit: locked copy missing`);
    assert.ok(!h.includes(esc(I18N.en.bossStart)), `${lit}/${N} lit: start button must not show`);
    assert.match(h, /class="gate[^"]*\blocked\b/, `${lit}/${N} lit: gate must carry the locked class`);
  }
});

test('AC-JC-3: all steps lit → the boss offers its start button, gate unlocked', () => {
  setProgress({ lit: N });
  const h = html(BossGate);
  assert.ok(h.includes(esc(I18N.en.bossStart)));
  assert.ok(!h.includes(esc(I18N.en.bossLocked)));
  assert.doesNotMatch(h, /class="gate[^"]*\blocked\b/);
  assert.match(h, /data-stub="Button"/, 'start is the Astryx Button');
});

test('cleared boss shows the cleared state and pass copy, no start button', () => {
  setProgress({ lit: N, boss: true });
  const h = html(BossGate);
  assert.ok(h.includes(esc(I18N.en.bossClearedState)));
  assert.ok(h.includes(esc(I18N.en.bossPass)));
  assert.ok(!h.includes(esc(I18N.en.bossStart)));
  assert.match(h, /class="boss cleared"/);
});

test('progress map: one node per step plus the boss, note follows progress', () => {
  const fillVals = STEPS.map(() => 0);
  const cases = [
    [{ lit: 0 }, I18N.en.mapStart],
    [{ lit: 1 }, I18N.en.mapMid(1)],
    [{ lit: N - 1 }, I18N.en.mapMid(N - 1)],
    [{ lit: N }, I18N.en.mapReady],
    [{ lit: N, boss: true }, I18N.en.mapDone],
  ];
  for (const [state, note] of cases) {
    setProgress(state);
    const h = html(ProgressMap, { fillVals });
    assert.equal(count(h, /class="node\b/g), N + 1, 'one node per step + boss');
    assert.equal(count(h, /class="node done/g), state.lit, 'lit nodes = lit steps');
    assert.ok(h.includes(`<p class="mapnote">${esc(note)}</p>`), `${JSON.stringify(state)}: note should be "${note}"`);
    assert.equal(/class="node boss[^"]*\blocked\b/.test(h), state.lit < N && !state.boss, 'boss node locked iff not all lit');
  }
});

test('step card: unlit step asks for a move with every option enabled', () => {
  setProgress({ lit: 0 });
  STEPS.forEach((step, idx) => {
    const h = html(StepCard, { step, idx });
    assert.ok(h.includes(esc(step.q.en)), `step ${idx + 1}: question missing`);
    assert.equal(count(h, /<button[^>]*class="(?:[^"]*\s)?opt[\s"]/g), step.opts.length, `step ${idx + 1}: one button per option`);
    assert.equal(count(h, /<button[^>]*\bdisabled\b/g), 0, `step ${idx + 1}: no option disabled before a move`);
    assert.ok(h.includes(esc(I18N.en.notYet)));
    assert.match(h, /class="needs "/, 'needs-your-answer marker visible');
    for (const o of step.opts) assert.ok(h.includes(esc(o.en)), `step ${idx + 1}: option "${o.en}" missing`);
  });
});

test('step card: a lit step shows done and locks its options', () => {
  setProgress({ lit: N });
  const h = html(StepCard, { step: STEPS[0], idx: 0 });
  assert.match(h, /class="step done/);
  assert.ok(h.includes(esc(I18N.en.doneBadge)));
  assert.equal(count(h, /<button[^>]*\bdisabled\b/g), STEPS[0].opts.length);
  assert.match(h, /class="needs cleared"/);
});

test('zh: components render the zh copy, not the en copy', () => {
  setProgress({ lit: 0, lang: 'zh' });
  const card = html(StepCard, { step: STEPS[0], idx: 0 });
  assert.ok(card.includes(esc(STEPS[0].q.zh)));
  assert.ok(!card.includes(esc(STEPS[0].q.en)));
  assert.ok(card.includes('第 1 步'));
  assert.ok(html(BossGate).includes(esc(I18N.zh.bossLocked)));
  assert.ok(html(ProgressMap, { fillVals: STEPS.map(() => 0) }).includes(esc(I18N.zh.mapStart)));
});

test('App renders one step card per step in data.js and the boss gate', () => {
  setProgress({ lit: 0 });
  const h = html(App);
  assert.equal(count(h, /<article class="step\b/g), N);
  assert.match(h, /class="boss\b/);
  assert.ok(h.includes(esc(I18N.en.reset)), 'reset control present');
});

// Latent bug, not fixed here (test files only): StepCard's en kicker hard-codes the total.
// Add a 7th step to data.js and every card reads "Step n of 6" (the 7th: "Step 7 of 6").
// App and ProgressMap already derive the count from STEPS (see progress.test.mjs).
test('StepCard en kicker derives the step total from STEPS, never a literal 6', {
  todo: 'BUG: src/lib/StepCard.svelte kicker is `Step ${idx + 1} of 6` — should use STEPS.length',
}, () => {
  const src = readFileSync(new URL('../src/lib/StepCard.svelte', import.meta.url), 'utf8');
  assert.ok(!/of 6\b/.test(src), 'StepCard.svelte still contains the literal "of 6"');
});
