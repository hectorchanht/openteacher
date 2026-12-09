// Coverage burn 2026-12-09: the Canon Explorer's pure layer (src/canon/query.js,
// src/canon/md.js) beyond the one smoke test in canon.test.mjs — queryDocs (no
// test before), facet edge values, every sort, URL-hash parsing, and the
// Markdown renderer's block forms + escaping (it renders canon bodies as HTML).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { FACETS, cardFacet, query, queryDocs, facetCounts, graph, toHash, fromHash, norm } from '../src/canon/query.js';
import { render, inline } from '../src/canon/md.js';

const manifest = JSON.parse(fs.readFileSync(new URL('../canon/manifest.json', import.meta.url), 'utf8'));
const DB = JSON.parse(fs.readFileSync(new URL(`../${manifest.db}`, import.meta.url), 'utf8'));

// A tiny hand-built DB so expectations do not drift with the canon.
const card = (o) => ({ title: '', body: '', labels: [], label_terms: [], label_status: 'ok', jurisdiction: [], source_types: [],
  tags: [], urls: [], section_urls: [], origin: 'test', created: '2026-11-21', degree: 0, ...o });
const MINI = {
  tables: {
    documents: [
      { id: 'a/one', hall: 'a', kind: 'content-pack', title: 'One', body: 'alpha deposit', created: '2026-11-20' },
      { id: 'b/two', hall: 'b', kind: 'index', title: 'Two', body: 'beta', created: '2026-11-22' },
    ],
    cards: [
      card({ id: 'a/one#2', doc: 'a/one', hall: 'a', no: 2, title: 'Zeta', body: 'Deposit rules', jurisdiction: ['香港'], degree: 3, urls: ['u'], created: '2026-11-21' }),
      card({ id: 'a/one#10', doc: 'a/one', hall: 'a', no: 10, title: 'Alpha', created: '2026-11-21', degree: 1 }),
      card({ id: 'b/two#1', doc: 'b/two', hall: 'b', no: 1, title: 'Mid', labels: ['已核實'], label_terms: ['verified'], created: '2026-11-19', degree: 2, urls: ['u', 'v'], section_urls: ['w'] }),
      card({ id: 'x/ghost#1', doc: 'x/ghost', hall: 'x', no: 1, title: 'Ghost' }),
    ],
    links: [
      { from: 'a/one#2', to: 'b/two#1', kind: 'ref', resolved: true },
      { from: 'a/one#2', to: 'a/one#99', kind: 'ref', resolved: false },
      { from: 'b/two#1', to: 'hall:a', kind: 'hall', resolved: true },
    ],
  },
};
const ids = (rows) => rows.map((r) => r.id);

test('cardFacet: empty jurisdiction / source types get a visible bucket; unknown doc falls back to content-pack', () => {
  const docs = new Map(MINI.tables.documents.map((d) => [d.id, d]));
  const [, alpha, mid, ghost] = MINI.tables.cards;
  assert.deepEqual(cardFacet(alpha, 'jurisdiction', docs), ['—']);
  assert.deepEqual(cardFacet(alpha, 'stype', docs), ['none']);
  assert.deepEqual(cardFacet(mid, 'label', docs), ['【已核實】', 'verified', 'status:ok']);
  assert.deepEqual(cardFacet(mid, 'kind', docs), ['index']);
  assert.deepEqual(cardFacet(ghost, 'kind', docs), ['content-pack']);
  assert.deepEqual(cardFacet(ghost, 'nope', docs), []);
});

test('query: every facet in FACETS filters without throwing on the real DB', () => {
  const counts = facetCounts(DB, DB.tables.cards);
  for (const f of FACETS) {
    assert.ok(counts[f].length > 0, `facet ${f} has values`);
    const [v, n] = counts[f][0];
    assert.equal(query(DB, { [f]: [v] }).length, n, `facet ${f}=${v}: count panel and filter agree`);
  }
});

test('query: free text is AND across terms, case- and width-insensitive, and matches the card id', () => {
  assert.deepEqual(ids(query(MINI, { q: 'DEPOSIT rules' })), ['a/one#2']);
  assert.deepEqual(ids(query(MINI, { q: 'ＤＥＰＯＳＩＴ' })), ['a/one#2'], 'full-width folds via NFKC');
  assert.deepEqual(ids(query(MINI, { q: 'deposit zzz' })), []);
  assert.deepEqual(ids(query(MINI, { q: 'b/two#1' })), ['b/two#1']);
  assert.equal(norm(null), '');
});

test('query: date range and minDegree bound the rows inclusively', () => {
  assert.deepEqual(ids(query(MINI, { from: '2026-11-21', to: '2026-11-21', sort: 'title' })), ['a/one#10', 'x/ghost#1', 'a/one#2']);
  assert.deepEqual(ids(query(MINI, { minDegree: 2, sort: 'degree' })), ['a/one#2', 'b/two#1']);
});

test('query: each sort key orders as named; unknown sort falls back to hall, ids numeric', () => {
  assert.deepEqual(ids(query(MINI, { sort: 'degree' })), ['a/one#2', 'b/two#1', 'a/one#10', 'x/ghost#1']);
  assert.deepEqual(ids(query(MINI, { sort: 'created' })), ['b/two#1', 'a/one#2', 'a/one#10', 'x/ghost#1']);
  assert.deepEqual(ids(query(MINI, { sort: 'title' })), ['a/one#10', 'x/ghost#1', 'b/two#1', 'a/one#2']);
  assert.deepEqual(ids(query(MINI, { sort: 'sources' })).slice(0, 2), ['b/two#1', 'a/one#2']);
  const byHall = ['a/one#2', 'a/one#10', 'b/two#1', 'x/ghost#1'];
  assert.deepEqual(ids(query(MINI, {})), byHall);
  assert.deepEqual(ids(query(MINI, { sort: 'bogus' })), byHall);
});

