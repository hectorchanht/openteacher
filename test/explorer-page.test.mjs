// Coverage burn 2026-12-21: the Canon Explorer PAGE (src/canon/explorer.js) — boot, every view,
// record pages, controls — had no test; only its pure helpers (query.js, md.js) did.
// The page writes innerHTML strings into a handful of ids, so a small fake document is enough.
// Its ids come from the real canon/index.html: rename one there and these fail.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { register } from 'node:module';
import { FACETS, query, fromHash, toHash } from '../src/canon/query.js';

register(`data:text/javascript,${encodeURIComponent(`
export async function resolve(spec, ctx, next) { return spec.endsWith('.css') ? { url: 'data:text/javascript,', shortCircuit: true } : next(spec, ctx); }`)}`);

const manifest = JSON.parse(fs.readFileSync(new URL('../canon/manifest.json', import.meta.url), 'utf8'));
const DB = JSON.parse(fs.readFileSync(new URL(`../${manifest.db}`, import.meta.url), 'utf8'));
const PAGE = fs.readFileSync(new URL('../canon/index.html', import.meta.url), 'utf8');
const IDS = [...PAGE.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]);
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const count = (s, re) => (s.match(re) || []).length;

let n = 0;
async function open(hash = '', { db = DB, fetch } = {}) {
  const listeners = {};
  const on = (type, fn) => (listeners[type] ||= []).push(fn);
  const el = (id) => ({ id, innerHTML: '', value: '', attrs: new Set(id === 'main' ? ['aria-busy'] : []), on: {},
    removeAttribute(a) { this.attrs.delete(a); }, addEventListener(t, fn) { this.on[t] = fn; } });
  const els = Object.fromEntries(IDS.map((id) => [id, el(id)]));
  const graphEl = el('g');
  let current = hash;
  globalThis.location = { get hash() { return current; },
    set hash(h) { if (h === current) return; current = h; for (const fn of listeners.hashchange || []) fn(); } };
  globalThis.window = { addEventListener: on };
  globalThis.document = { addEventListener: on,
    querySelector: (s) => els[s.slice(1)] || (s === '#g' && els.main.innerHTML.includes('id="g"') ? graphEl : null) };
  globalThis.fetch = fetch || (async () => ({ ok: true, json: async () => db }));
  await import(`../src/canon/explorer.js?page=${n++}`);
  await new Promise((r) => setImmediate(r));
  // A target matching exactly one selector; `inside` lists ancestors it also has.
  const target = (sel, props = {}, inside = []) => {
    const t = { ...props, closest: (s) => (s.split(',').includes(sel) || inside.includes(s) ? t : null) };
    return t;
  };
  return { els, graphEl, target, go: (h) => { globalThis.location.hash = h; }, state: () => fromHash(current),
    fire: (type, t) => { for (const fn of listeners[type] || []) fn({ target: t }); } };
}

test('boot: default is the shelf with every card, live stats, and no busy flag', async () => {
  const p = await open();
  const t = DB.tables;
  assert.ok(!p.els.main.attrs.has('aria-busy'));
  assert.match(p.els.main.innerHTML, /書架 Shelf/);
  assert.equal(count(p.els.main.innerHTML, /<a class="card" /g), t.cards.length);
  assert.deepEqual([...p.els.stats.innerHTML.matchAll(/<strong>(\d+)<\/strong>/g)].map((m) => +m[1]),
    [t.cards.length, t.documents.length, t.links.length, t.dangling.length, t.missing.length]);
  assert.equal(count(p.els.facets.innerHTML, /<details class="facet"/g), FACETS.length);
});

test('boot: a DB that does not load shows an alert, never an empty canon', async () => {
  for (const [why, fetch] of [
    ['HTTP 404', async () => ({ ok: false, status: 404 })],
    ['offline &lt;x&gt;', async () => { throw new Error('offline <x>'); }],
    ['no cards table', async () => ({ ok: true, json: async () => ({ tables: {} }) })],
  ]) {
    const p = await open('', { fetch });
    assert.match(p.els.main.innerHTML, /role="alert"/, why);
    assert.ok(p.els.main.innerHTML.includes(why), `${why}: reason shown, escaped`);
    assert.ok(!p.els.main.attrs.has('aria-busy'), why);
  }
});

test('every view renders from the real DB without undefined / NaN in its numbers', async () => {
  const p = await open();
  for (const v of ['shelf', 'timeline', 'graph', 'charts', 'table', 'integrity']) {
    p.go(toHash(v, { hall: ['openlaw'] }));
    const h = p.els.main.innerHTML;
    assert.match(h, /<h2 class="viewtitle">[^<]+<\/h2>./, v);
    assert.doesNotMatch(h, /="[^"]*(NaN|undefined)[^"]*"|>(NaN|undefined)</, v);
    assert.match(p.els.tabs.innerHTML, new RegExp(`aria-pressed="true"[^>]*data-view="${v}"`), v);
  }
});

test('table and integrity rows equal the DB rows', async () => {
  const p = await open(toHash('table', { hall: ['openlaw'] }));
  assert.equal(count(p.els.main.innerHTML, /<tr>/g) - 1, query(DB, { hall: ['openlaw'] }).length);
  p.go('#v=integrity');
  const t = DB.tables;
  const damaged = t.documents.filter((d) => d.label_status !== 'present' && d.label_rule).length;
  assert.equal(count(p.els.main.innerHTML, /<li>/g), t.dangling.length + t.missing.length + damaged + t.runs.length);
});

