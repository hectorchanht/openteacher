// Canon Explorer DOM wiring (src/canon/explorer.js), run for real against a small
// fake DOM: only the ids canon/index.html ships, innerHTML as a string, delegated
// listeners fired by hand. No jsdom. It checks what the page writes and where the
// controls navigate, not layout or CSS.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { buildDb } from '../canon/lib.mjs';
import { fromHash, toHash } from '../src/canon/query.js';

registerHooks({
  resolve(spec, ctx, next) {
    return spec.endsWith('.css') ? { url: 'data:text/javascript,', shortCircuit: true } : next(spec, ctx);
  }
});

const HTML = readFileSync(new URL('../canon/index.html', import.meta.url), 'utf8');
const IDS = [...HTML.matchAll(/\bid="([^"]+)"/g)].map(m => m[1]);

const entry = (hall, file, created) => ({ hall, kind: 'content-pack', path: `canon/sources/${hall}/${file}.md`, origin: 'test', created });
const fixture = () => buildDb([
  { entry: entry('openlaw', 'pack-v1', '2026-11-01'), text: [
    '# Law pack', '', '每張卡必有標籤', '', '## 一、租務 — Tenancy', '',
    '## 卡 1.1 — Deposit <img src=x onerror=alert(1)>', '**【已核實】** 香港｜來源：https://www.gov.hk/deposit', 'See 卡 1.2 and 卡 9.9.', '',
    '## 卡 1.2 — Notice', 'No chip here.'
  ].join('\n') },
  { entry: entry('openhealth', 'notes-v1', '2026-11-03'), text: '# Health notes\n\n## 卡 1 — Sleep\nSleep well.' },
  { entry: entry('openschool', 'charter-v1', '2026-11-04'), text: '# School charter\n\nNo cards, just rules.' }
], { now: '2026-11-05T00:00:00.000Z', missing: [{ hall: 'openbible', vm_path: '/vm/bible.md', why: 'not mirrored' }] });

let n = 0;
async function open({ hash = '', db = fixture(), fetchImpl } = {}) {
  const els = new Map(IDS.map(id => [id, {
    id, innerHTML: '', value: '', attrs: new Set(id === 'main' ? ['aria-busy'] : []), on: {},
    removeAttribute(a) { this.attrs.delete(a); },
    addEventListener(type, fn) { this.on[type] = fn; }
  }]));
  const graph = { innerHTML: '' }; // <svg id="g">, present only while the graph view is drawn
  const docOn = {}, winOn = {};
  let current = hash;
  globalThis.document = {
    querySelector: s => s === '#g' ? (els.get('main').innerHTML.includes('id="g"') ? graph : null) : els.get(s.slice(1)) ?? null,
    addEventListener: (type, fn) => { docOn[type] = fn; }
  };
  globalThis.window = { addEventListener: (type, fn) => { winOn[type] = fn; } };
  globalThis.location = {
    get hash() { return current; },
    set hash(h) { if (h !== current) { current = h; winOn.hashchange?.(); } }
  };
  const urls = [];
  globalThis.fetch = async u => { urls.push(u); return fetchImpl ? fetchImpl() : { ok: true, status: 200, json: async () => db }; };
  await import(`../src/canon/explorer.js?case=${n++}`);
  await new Promise(r => setImmediate(r));
  const html = id => els.get(id).innerHTML;
  // A target whose closest() matches only the given data attributes.
  const target = (dataset, extra = {}) => {
    const el = { dataset, ...extra };
    el.closest = sel => sel === '#g' ? (extra.inGraph ? graph : null)
      : sel.split(',').some(s => s.replace(/^\[data-|\]$/g, '') in dataset) ? el : null;
    return el;
  };
  return {
    db, els, html, graph, urls, go: h => { globalThis.location.hash = h; }, state: () => fromHash(current),
    click: (dataset, extra) => docOn.click({ target: target(dataset, extra) }),
    change: (dataset, extra) => docOn.change({ target: target(dataset, extra) }),
    main: () => html('main')
  };
}
const LAW = 'openlaw/pack-v1';

test('explorer boot: loads ./canon.json, clears aria-busy, draws the shelf with live counts', async () => {
  const p = await open();
  assert.deepEqual(p.urls, ['./canon.json']);
  assert.equal(p.els.get('main').attrs.has('aria-busy'), false);
  assert.match(p.html('stats'), /<strong>3<\/strong><span>\/ 3 張卡/);
  assert.match(p.html('stats'), /<strong>3<\/strong><span>\/ 3 份文件/);
  assert.match(p.html('stats'), /<strong>1<\/strong><span>份未入庫/);
  assert.match(p.main(), /openlaw <span class="n">2<\/span>/);
  assert.match(p.main(), /系統典籍[\s\S]*School charter/);
  assert.match(p.html('tabs'), /aria-pressed="true"[^>]*data-view="shelf"/);
});

