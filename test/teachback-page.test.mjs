// Coverage burn 2026-12-28: the teach-back SECTION (TeachBack.svelte). teachback.test.mjs pins the
// reader, the saved data and one card; nothing ran the code that joins them: opening the path,
// following a #path=…&lesson=… link, retry after an error, saving words and claims, reset.
//
// Same approach as interaction.test.mjs: the component is compiled for the server and a module hook
// exposes its handlers on globalThis.__tb. onMount never runs on the server, so the hook hands its
// callback to the test, which runs it against a small fake window. Not covered: markup event wiring.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { PATHS, KEY, hashFor } from '../src/lib/teachback.js';

const PROBE = `;globalThis.__tb = { load, follow, retry, toggle, change, dropClaims,
  set section(v) { section = v; }, get view() { return view; }, get openId() { return openId; },
  get missing() { return missing; }, get entries() { return entries; }, get keeps() { return keeps; } };`;
const IMPORT = "import { onMount, tick } from 'svelte';";
const hooks = `
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { compile, compileModule } from ${JSON.stringify(import.meta.resolve('svelte/compiler'))};
const PKG = ${JSON.stringify(new URL('../package.json', import.meta.url).href)};
const IMPORT = ${JSON.stringify(IMPORT)};
const mod = (source) => ({ format: 'module', shortCircuit: true, source });
export async function resolve(spec, ctx, next) {
  if (spec === '@dawn-studio/astryx-svelte') return { url: 'astryx-stub:index', shortCircuit: true };
  if (spec === 'astryx-stub:any') return { url: spec, shortCircuit: true };
  if (ctx.parentURL?.startsWith('astryx-stub:')) return next(spec, { ...ctx, parentURL: PKG });
  return next(spec, ctx);
}
export async function load(url, ctx, next) {
  if (url === 'astryx-stub:index') return mod('export { default as Button } from "astryx-stub:any";');
  if (url === 'astryx-stub:any') return mod(compile('<script>let { children } = $props();</script>{@render children?.()}', { generate: 'server', filename: 'Stub.svelte' }).js.code);
  if (url.startsWith('file:') && url.endsWith('.svelte')) {
    const file = fileURLToPath(url);
    let src = readFileSync(file, 'utf8');
    if (file.endsWith('/TeachBack.svelte')) {
      if (!src.includes(IMPORT)) throw new Error('TeachBack.svelte svelte import changed: update this hook');
      src = src.replace(IMPORT, "import { tick } from 'svelte'; const onMount = (f) => { globalThis.__tbMount = f; };")
        .replace('</script>', () => ${JSON.stringify(PROBE)} + '</script>');
    }
    return mod(compile(src, { generate: 'server', filename: file }).js.code);
  }
  if (url.startsWith('file:') && url.endsWith('.svelte.js'))
    return mod(compileModule(readFileSync(fileURLToPath(url), 'utf8'), { generate: 'server', filename: fileURLToPath(url) }).js.code);
  return next(url, ctx);
}`;
register(`data:text/javascript,${encodeURIComponent(hooks)}`);

const P = PATHS.opendefi;
const lesson = (id) => ({
  id, url: `${P.home}#${id}`, title: { en: id, zh: id }, label: 'primary', checked: '2026-01-02',
  sources: [{ url: 'https://example.org/a', title: 'Source' }],
});
const FILE = { format: P.format, lessons: [lesson('alpha'), lesson('beta')] };

let mem, listeners, scrolled, focused, fetches, reply;
const storage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)) };
globalThis.localStorage = storage; // state.svelte.js reads it on import
mem = new Map();
const { render } = await import('svelte/server');
const { default: TeachBack } = await import('../src/lib/TeachBack.svelte');