test('graph: nodes are placed inside the canvas; clicking one opens its record', async () => {
  const p = await open(toHash('graph', { hall: ['openlaw'] }));
  const pts = [...p.graphEl.innerHTML.matchAll(/<circle cx="([^"]+)" cy="([^"]+)"/g)].map((m) => [+m[1], +m[2]]);
  assert.ok(pts.length > query(DB, { hall: ['openlaw'] }).length);
  for (const [x, y] of pts) assert.ok(x >= 12 && x <= 888 && y >= 12 && y <= 628, `${x},${y}`);
  const id = DB.tables.cards.find((c) => c.hall === 'openlaw').id;
  p.fire('click', p.target('[data-card]', { dataset: { card: id } }, ['#g']));
  assert.equal(p.state().view, 'card');
  assert.equal(p.state().filter.card, id);
});

test('every document and card record opens and shows its own title', async () => {
  const p = await open();
  for (const [view, rows] of [['doc', DB.tables.documents], ['card', DB.tables.cards]])
    for (const r of rows) {
      p.go(toHash(view, { [view]: r.id }));
      assert.ok(p.els.main.innerHTML.includes(`<h1>${esc(r.title)}</h1>`), r.id);
    }
  p.go('#v=card&card=nope');
  assert.match(p.els.main.innerHTML, /Not found/);
  p.go('#v=doc&doc=nope');
  assert.match(p.els.main.innerHTML, /Not found/);
});

test('card record: dangling links are flagged and not clickable; resolved card links are', async () => {
  // The committed canon has no dangling card-ref today, so break one link in a copy.
  const db = structuredClone(DB);
  const [good, bad] = db.tables.links.filter((l) => l.kind === 'card-ref' && l.resolved);
  bad.to = `${bad.to.split('#')[0]}#999`;
  bad.resolved = false;
  const p = await open(toHash('card', { card: bad.from }), { db });
  assert.ok(p.els.main.innerHTML.includes(`<code>${esc(bad.to)}</code> <span class="chip st-missing-in-copy">`));
  p.go(toHash('card', { card: good.from }));
  assert.ok(p.els.main.innerHTML.includes(`>${esc(good.to)}</a>`));
});

test('canon text is escaped in every view (a title with markup never becomes markup)', async () => {
  const db = structuredClone(DB);
  const X = '<img src=x onerror=alert(1)>"';
  const c = db.tables.cards[0], d = db.tables.documents[0];
  for (const r of [c, d]) { r.title = X; r.hall = X; r.origin = X; r.body = X; r.labels = [X]; }
  db.tables.dangling[0].to = X; db.tables.missing[0].why = X;
  const p = await open('', { db });
  const hashes = ['shelf', 'timeline', 'graph', 'charts', 'table', 'integrity'].map((v) => `#v=${v}`);
  for (const h of [...hashes, toHash('card', { card: c.id }), toHash('doc', { doc: d.id })]) {
    p.go(h);
    for (const e of [...Object.values(p.els), p.graphEl]) assert.ok(!e.innerHTML.includes('<img'), `${h} #${e.id}`);
  }
});

test('facet checkbox adds and removes a value, keeps the other filters, and leaves a record page for the shelf', async () => {
  const id = DB.tables.cards[0].id;
  const p = await open(toHash('card', { card: id, hall: ['openlaw'] }));
  const box = (value, checked) => p.fire('change', p.target('[data-facet]', { dataset: { facet: 'hall' }, value, checked }));
  box('openbible', true);
  assert.equal(p.state().view, 'shelf');
  assert.deepEqual(p.state().filter.hall, ['openlaw', 'openbible']);
  assert.match(p.els.facets.innerHTML, /value="openbible" checked/);
  box('openlaw', false);
  assert.deepEqual(p.state().filter.hall, ['openbible']);
});

test('controls: tab, date/degree inputs, sort header and reset drive the URL', async () => {
  const p = await open(toHash('shelf', { q: '香港' }));
  assert.equal(p.els.q.value, '香港');
  p.fire('click', p.target('[data-view]', { dataset: { view: 'table' } }));
  assert.deepEqual(p.state(), { view: 'table', filter: { q: '香港' } });
  p.fire('change', p.target('', { id: 'minDegree', value: '2' }));
  p.fire('change', p.target('', { id: 'from', value: '2026-11-21' }));
  assert.deepEqual(p.state().filter, { q: '香港', from: '2026-11-21', minDegree: 2 });
  p.fire('change', p.target('', { id: 'from', value: '' }));
  assert.equal(p.state().filter.from, undefined, 'an emptied date is dropped');
  p.fire('click', p.target('[data-sort]', { dataset: { sort: 'degree' } }));
  assert.equal(p.state().filter.sort, 'degree');
  p.els.reset.on.click();
  assert.deepEqual(p.state(), { view: 'table', filter: {} });
  assert.equal(p.els.q.value, '');
});

test('search box: debounced, only the last keystroke lands, and it leaves a record page', async (t) => {
  const p = await open(toHash('card', { card: DB.tables.cards[0].id }));
  t.mock.timers.enable({ apis: ['setTimeout'] });
  p.els.q.on.input({ target: { value: 'dep' } });
  t.mock.timers.tick(199);
  p.els.q.on.input({ target: { value: 'deposit' } });
  t.mock.timers.tick(199);
  assert.equal(p.state().view, 'card');
  t.mock.timers.tick(1);
  assert.equal(p.state().view, 'shelf');
  assert.equal(p.state().filter.q, 'deposit');
});

test('shelf says "No match" when a search finds nothing', {
  todo: 'BUG: src/canon/explorer.js shelf() — the Documents section string is always truthy, so `|| 冇結果 No match.` never shows',
}, async () => {
  const p = await open(toHash('shelf', { q: 'zzz-no-such-text-zzz' }));
  assert.match(p.els.stats.innerHTML, /<strong>0<\/strong>/, 'the search really is empty');
  assert.match(p.els.main.innerHTML, /No match/);
});
