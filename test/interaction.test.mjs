// Coverage burn 2026-12-21: what happens when the learner TAPS. render.test.mjs pins what each
// state looks like, but no test ran the handlers that change state: StepCard.pick (lights a step),
// BossGate.startBoss/answer/finish (the only way to clear the boss), App.setLang/reset.
//
// The Svelte compiler already in devDependencies compiles each component for the server (no DOM
// needed). A module hook appends one line to the component's <script> that exposes its handlers and
// local state on globalThis.__probe, so the real product code runs, unmodified.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { STEPS, BOSS } from '../src/lib/data.js';
import { PATHS } from '../src/lib/teachback.js';

const PROBES = {
  'StepCard.svelte': 'pick, pickedClass, get wrong() { return wrong; }, get tapped() { return tapped; }, get feedback() { return feedback; }',
  'BossGate.svelte': 'startBoss, answer, get run() { return run; }, get order() { return order; }, get picked() { return picked; }, get failScore() { return failScore; }',
  // bind:this does not run on the server, so the test hands App its TeachBacks.
  'App.svelte': 'setLang, reset, get teachBacks() { return teachBacks; }',
};
const hooks = `
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { compile, compileModule } from ${JSON.stringify(import.meta.resolve('svelte/compiler'))};
const PROBES = ${JSON.stringify(PROBES)};
const PKG = ${JSON.stringify(new URL('../package.json', import.meta.url).href)};
const STUB = '<script>let { children } = $props();</script>{@render children?.()}';
const mod = (source) => ({ format: 'module', shortCircuit: true, source });
export async function resolve(spec, ctx, next) {
  if (spec === '@dawn-studio/astryx-svelte') return { url: 'astryx-stub:index', shortCircuit: true };
  if (spec === 'astryx-stub:any') return { url: spec, shortCircuit: true };
  if (ctx.parentURL?.startsWith('astryx-stub:')) return next(spec, { ...ctx, parentURL: PKG });
  return next(spec, ctx);
}
export async function load(url, ctx, next) {
  if (url === 'astryx-stub:index') return mod('export { default as Button, default as Card, default as Theme } from "astryx-stub:any";');
  if (url === 'astryx-stub:any') return mod(compile(STUB, { generate: 'server', filename: 'Stub.svelte' }).js.code);
  if (url.startsWith('file:') && url.endsWith('.svelte')) {
    const file = fileURLToPath(url), name = file.split('/').pop();
    let src = readFileSync(file, 'utf8');
    if (PROBES[name]) src = src.replace('</script>', () => ';globalThis.__probe[' + JSON.stringify(name) + '] = { ' + PROBES[name] + ' };</script>');
    return mod(compile(src, { generate: 'server', filename: file }).js.code);
  }
  if (url.startsWith('file:') && url.endsWith('.svelte.js'))
    return mod(compileModule(readFileSync(fileURLToPath(url), 'utf8'), { generate: 'server', filename: fileURLToPath(url) }).js.code);
  return next(url, ctx);
}`;
register(`data:text/javascript,${encodeURIComponent(hooks)}`);

const mem = new Map();
globalThis.localStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
globalThis.__probe = {};

const { render } = await import('svelte/server');
const { store, KEY } = await import('../src/lib/state.svelte.js');
const C = {};
for (const n of ['StepCard', 'BossGate', 'App']) C[n] = (await import(n === 'App' ? '../src/App.svelte' : `../src/lib/${n}.svelte`)).default;

const N = STEPS.length;
const mount = (name, props = {}) => { void render(C[name], { props }).body; return globalThis.__probe[`${name}.svelte`]; };
const saved = () => (mem.has(KEY) ? JSON.parse(mem.get(KEY)) : null);
function setProgress({ lit = 0, boss = false, lang = 'en' } = {}) {
  store.steps = STEPS.map((_, i) => i < lit);
  store.boss = boss;
  store.lang = lang;
}
beforeEach(() => { mem.clear(); setProgress(); });

test('every step: the right answer lights that step only, and it is saved', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  STEPS.forEach((step, idx) => {
    setProgress();
    mount('StepCard', { step, idx }).pick(step.ans);
    const want = STEPS.map((_, i) => i === idx);
    assert.deepEqual([...store.steps], want, `step ${idx + 1}`);
    assert.deepEqual(saved().steps, want, `step ${idx + 1} persisted`);
  });
});