beforeEach(() => {
  mem = new Map(); listeners = new Map(); scrolled = []; focused = []; fetches = [];
  reply = () => Response.json(FILE);
  globalThis.location = { hash: '' };
  globalThis.history = { replaceState: (_s, _t, url) => { location.hash = url; } };
  globalThis.window = {
    localStorage: storage,
    addEventListener: (n, f) => listeners.set(n, f),
    removeEventListener: (n, f) => { if (listeners.get(n) === f) listeners.delete(n); },
  };
  globalThis.document = { getElementById: (id) => ({
    scrollIntoView: () => scrolled.push(id),
    querySelector: (q) => ({ focus: () => focused.push(`${id} ${q}`) }),
  }) };
  globalThis.fetch = async (url) => { fetches.push(url); return reply(); };
  console.warn = () => {}; // a refused file is logged; the tests assert the state instead
});

const settle = () => new Promise((r) => setTimeout(r, 5));
async function mount(hash = '') {
  location.hash = hash;
  void render(TeachBack, { props: { id: 'opendefi' } }).body;
  const tb = globalThis.__tb;
  tb.section = { scrollIntoView: () => scrolled.push('section') };
  tb.unmount = globalThis.__tbMount();
  await settle();
  return tb;
}
const saved = () => JSON.parse(mem.get(KEY)).paths.opendefi;

test('a plain visit fetches nothing until the learner opens the path', async () => {
  const tb = await mount('#top');
  assert.equal(tb.view.status, 'closed');
  assert.deepEqual(fetches, []);
  const loading = tb.load();
  assert.equal(tb.view.status, 'loading');
  await loading;
  assert.equal(tb.view.status, 'ready');
  assert.deepEqual(fetches, [P.url]);
  assert.deepEqual(tb.view.lessons.map((l) => l.id), ['alpha', 'beta']);
  assert.equal(tb.openId, null);
});

test('a lesson link opens the path at that lesson, scrolled to and focused', async () => {
  const tb = await mount(hashFor('opendefi', 'beta'));
  assert.equal(tb.view.status, 'ready');
  assert.equal(tb.openId, 'beta');
  assert.equal(tb.missing, null);
  assert.equal(scrolled.at(-1), 'tb-beta');
  assert.deepEqual(focused, ['tb-beta .tb-row']);
});

test('a link to a lesson that is not published says so and opens nothing', async () => {
  const tb = await mount(hashFor('opendefi', 'gone'));
  assert.equal(tb.missing, 'gone');
  assert.equal(tb.openId, null);
  assert.equal(scrolled.at(-1), 'section');
  tb.toggle('alpha');
  assert.equal(tb.missing, null, 'opening a real lesson clears the notice');
});

test('a hash change on an open path moves to the lesson without a second fetch; unmount stops listening', async () => {
  const tb = await mount(hashFor('opendefi', 'alpha'));
  location.hash = hashFor('opendefi', 'beta');
  await listeners.get('hashchange')();
  assert.equal(tb.openId, 'beta');
  location.hash = '#top';
  await listeners.get('hashchange')();
  assert.equal(tb.openId, 'beta', 'a hash that is not ours changes nothing');
  assert.equal(fetches.length, 1);
  tb.unmount();
  assert.equal(listeners.size, 0);
});

test('a link followed while a lesson link is still loading: the latest address wins', async () => {
  let release;
  reply = () => new Promise((r) => { release = () => r(Response.json(FILE)); });
  const tb = await mount(hashFor('opendefi', 'alpha'));
  assert.equal(tb.view.status, 'loading');
  location.hash = hashFor('opendefi', 'beta');
  await listeners.get('hashchange')();
  release();
  await settle();
  assert.equal(tb.openId, 'beta');
  assert.equal(fetches.length, 1);
});