test('query never mutates the DB card order', () => {
  const before = ids(MINI.tables.cards);
  query(MINI, { sort: 'degree' });
  assert.deepEqual(ids(MINI.tables.cards), before);
});

test('queryDocs: text, hall, kind and date filters (docs without cards stay searchable)', () => {
  assert.deepEqual(ids(queryDocs(MINI, {})), ['a/one', 'b/two']);
  assert.deepEqual(ids(queryDocs(MINI, { q: 'Deposit' })), ['a/one']);
  assert.deepEqual(ids(queryDocs(MINI, { hall: ['b'] })), ['b/two']);
  assert.deepEqual(ids(queryDocs(MINI, { kind: ['index'] })), ['b/two']);
  assert.deepEqual(ids(queryDocs(MINI, { from: '2026-11-21' })), ['b/two']);
  assert.deepEqual(ids(queryDocs(MINI, { to: '2026-11-21' })), ['a/one']);
  assert.equal(queryDocs(DB, {}).length, DB.tables.documents.length);
});

test('graph: dangling links become their own node type; links from outside the set are skipped', () => {
  const g = graph(MINI, MINI.tables.cards.filter((c) => c.hall === 'a'));
  const node = (id) => g.nodes.find((n) => n.id === id);
  assert.equal(node('a/one#99').type, 'dangling');
  assert.equal(node('b/two#1').type, 'ref');
  assert.ok(g.edges.some((e) => e.to === 'a/one#99' && e.kind === 'dangling'));
  assert.ok(!g.edges.some((e) => e.from === 'b/two#1'), 'b is filtered out, its links are not drawn');
  assert.equal(new Set(g.nodes.map((n) => n.id)).size, g.nodes.length, 'no duplicate nodes');
});

test('URL hash: empty values are dropped, defaults apply, every facet round-trips', () => {
  assert.deepEqual(fromHash(''), { view: 'shelf', filter: {} });
  assert.deepEqual(fromHash(undefined), { view: 'shelf', filter: {} });
  assert.equal(toHash('shelf', { q: '', hall: [], minDegree: 0 }), '#v=shelf');
  const f = Object.fromEntries(FACETS.map((k) => [k, [`${k}1`, `${k} 2`]]));
  Object.assign(f, { q: 'a&b=c #d', from: '2026-11-01', to: '2026-11-30', sort: 'degree', doc: 'a/one', card: 'a/one#2' });
  assert.deepEqual(fromHash(toHash('graph', f)), { view: 'graph', filter: f });
});

test('md: block forms render — headings shift one level, lists, tables, quotes, code', () => {
  assert.equal(render('# A'), '<h2>A</h2>');
  assert.equal(render('###### F'), '<h6>F</h6>', 'h6 stays h6');
  assert.equal(render('- a\n- b'), '<ul><li>a</li><li>b</li></ul>');
  assert.equal(render('1. a\n2) b'), '<ol><li>a</li><li>b</li></ol>');
  assert.equal(render('> q\n> r'), '<blockquote><p>q r</p></blockquote>');
  assert.equal(render('line one\nline two\n\nnext'), '<p>line one line two</p>\n<p>next</p>');
  assert.match(render('| h1 | h2 |\n|---|---|\n| a | **b** |'), /<th>h1<\/th><th>h2<\/th>.*<td>a<\/td><td><strong>b<\/strong><\/td>/);
  assert.equal(render('```\n<b>x</b>\n**y**\n```'), '<pre><code>&lt;b&gt;x&lt;/b&gt;\n**y**</code></pre>');
});

test('md: no raw HTML or script URL survives, even through link syntax', () => {
  const evil = [
    '<img src=x onerror=alert(1)>',
    '[x](javascript:alert(1))',
    '[x](https://a.b/"onmouseover="alert(1))',
    'https://a.b/"><script>alert(1)</script>',
    '| <script> | b |\n|---|---|\n| c | d |',
  ];
  for (const s of evil) {
    const h = render(s);
    assert.ok(!/<script|<img|href="javascript:|"\s*onmouseover=/i.test(h), `escaped: ${s} → ${h}`);
  }
});

test('md inline: links, autolinks, emphasis, code and chips', () => {
  assert.equal(inline('[gov](https://www.gov.hk/a)'), '<a href="https://www.gov.hk/a" rel="noopener" target="_blank">gov</a>');
  assert.equal(inline('來源：https://x.hk/a，完'), '來源：<a href="https://x.hk/a" rel="noopener" target="_blank">https://x.hk/a</a>，完');
  assert.equal(inline('*em* and `code`'), '<em>em</em> and <code>code</code>');
  assert.equal(inline('**】**'), '<strong>】</strong>');
  assert.match(inline('** **'), /class="stripped"/);
  assert.equal(inline('【一二三四五六七八九十一二三四五六七】'), '【一二三四五六七八九十一二三四五六七】', 'over 16 chars is prose, not a chip');
});

// Latent bug, not fixed here (test files only): md.js's rule regex `[\s\1]*` cannot
// repeat the marker (a backreference inside a class is not a backreference), so a
// CommonMark rule of 4+ marks — `----`, `*****`, `_____` — renders as a paragraph of
// dashes. canon/sources/openlaw and openinsurance content packs contain such lines.
test('md: a rule of 4+ marks renders as <hr> (CommonMark: 3 or more)', {
  todo: 'BUG: src/canon/md.js hr regex only accepts exactly 3 marks (`---`, `- - -`); `----` becomes <p>----</p>',
}, () => {
  for (const s of ['----', '*****', '_____', '- - - -']) assert.equal(render(s), '<hr>', s);
});