test('a wrong answer gives a hint and a retry: nothing lit, nothing saved, then the right one works', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const step = STEPS[0];
  const bad = step.opts.findIndex((_, i) => i !== step.ans);
  const c = mount('StepCard', { step, idx: 0 });
  c.pick(bad);
  assert.equal(store.steps[0], false);
  assert.equal(saved(), null);
  assert.equal(c.feedback.kind, 'bad');
  assert.equal(c.pickedClass(bad), 'sel picked-bad');
  assert.ok(!c.wrong.has(step.ans), 'the right option stays available');
  c.pick(step.ans);
  assert.equal(store.steps[0], true);
  assert.equal(c.feedback.kind, 'good');
  assert.equal(c.pickedClass(step.ans), 'sel picked-good');
});

test('a step already done ignores further taps', () => {
  setProgress({ lit: 1 });
  const c = mount('StepCard', { step: STEPS[0], idx: 0 });
  c.pick(STEPS[0].ans === 0 ? 1 : 0);
  assert.equal(c.feedback, null);
  assert.equal(c.tapped.size, 0);
  assert.equal(store.steps[0], true);
});

// Plays one boss run; `right(pos)` decides each answer.
function playRun(b, t, right) {
  b.startBoss();
  const { qs } = b.run;
  assert.equal(new Set(qs).size, 3, 'three distinct questions');
  qs.forEach((qi, pos) => {
    assert.equal(b.run.pos, pos);
    assert.deepEqual([...b.order].sort(), BOSS[qi].opts.map((_, i) => i), 'every option is dealt');
    b.answer(right(pos) ? BOSS[qi].ans : (BOSS[qi].ans + 1) % BOSS[qi].opts.length);
    t.mock.timers.tick(650);
  });
  assert.equal(b.run, null, 'run ends after three answers');
}

test('boss: 3/3 clears the gate and saves it', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  setProgress({ lit: N });
  const b = mount('BossGate');
  playRun(b, t, () => true);
  assert.equal(store.boss, true);
  assert.equal(saved().boss, true);
  assert.equal(b.failScore, null);
});

test('boss: anything under 3/3 fails with its score, saves nothing, and a retry can still clear it', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  setProgress({ lit: N });
  const b = mount('BossGate');
  for (const score of [0, 1, 2]) {
    playRun(b, t, (pos) => pos < score);
    assert.equal(b.failScore, score);
    assert.equal(store.boss, false, `${score}/3 must not clear`);
    assert.equal(saved(), null);
  }
  playRun(b, t, () => true);
  assert.equal(b.failScore, null, 'retry clears the fail state');
  assert.equal(store.boss, true);
});

test('boss: one shot per question — a second tap cannot change or double the score', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  setProgress({ lit: N });
  const b = mount('BossGate');
  b.startBoss();
  const q = BOSS[b.run.qs[0]];
  const wrong = (q.ans + 1) % q.opts.length;
  b.answer(wrong);
  b.answer(q.ans);
  assert.equal(b.picked, wrong);
  assert.equal(b.run.score, 0);
  t.mock.timers.tick(650);
  assert.equal(b.run.pos, 1, 'advances once');
  b.answer(BOSS[b.run.qs[1]].ans);
  b.answer(BOSS[b.run.qs[1]].ans);
  assert.equal(b.run.score, 1);
});

test('App: language switch saves the choice and keeps progress; same language writes nothing', () => {
  setProgress({ lit: 2 });
  const app = mount('App');
  app.setLang('en');
  assert.equal(saved(), null);
  app.setLang('zh');
  assert.deepEqual(saved(), { steps: STEPS.map((_, i) => i < 2), boss: false, lang: 'zh' });
});

test('App: reset clears steps and boss, in the store and in storage, but keeps the language', () => {
  setProgress({ lit: N, boss: true, lang: 'zh' });
  const app = mount('App');
  const dropped = [];
  for (const id of Object.keys(PATHS)) app.teachBacks[id] = { dropClaims: () => dropped.push(id) };
  app.reset();
  assert.deepEqual(dropped, Object.keys(PATHS), 'the claims of every teach-back path are reset too');
  const fresh = { steps: STEPS.map(() => false), boss: false, lang: 'zh' };
  assert.deepEqual({ steps: [...store.steps], boss: store.boss, lang: store.lang }, fresh);
  assert.deepEqual(saved(), fresh);
});
