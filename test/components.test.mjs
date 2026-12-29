// Runtime behaviour of the learner page, with no browser and no extra deps:
//  1. The real <script> of StepCard / BossGate is compiled as a runes module and its
//     handlers are called directly (tap an option → store + localStorage).
//  2. App.svelte is rendered to HTML through Vite SSR, once per saved progress.
// Not covered: client-side DOM updates, transitions and springs.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { compileModule } from 'svelte/compiler';
import { createServer } from 'vite';
import { STEPS, BOSS, I18N, SUBJECTS } from '../src/lib/data.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const LIB = new URL('../src/lib/', import.meta.url);
const KEY = 'openteacher-v1-progress';
const ALL = STEPS.map(() => true), NONE = STEPS.map(() => false);

function useStorage(saved) {
  const m = new Map(saved ? [[KEY, JSON.stringify(saved)]] : []);
  globalThis.localStorage = { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) };
  return () => JSON.parse(m.get(KEY) ?? 'null');
}

const url = code => `data:text/javascript;charset=utf-8,${encodeURIComponent(code).replace(/'/g, '%27')}`;
let n = 0;
function compile(source, filename, swap = {}) {
  const { js } = compileModule(source, { generate: 'server', filename });
  return url(js.code.replace(/((?:from|import)\s+)(['"])([^'"]+)\2/g, (m, kw, q, spec) =>
    `${kw}${q}${swap[spec] ?? (spec.startsWith('.') ? new URL(spec, LIB).href : import.meta.resolve(spec))}${q}`) + `\n// ${n++}`);
}

// Runs a component's own <script> with a fresh store and exposes the named locals.
async function component(file, saved, locals, props = {}) {
  const read = useStorage(saved);
  const stateUrl = compile(readFileSync(new URL('state.svelte.js', LIB), 'utf8'), 'state.svelte.js');
  let script = /<script>([\s\S]*?)<\/script>/.exec(readFileSync(new URL(file, LIB), 'utf8'))[1]
    .replace(/^\s*import (?:OptionButton|\{ Button \}) from .*$/gm, '')
    .replace('$props()', 'globalThis.__props');
  script += `\nexport const probe = { ${locals.map(l => `get ${l}() { return ${l}; }`).join(', ')} };`;
  globalThis.__props = props;
  const { probe } = await import(compile(script, file.replace('.svelte', '.svelte.js'), { './state.svelte.js': stateUrl }));
  const { store } = await import(stateUrl);
  return { probe, store, read };
}

const stepCard = (idx, saved) => component('StepCard.svelte', saved, ['pick', 'pickedClass', 'order', 'feedback', 'wrong'], { step: STEPS[idx], idx });
const bossGate = saved => component('BossGate.svelte', saved, ['startBoss', 'answer', 'run', 'order', 'picked', 'failScore']);
const cleared = { steps: ALL, boss: false, lang: 'en' };

test('StepCard: a wrong option gives feedback, stays marked, and lights nothing', async () => {
  const { probe, store, read } = await stepCard(0);
  const wrong = STEPS[0].opts.findIndex((_, i) => i !== STEPS[0].ans);
  probe.pick(wrong);
  assert.equal(probe.feedback.kind, 'bad');
  assert.equal(probe.wrong.has(wrong), true);
  assert.equal(probe.pickedClass(wrong), 'sel picked-bad');
  assert.deepEqual([...store.steps], NONE);
  assert.equal(read(), null, 'nothing saved');
});

test('StepCard: the right option (also after a wrong one) lights only its own step and saves it', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  for (const idx of STEPS.keys()) {
    const { probe, read } = await stepCard(idx);
    const { ans, opts } = STEPS[idx];
    probe.pick(opts.findIndex((_, i) => i !== ans));
    probe.pick(ans);
    assert.equal(probe.feedback.kind, 'good');
    assert.equal(probe.pickedClass(ans), 'sel picked-good');
    assert.deepEqual(read().steps, NONE.map((_, i) => i === idx), `step ${idx + 1}`);
    assert.equal(read().boss, false);
  }
});

test('StepCard: a finished step ignores taps; every option is dealt exactly once', async () => {
  const { probe, read } = await stepCard(0, cleared);
  probe.pick(STEPS[0].opts.findIndex((_, i) => i !== STEPS[0].ans));
  assert.equal(probe.feedback, null);
  assert.deepEqual(read(), cleared);
  assert.deepEqual([...probe.order].sort(), STEPS[0].opts.map((_, i) => i));
});

const play = (t, probe, rights) => {
  for (const right of rights) {
    const q = BOSS[probe.run.qs[probe.run.pos]];
    probe.answer(right ? q.ans : q.opts.findIndex((_, i) => i !== q.ans));
    t.mock.timers.tick(650);
  }
};

test('BossGate: a run is 3 different questions; 3 of 3 opens the gate and saves it', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { probe, store, read } = await bossGate(cleared);
  probe.startBoss();
  assert.equal(new Set(probe.run.qs).size, 3);
  play(t, probe, [true, true]);
  assert.equal(store.boss, false, 'not open before the third answer');
  play(t, probe, [true]);
  assert.equal(store.boss, true);
  assert.deepEqual(read(), { ...cleared, boss: true });
});