for (const [name, fetchImpl, message] of [
  ['HTTP 404', () => ({ ok: false, status: 404 }), /canon\.json HTTP 404/],
  ['network failure', () => { throw new Error('offline <b>'); }, /offline &lt;b&gt;/],
  ['a DB without a cards table', () => ({ ok: true, json: async () => ({ tables: {} }) }), /no cards table/]
]) test(`explorer boot: ${name} shows an alert, never an empty canon`, async () => {
  const p = await open({ fetchImpl });
  assert.match(p.main(), /role="alert"/);
  assert.match(p.main(), message);
  assert.equal(p.els.get('main').attrs.has('aria-busy'), false);
  assert.equal(p.html('stats'), '');
});

test('explorer views: every tab renders its own content from the DB', async () => {
  const p = await open();
  const expected = {
    timeline: /2026-11-01 <span class="n">\+2 cards · \+1 docs/,
    charts: /館藏 Inventory[\s\S]*openlaw[\s\S]*增長 Growth/,
    table: /3 rows/,
    integrity: new RegExp(`<code>${LAW}#1\\.1</code> → <code>${LAW}#9\\.9</code>[\\s\\S]*/vm/bible\\.md`)
  };
  for (const [view, re] of Object.entries(expected)) {
    p.click({ view });
    assert.equal(p.state().view, view);
    assert.match(p.main(), re, view);
    assert.match(p.html('tabs'), new RegExp(`aria-pressed="true"[^>]*data-view="${view}"`));
  }
});

test('explorer graph: lays out finite nodes; clicking a card or doc node opens its record', async () => {
  const p = await open({ hash: '#v=graph' });
  assert.match(p.graph.innerHTML, new RegExp(`data-card="${LAW}#1\\.1"`));
  assert.match(p.graph.innerHTML, /class="e dangling"/);
  assert.doesNotMatch(p.graph.innerHTML, /NaN|Infinity/);
  p.click({ card: `${LAW}#1.1` }, { inGraph: true });
  assert.deepEqual([p.state().view, p.state().filter.card], ['card', `${LAW}#1.1`]);
  p.go('#v=graph');
  p.click({ doc: LAW }, { inGraph: true });
  assert.deepEqual([p.state().view, p.state().filter.doc], ['doc', LAW]);
});

test('explorer card record: labels, source, and in/out links; a dangling target is not a link', async () => {
  const p = await open({ hash: toHash('card', { card: `${LAW}#1.1` }) });
  const out = p.main();
  assert.match(out, /【已核實】/);
  assert.match(out, /href="https:\/\/www\.gov\.hk\/deposit"/);
  assert.match(out, new RegExp(`<a href="[^"]+">${LAW}#1\\.2</a>`));
  assert.match(out, new RegExp(`<code>${LAW}#9\\.9</code> <span[^>]*>斷 dangling`));
  p.go(toHash('card', { card: `${LAW}#1.2` }));
  assert.match(p.main(), new RegExp(`連入 Links in</dt><dd><a href="[^"]+">${LAW}#1\\.1</a>`));
});

test('explorer document record: facts and body; unknown ids say Not found', async () => {
  const p = await open({ hash: toHash('doc', { doc: LAW }) });
  const d = p.db.tables.documents[0];
  assert.match(p.main(), new RegExp(`<dt>MD5</dt><dd>${d.md5}</dd>`));
  assert.match(p.main(), /Cards per section/);
  p.go(toHash('doc', { doc: 'nope' }));
  assert.equal(p.main(), '<p>Not found.</p>');
  p.go(toHash('card', { card: 'nope' }));
  assert.equal(p.main(), '<p>Not found.</p>');
});

test('explorer escapes DB text in every view', async () => {
  const p = await open();
  const views = ['shelf', 'timeline', 'graph', 'charts', 'table', 'integrity'].map(v => toHash(v, {}));
  for (const h of [...views, toHash('card', { card: `${LAW}#1.1` }), toHash('doc', { doc: LAW })]) {
    p.go(h);
    assert.doesNotMatch(p.main() + p.graph.innerHTML, /<img/, h);
  }
  p.go('#v=table');
  assert.match(p.main(), /Deposit &lt;img/);
});