test('a failed load shows which failure it was, and retry still lands on the linked lesson', async () => {
  reply = () => { throw new TypeError('offline'); };
  const tb = await mount(hashFor('opendefi', 'beta'));
  assert.deepEqual([tb.view.status, tb.view.error], ['error', 'unreachable']);
  assert.equal(tb.openId, null);
  reply = () => Response.json({ ...FILE, format: 'opendefi.lessons/v2' });
  await tb.retry();
  assert.deepEqual([tb.view.status, tb.view.error], ['error', 'format']);
  reply = () => Response.json(FILE);
  await tb.retry();
  assert.equal(tb.view.status, 'ready');
  assert.equal(tb.openId, 'beta');
});

test('tapping a lesson opens it and puts its link in the address bar; tapping again closes it', async () => {
  const tb = await mount();
  await tb.load();
  tb.toggle('alpha');
  assert.equal(tb.openId, 'alpha');
  assert.equal(location.hash, hashFor('opendefi', 'alpha'));
  tb.toggle('beta');
  assert.equal(tb.openId, 'beta', 'one lesson open at a time');
  tb.toggle('beta');
  assert.equal(tb.openId, null);
  assert.equal(location.hash, hashFor('opendefi'));
});

test('words and claims are saved per lesson and come back on the next visit', async () => {
  let tb = await mount();
  await tb.load();
  tb.change('alpha', { words: 'my words' });
  tb.change('alpha', { claimed: true });
  assert.deepEqual({ ...tb.entries.alpha }, { claimed: true, words: 'my words' });
  assert.equal(tb.keeps, true);
  assert.deepEqual(saved(), { alpha: { words: 'my words', claimed: true } });
  tb = await mount();
  await tb.load();
  assert.deepEqual({ ...tb.entries.alpha }, { claimed: true, words: 'my words' });
  assert.deepEqual({ ...tb.entries.beta }, { claimed: false, words: '' });
});

test('reset drops claims on screen and in storage and keeps the words, path open or not', async () => {
  let tb = await mount();
  await tb.load();
  tb.change('alpha', { claimed: true, words: 'mine' });
  tb.dropClaims();
  assert.deepEqual({ ...tb.entries.alpha }, { claimed: false, words: 'mine' });
  assert.deepEqual(saved().alpha, { claimed: false, words: 'mine' });
  tb.change('alpha', { claimed: true });
  tb = await mount(); // never opened this time
  tb.dropClaims();
  assert.deepEqual(saved().alpha, { claimed: false, words: 'mine' });
});

test('blocked storage: the path still works and says it is not keeping progress', async () => {
  Object.defineProperty(window, 'localStorage', { get() { throw new Error('SecurityError'); } });
  const tb = await mount(hashFor('opendefi', 'alpha'));
  assert.equal(tb.keeps, false);
  tb.change('alpha', { claimed: true });
  assert.equal(tb.entries.alpha.claimed, true);
  assert.equal(tb.keeps, false);
  tb.dropClaims();
  assert.equal(tb.entries.alpha.claimed, false);
});

// Latent bugs, not fixed here (test files only).
test('a lesson link followed while the "Open the path" button is loading is not lost', {
  todo: 'BUG: src/lib/TeachBack.svelte follow() returns while status is loading, and load() started by the button never re-reads the address',
}, async () => {
  let release;
  reply = () => new Promise((r) => { release = () => r(Response.json(FILE)); });
  const tb = await mount();
  const loading = tb.load();
  location.hash = hashFor('opendefi', 'beta');
  await listeners.get('hashchange')();
  release();
  await loading;
  await settle();
  assert.equal(tb.openId, 'beta');
});

test('two tabs: saving in one does not erase what the other saved', {
  todo: 'BUG: src/lib/teachback.js openProgress() keeps one snapshot from page load and writes it back whole, so the last tab to save erases the other tab\'s words',
}, async () => {
  const a = await mount();
  await a.load();
  const b = await mount();
  await b.load();
  a.change('alpha', { words: 'written in tab A' });
  b.change('beta', { words: 'written in tab B' });
  assert.deepEqual(saved(), { alpha: { words: 'written in tab A' }, beta: { words: 'written in tab B' } });
});