test('BossGate: fewer than 3 right keeps the gate shut and shows the score; a retry starts clean', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { probe, store, read } = await bossGate(cleared);
  for (const [rights, score] of [[[true, false, true], 2], [[false, false, false], 0]]) {
    probe.startBoss();
    assert.deepEqual([probe.failScore, probe.run.score, probe.run.pos], [null, 0, 0]);
    play(t, probe, rights);
    assert.equal(probe.failScore, score);
    assert.equal(probe.run, null);
    assert.equal(store.boss, false);
  }
  assert.equal(read().boss, false);
  probe.startBoss();
  play(t, probe, [true, true, true]);
  assert.equal(store.boss, true);
});

test('BossGate: only the first tap on a question counts', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { probe } = await bossGate(cleared);
  probe.answer(0); // no run yet: ignored
  assert.equal(probe.picked, -1);
  probe.startBoss();
  const { ans, opts } = BOSS[probe.run.qs[0]];
  probe.answer(opts.findIndex((_, i) => i !== ans));
  probe.answer(ans);
  probe.answer(ans);
  t.mock.timers.tick(650);
  assert.deepEqual([probe.run.score, probe.run.pos, probe.picked], [0, 1, -1]);
});

test('BossGate: resetting progress right after the last answer does not open the gate', { todo: 'BUG: BossGate.answer() finishes 650ms later without re-checking allSteps(); "Reset my progress" inside that window ends with 0 steps lit and boss saved as cleared' }, async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { probe, store } = await bossGate(cleared);
  probe.startBoss();
  play(t, probe, [true, true]);
  probe.answer(BOSS[probe.run.qs[2]].ans);
  store.steps = [...NONE]; store.boss = false; // what App.reset() does
  t.mock.timers.tick(650);
  assert.equal(store.boss, false);
});

// ---- page rendering ----
let vite;
after(() => vite?.close());
async function page(saved) {
  useStorage(saved);
  vite ??= await createServer({ root: ROOT, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null }, optimizeDeps: { noDiscovery: true, include: [] } });
  vite.moduleGraph.invalidateAll(); // state.svelte.js reads localStorage at import
  const { default: App } = await vite.ssrLoadModule('/src/App.svelte');
  const { render } = await vite.ssrLoadModule('svelte/server');
  return render(App).body.replace(/<!--[\s\S]*?-->/g, '');
}
const count = (s, re) => (s.match(re) || []).length;

test('page, new student: every step open to answer, boss locked with no start button', async () => {
  const html = await page();
  assert.equal(count(html, /<article class="step/g), STEPS.length);
  assert.equal(count(html, /class="opt[ "]/g), STEPS.reduce((s, x) => s + x.opts.length, 0));
  assert.equal(count(html, /<button[^>]*class="opt[^>]*disabled/g), 0);
  assert.ok(html.includes(I18N.en.mapStart));
  assert.ok(html.includes(I18N.en.bossLocked));
  assert.ok(!html.includes(I18N.en.bossStart));
  assert.equal(count(html, new RegExp(I18N.en.coming, 'g')) >= SUBJECTS.length, true);
});

test('page, part way: only finished steps are locked, the map counts them, boss stays locked', async () => {
  const html = await page({ steps: NONE.map((_, i) => i < 2), boss: false, lang: 'en' });
  assert.equal(count(html, /<article class="step done/g), 2);
  assert.equal(count(html, /<button[^>]*class="opt[^>]*disabled/g), STEPS[0].opts.length + STEPS[1].opts.length);
  assert.ok(html.includes(I18N.en.mapMid(2)));
  assert.ok(html.includes(I18N.en.bossLocked));
});

test('page, all steps done: the boss can be started; boss cleared: it cannot', async () => {
  const ready = await page(cleared);
  assert.ok(ready.includes(I18N.en.bossStart));
  assert.ok(!ready.includes(I18N.en.bossLocked));
  const done = await page({ ...cleared, boss: true });
  assert.ok(done.includes(I18N.en.bossClearedState));
  assert.ok(!done.includes(I18N.en.bossStart));
});

test('page in Chinese: steps, boss and the pressed language button follow the saved language', async () => {
  const html = await page({ steps: NONE, boss: false, lang: 'zh' });
  for (const s of STEPS) assert.ok(html.includes(s.t.zh), s.t.zh);
  assert.ok(html.includes(I18N.zh.bossLocked));
  assert.ok(!html.includes(I18N.en.bossLocked));
  assert.match(html, /aria-pressed="true"[^>]*>繁中/);
});

test('page: an unknown saved language falls back instead of crashing', { todo: 'BUG: state.svelte.js load() accepts any truthy lang, so T() is undefined and App throws (blank page until storage is cleared)' }, async () => {
  const html = await page({ steps: NONE, boss: false, lang: 'fr' });
  assert.ok(html.includes(I18N.en.bossLocked));
});