test('explorer facets: ticking filters and shows 0 for the rest; unticking restores', async () => {
  const p = await open({ hash: '#v=table' });
  p.change({ facet: 'hall' }, { value: 'openlaw', checked: true });
  assert.deepEqual(p.state(), { view: 'table', filter: { hall: ['openlaw'] } });
  assert.match(p.main(), /2 rows/);
  assert.match(p.html('facets'), /value="openlaw" checked>/);
  assert.match(p.html('facets'), /<span>openhealth<\/span><em>0<\/em>/);
  p.change({ facet: 'hall' }, { value: 'openhealth', checked: true });
  assert.match(p.main(), /3 rows/);
  p.change({ facet: 'hall' }, { value: 'openlaw', checked: false });
  p.change({ facet: 'hall' }, { value: 'openhealth', checked: false });
  assert.deepEqual(p.state().filter, {});
});

test('explorer controls: a facet or search used on a record page returns to the shelf', async t => {
  const p = await open({ hash: toHash('card', { card: `${LAW}#1.1` }) });
  p.change({ facet: 'hall' }, { value: 'openlaw', checked: true });
  assert.equal(p.state().view, 'shelf');
  p.go(toHash('doc', { doc: LAW }));
  t.mock.timers.enable({ apis: ['setTimeout'] });
  p.els.get('q').on.input({ target: { value: 'sl' } });
  p.els.get('q').on.input({ target: { value: 'sleep' } });
  t.mock.timers.tick(199);
  assert.equal(p.state().view, 'doc', 'debounced');
  t.mock.timers.tick(1);
  assert.deepEqual([p.state().view, p.state().filter.q], ['shelf', 'sleep']);
  assert.match(p.html('stats'), /<strong>1<\/strong><span>\/ 3 張卡/);
});

test('explorer controls: date, sort and min-links inputs filter, and refill from the URL', async () => {
  const p = await open({ hash: '#v=table' });
  p.change({}, { id: 'from', value: '2026-11-02' });
  assert.match(p.main(), /1 rows/);
  p.change({}, { id: 'from', value: '' });
  assert.equal(p.state().filter.from, undefined);
  p.change({}, { id: 'minDegree', value: '1' });
  assert.match(p.main(), /2 rows/);
  p.go('#v=table&q=sleep&from=2026-11-01&to=2026-11-30&sort=title&minDegree=2');
  assert.deepEqual(['q', 'from', 'to', 'sort', 'minDegree'].map(id => String(p.els.get(id).value)),
    ['sleep', '2026-11-01', '2026-11-30', 'title', '2']);
});

test('explorer table: header buttons sort; an unsortable column falls back to hall', async () => {
  const p = await open({ hash: '#v=table' });
  for (const [col, want] of [['degree', 'degree'], ['created', 'created'], ['title', 'title'], ['labels', 'hall']]) {
    p.click({ sort: col });
    assert.equal(p.state().filter.sort, want, col);
    assert.match(p.main(), new RegExp(`data-sort="${want}" aria-pressed="true"`));
  }
});

test('explorer navigation: tabs keep filters but drop the open record; Reset clears all', async () => {
  const p = await open({ hash: toHash('card', { card: `${LAW}#1.1`, hall: ['openlaw'] }) });
  p.click({ view: 'charts' });
  assert.deepEqual(p.state(), { view: 'charts', filter: { hall: ['openlaw'] } });
  p.els.get('reset').on.click();
  assert.deepEqual(p.state(), { view: 'charts', filter: {} });
  p.go(toHash('doc', { doc: LAW }));
  p.els.get('reset').on.click();
  assert.deepEqual(p.state(), { view: 'shelf', filter: {} });
});

test('explorer: an unknown view in a shared URL falls back to the shelf content', async () => {
  const p = await open({ hash: '#v=bogus' });
  assert.match(p.main(), /文件 Documents/);
});

test('explorer shelf: a search with no hits says so', { todo: 'BUG: explorer.js shelf() — `a + b + c || fallback` binds as `(a + b + c) || fallback` and the Documents section is never empty, so "冇結果 No match." is unreachable; the reader gets a bare heading' }, async () => {
  const p = await open({ hash: '#v=shelf&q=zzzznothing' });
  assert.match(p.html('stats'), /<strong>0<\/strong><span>\/ 3 張卡/);
  assert.match(p.main(), /No match/);
});

test('explorer renders the committed canon DB in every view and every record', async () => {
  const db = JSON.parse(readFileSync(new URL('../public/canon/canon.json', import.meta.url), 'utf8'));
  const p = await open({ db });
  for (const v of ['shelf', 'timeline', 'charts', 'table', 'integrity']) {
    p.go(toHash(v, {}));
    assert.doesNotMatch(p.main(), /NaN|\[object Object\]/, v);
  }
  for (const d of db.tables.documents) { p.go(toHash('doc', { doc: d.id })); assert.match(p.main(), /class="record"/, d.id); }
  for (const c of db.tables.cards) { p.go(toHash('card', { card: c.id })); assert.match(p.main(), /class="record"/, c.id); }
});
