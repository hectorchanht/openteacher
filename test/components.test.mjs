// Runtime behaviour of the learner page, with no browser and no extra deps:
//  1. The real <script> of StepCard / BossGate / TeachBack / App is compiled as a runes module and its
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
import { PATHS, KEY as TB_KEY, UI, openProgress } from '../src/lib/teachback.js';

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
// `inject` names the locals a template would fill through bind:this; `swap` replaces imports.
async function component(file, saved, locals, props = {}, { inject = [], swap = {} } = {}) {
  const read = useStorage(saved);
  const stateUrl = compile(readFileSync(new URL('state.svelte.js', LIB), 'utf8'), 'state.svelte.js');
  let script = /<script>([\s\S]*?)<\/script>/.exec(readFileSync(new URL(file, LIB), 'utf8'))[1]
    .replace(/^\s*import (?:\w+ from '.*\.svelte'|\{ (?:Button|Theme) \} from .*);$/gm, '')
    .replaceAll("'./lib/", "'./")
    .replace('$props()', 'globalThis.__props');
  script += `\nexport const probe = { ${locals.map(l => `get ${l}() { return ${l}; }`).concat(inject.map(l => `set ${l}(v) { ${l} = v; }`)).join(', ')} };`;
  globalThis.__props = props;
  const { probe } = await import(compile(script, file.replace('.svelte', '.svelte.js'), { './state.svelte.js': stateUrl, ...swap }));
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

// ---- teach-back path: TeachBack.svelte's own handlers, with a fake address bar and fetch ----
const TB = PATHS.opendefi;
const lessonFile = (...ids) => ({ format: TB.format, lessons: ids.map(id => ({
  id, url: `${TB.home}#${id}`, title: { en: id, zh: id }, label: 'primary', checked: '2026-01-02', sources: [{ url: 'https://example.org/', title: 'S' }]
})) });
const LIFECYCLE = url("export const onMount = f => { globalThis.__mount = f; }; export const tick = async () => {};");
const settle = () => new Promise(r => setImmediate(r));

// Mounts the path at an address. `reply` answers each fetch; `tb` is the saved teach-back progress.
// Read once: a test that mounts twice would otherwise "restore" the first mount's fakes and leak them.
const NATIVE = ['window', 'location', 'history', 'document', 'fetch'].map(k => [k, Object.getOwnPropertyDescriptor(globalThis, k)]);
async function teachBack(t, { hash = '', reply = () => Response.json(lessonFile('alpha', 'beta')), tb } = {}) {
  const { probe, store } = await component('TeachBack.svelte', undefined,
    ['view', 'openId', 'missing', 'entries', 'keeps', 'claimedCount', 'load', 'retry', 'toggle', 'change', 'dropClaims'],
    { id: 'opendefi' }, { inject: ['section'], swap: { svelte: LIFECYCLE } });
  if (tb) localStorage.setItem(TB_KEY, JSON.stringify({ v: 1, paths: { opendefi: tb } }));
  const on = {}, seen = { fetches: 0, scrolled: [], focused: [] };
  const element = name => ({
    scrollIntoView: () => seen.scrolled.push(name),
    querySelector: sel => ({ focus: () => seen.focused.push(`${name} ${sel}`) })
  });
  const globals = {
    window: { localStorage, addEventListener: (k, f) => { on[k] = f; }, removeEventListener: (k, f) => { if (on[k] === f) delete on[k]; } },
    location: { hash }, history: { replaceState: (_s, _t, h) => { location.hash = h; } },
    document: { getElementById: element, documentElement: { getAttribute: () => null } },
    fetch: async () => { seen.fetches++; return reply(seen.fetches); }
  };
  for (const [k, value] of Object.entries(globals)) Object.defineProperty(globalThis, k, { value, configurable: true, writable: true });
  t.after(() => { for (const [k, d] of NATIVE) { if (d) Object.defineProperty(globalThis, k, d); else delete globalThis[k]; } });
  t.mock.method(console, 'warn', () => {});
  probe.section = element('section');
  const unmount = globalThis.__mount();
  await settle();
  return {
    probe, store, seen, on, unmount,
    saved: id => openProgress(localStorage).entry('opendefi', id),
    go: async h => { location.hash = h; on.hashchange?.(); await settle(); }
  };
}

test('TeachBack: nothing is fetched until the learner opens the path or a link asks for it', async t => {
  for (const hash of ['', '#top']) {
    const p = await teachBack(t, { hash });
    assert.deepEqual([p.probe.view.status, p.seen.fetches], ['closed', 0], hash);
  }
  const p = await teachBack(t);
  await p.probe.load();
  assert.deepEqual([p.probe.view.status, p.seen.fetches, p.probe.view.lessons.length, p.probe.openId], ['ready', 1, 2, null]);
});

test('TeachBack: a lesson link loads the path, opens that lesson, scrolls to it and focuses its row', async t => {
  const p = await teachBack(t, { hash: '#path=opendefi&lesson=beta' });
  assert.deepEqual([p.probe.view.status, p.probe.openId, p.probe.missing], ['ready', 'beta', null]);
  assert.equal(p.seen.scrolled.at(-1), 'tb-beta');
  assert.deepEqual(p.seen.focused, ['tb-beta .tb-row']);
  await p.go('#path=opendefi&lesson=alpha');
  assert.deepEqual([p.probe.openId, p.seen.fetches], ['alpha', 1], 'a second link reuses the loaded lessons');
  await p.go('#top');
  assert.equal(p.probe.openId, 'alpha', 'another hash is not ours');
});

test('TeachBack: a link to an unpublished lesson still opens the path and names the missing lesson', async t => {
  const p = await teachBack(t, { hash: '#path=opendefi&lesson=gone' });
  assert.deepEqual([p.probe.view.status, p.probe.openId, p.probe.missing], ['ready', null, 'gone']);
  assert.equal(p.seen.scrolled.at(-1), 'section');
  assert.deepEqual(p.seen.focused, []);
  p.probe.toggle('alpha');
  assert.equal(p.probe.missing, null, 'the notice goes once a lesson is opened');
});

test('TeachBack: a link changed while the lessons load wins over the first one', async t => {
  let answer;
  const p = await teachBack(t, { hash: '#path=opendefi&lesson=alpha', reply: () => new Promise(r => { answer = r; }) });
  assert.equal(p.probe.view.status, 'loading');
  await p.go('#path=opendefi&lesson=beta');
  answer(Response.json(lessonFile('alpha', 'beta')));
  await settle();
  assert.deepEqual([p.probe.openId, p.seen.fetches], ['beta', 1]);
});

test('TeachBack: a lesson link followed while the Open button is still loading opens that lesson', { todo: 'BUG: TeachBack.svelte follow() returns while status is "loading", and load() started by the button never looks at the address afterwards, so the link is dropped' }, async t => {
  let answer;
  const p = await teachBack(t, { reply: () => new Promise(r => { answer = r; }) });
  const loading = p.probe.load();
  await p.go('#path=opendefi&lesson=beta');
  answer(Response.json(lessonFile('alpha', 'beta')));
  await loading; await settle();
  assert.equal(p.probe.openId, 'beta');
});

test('TeachBack: a failed load says which failure, and Try again recovers, back to the linked lesson', async t => {
  for (const [bad, error] of [[() => new Response('', { status: 503 }), 'unreachable'], [() => Response.json({ format: 'v2' }), 'format']]) {
    const reply = i => (i === 1 ? bad() : Response.json(lessonFile('alpha', 'beta')));
    const linked = await teachBack(t, { hash: '#path=opendefi&lesson=beta', reply });
    assert.deepEqual([linked.probe.view.status, linked.probe.view.error, linked.probe.openId], ['error', error, null]);
    for (const lang of ['en', 'zh']) assert.equal(typeof UI[lang][error], 'function', 'the page has words for it');
    await linked.probe.retry();
    assert.deepEqual([linked.probe.view.status, linked.probe.openId], ['ready', 'beta']);

    const plain = await teachBack(t, { reply });
    await plain.probe.load();
    assert.equal(plain.probe.view.status, 'error');
    await plain.probe.retry();
    assert.equal(plain.probe.view.status, 'ready');
  }
});

test('TeachBack: opening and closing a card keeps the address a link to it', async t => {
  const p = await teachBack(t);
  await p.probe.load();
  p.probe.toggle('alpha');
  assert.deepEqual([p.probe.openId, location.hash], ['alpha', '#path=opendefi&lesson=alpha']);
  p.probe.toggle('beta');
  assert.deepEqual([p.probe.openId, location.hash], ['beta', '#path=opendefi&lesson=beta'], 'one card open at a time');
  p.probe.toggle('beta');
  assert.deepEqual([p.probe.openId, location.hash], [null, '#path=opendefi']);
});

test('TeachBack: words and claims are saved per lesson, counted, and come back on the next visit', async t => {
  const p = await teachBack(t, { tb: { beta: { claimed: true, words: 'old' } } });
  await p.probe.load();
  assert.equal(p.probe.claimedCount, 1);
  p.probe.change('alpha', { words: 'mine' });
  p.probe.change('alpha', { claimed: true });
  assert.deepEqual({ ...p.probe.entries.alpha }, { claimed: true, words: 'mine' });
  assert.deepEqual([p.probe.claimedCount, p.probe.keeps], [2, true]);
  assert.deepEqual([p.saved('alpha'), p.saved('beta')], [{ claimed: true, words: 'mine' }, { claimed: true, words: 'old' }]);
  p.probe.change('beta', { claimed: false });
  assert.deepEqual([p.probe.claimedCount, p.saved('beta')], [1, { claimed: false, words: 'old' }]);
});

test('TeachBack: when storage fills up or is blocked the page knows it is not keeping progress', async t => {
  const full = await teachBack(t);
  await full.probe.load();
  assert.equal(full.probe.keeps, true);
  localStorage.setItem = () => { throw new Error('quota'); };
  full.probe.change('alpha', { words: 'x' });
  assert.deepEqual([full.probe.keeps, full.probe.entries.alpha.words], [false, 'x']);

  const blocked = await teachBack(t);
  Object.defineProperty(window, 'localStorage', { get() { throw new Error('SecurityError'); } });
  globalThis.__mount();
  assert.equal(blocked.probe.keeps, false);
  await blocked.probe.load();
  assert.equal(blocked.probe.view.status, 'ready', 'lessons still open');
});

test('TeachBack: leaving the page stops listening to the address', async t => {
  const p = await teachBack(t);
  p.unmount();
  assert.equal(p.on.hashchange, undefined);
});

test('App: "Reset my progress" clears steps, boss and claims, and keeps the language and the learner\'s words', async t => {
  const p = await teachBack(t, { tb: { alpha: { claimed: true, words: 'mine' }, retired: { claimed: true, words: 'also mine' } } });
  await p.probe.load();
  const { localStorage: teachBackStorage } = window; // component() below installs a new fake storage for App
  const { probe, store, read } = await component('../App.svelte', { ...cleared, boss: true, lang: 'zh' }, ['reset', 'teachBacks']);
  probe.teachBacks.opendefi = p.probe;
  probe.reset();
  assert.deepEqual(read(), { steps: NONE, boss: false, lang: 'zh' });
  assert.deepEqual([[...store.steps], store.boss], [NONE, false]);
  assert.equal(p.probe.claimedCount, 0);
  const saved = id => openProgress(teachBackStorage).entry('opendefi', id);
  assert.deepEqual([saved('alpha'), saved('retired')], [{ claimed: false, words: 'mine' }, { claimed: false, words: 'also mine' }]);
});

test('App: switching language saves it and leaves progress alone; the same language writes nothing', async () => {
  const { probe, store, read } = await component('../App.svelte', undefined, ['setLang']);
  probe.setLang('en');
  assert.equal(read(), null);
  store.steps[0] = true;
  probe.setLang('zh');
  assert.deepEqual(read(), { steps: NONE.map((_, i) => i === 0), boss: false, lang: 'zh' });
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
  assert.equal(count(html, /class="btn opt[ "]/g), STEPS.reduce((s, x) => s + x.opts.length, 0));
  assert.equal(count(html, /<button[^>]*class="btn opt[^>]*disabled/g), 0);
  assert.ok(html.includes(I18N.en.mapStart));
  assert.ok(html.includes(I18N.en.bossLocked));
  assert.ok(!html.includes(I18N.en.bossStart));
  assert.equal(count(html, new RegExp(I18N.en.coming, 'g')) >= SUBJECTS.length, true);
});

test('page, part way: only finished steps are locked, the map counts them, boss stays locked', async () => {
  const html = await page({ steps: NONE.map((_, i) => i < 2), boss: false, lang: 'en' });
  assert.equal(count(html, /<article class="step done/g), 2);
  assert.equal(count(html, /<button[^>]*class="btn opt[^>]*disabled/g), STEPS[0].opts.length + STEPS[1].opts.length);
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

test('page: the teach-back path is on the page, closed, in both languages', async () => {
  for (const lang of ['en', 'zh']) {
    const html = await page({ steps: NONE, boss: false, lang });
    assert.ok(html.includes(`id="teachback-opendefi"`));
    assert.ok(html.includes(UI[lang].title(TB.name)) && html.includes(UI[lang].open(TB.name)), lang);
    assert.ok(!html.includes('class="tb-list"') && !html.includes('role="alert"'), 'no lessons and no error before it is opened');
  }
});

test('page: an unknown saved language falls back instead of crashing', { todo: 'BUG: state.svelte.js load() accepts any truthy lang, so T() is undefined and App throws (blank page until storage is cleared)' }, async () => {
  const html = await page({ steps: NONE, boss: false, lang: 'fr' });
  assert.ok(html.includes(I18N.en.bossLocked));
});
