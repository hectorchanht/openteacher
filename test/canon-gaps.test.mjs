// Coverage burn 2026-12-14: canon seams the other suites never touched —
// source-type classification, the label-rule detector, derived jurisdiction,
// the Markdown renderer's structures and XSS edges, queryDocs, query sorts and
// hash round-trips. Tests marked `todo` pin a known bug (reported, not fixed):
// they run and show as failing todos without failing the suite.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sourceType, declaresLabels, cardFields, parseCards } from '../canon/lib.mjs';
import { query, queryDocs, cardFacet, fromHash, toHash, graph } from '../src/canon/query.js';
import { render, inline } from '../src/canon/md.js';

test('sourceType: official / academic / reference / media / other by host', () => {
  assert.equal(sourceType('https://www.info.gov.hk/x'), 'official');
  assert.equal(sourceType('https://www.cdc.gov/a'), 'official');
  assert.equal(sourceType('https://www.elegislation.gov.hk/cap57'), 'official');
  assert.equal(sourceType('https://doi.org/10.1/x'), 'academic');
  assert.equal(sourceType('https://www.cuhk.edu.hk/'), 'academic');
  assert.equal(sourceType('https://en.wikipedia.org/wiki/A'), 'reference');
  assert.equal(sourceType('https://www.scmp.com/news'), 'media');
  assert.equal(sourceType('https://www.imdb.com/title/x'), 'media');
  assert.equal(sourceType('https://example.com/'), 'other');
});

test('sourceType: a malformed URL is "other", never a throw', () => {
  assert.equal(sourceType('not a url'), 'other');
  assert.equal(sourceType(''), 'other');
});

test('sourceType: unrelated hosts that merely contain an academic token stay "other"', { todo: 'BUG: unanchored substrings — oup\\.com matches foodgroup.com, science\\.org matches datascience.org, cell\\.com matches excell.com' }, () => {
  assert.equal(sourceType('https://foodgroup.com/'), 'other');
  assert.equal(sourceType('https://datascience.org/'), 'other');
  assert.equal(sourceType('https://excell.com/'), 'other');
});

test('declaresLabels reads only the preamble before the first card', () => {
  assert.equal(declaresLabels('# t\n每張卡必有標籤\n## 卡 1 — a\n'), true);
  assert.equal(declaresLabels('# t\n## 卡 1 — a\n標籤 inside a card'), false);
  assert.equal(declaresLabels('# t\nplain preamble\n## 卡 1 — a\n'), false);
});

test('cardFields: with no declared jurisdiction it derives every place named, and keeps URLs trimmed', () => {
  const f = cardFields('文 Hong Kong 同 Canada https://x.gov.hk/a.');
  assert.deepEqual(f.jurisdiction, ['香港', '加拿大']);
  assert.equal(f.jurisdiction_from, 'derived');
  assert.deepEqual(f.urls, ['https://x.gov.hk/a']);
  assert.deepEqual(f.source_types, ['official']);
  assert.equal(f.label_status, 'none-marked');
});

test('parseCards: ### subsections stay inside a card; card headings inside a code fence are ignored', () => {
  const text = '# D\n## 卡 1 — a\nx\n### sub\ny\n```\n## 卡 9 — fake\n```\n## 卡 2 — b\nz\n';
  const cards = parseCards(text);
  assert.deepEqual(cards.map(c => c.no), ['1', '2']);
  assert.ok(cards[0].raw.includes('### sub'));
  assert.ok(cards[0].raw.includes('卡 9 — fake'));
});

test('render: code fences, lists, rules, quotes and tables', () => {
  const html = render('```\n<b>\n```\n- a\n- b\n\n1. x\n2. y\n\n---\n> q\n> **b**\n\n| a | b |\n|---|---|\n| 1 | 2 |');
  assert.match(html, /<pre><code>&lt;b&gt;<\/code><\/pre>/);
  assert.match(html, /<ul><li>a<\/li><li>b<\/li><\/ul>/);
  assert.match(html, /<ol><li>x<\/li><li>y<\/li><\/ol>/);
  assert.match(html, /<hr>/);
  assert.match(html, /<blockquote><p>q <strong>b<\/strong><\/p><\/blockquote>/);
  assert.match(html, /<thead><tr><th>a<\/th><th>b<\/th><\/tr><\/thead><tbody><tr><td>1<\/td><td>2<\/td><\/tr><\/tbody>/);
  assert.match(render('# T'), /^<h2>T<\/h2>$/);
});

test('render: an ordered list right after a bullet list is its own <ol>', { todo: 'BUG: md.js list loop accepts any list marker, so "- a\\n1. x" merges into one <ul>' }, () => {
  assert.match(render('- a\n1. x'), /<ul><li>a<\/li><\/ul>\s*<ol><li>x<\/li><\/ol>/);
});

test('inline: no script or javascript: link survives; quotes in URLs are escaped', () => {
  const html = inline('<img src=x onerror=alert(1)> [x](javascript:alert(1)) [y](https://a.com/"onmouseover=1)');
  assert.ok(!/<img/.test(html));
  assert.ok(!/href="javascript:/.test(html));
  assert.ok(!/href="[^"]*"onmouseover/.test(html));
  assert.match(inline('see https://a.com/x）tail'), /<a href="https:\/\/a\.com\/x" [^>]*>https:\/\/a\.com\/x<\/a>）tail/);
  assert.match(inline('[t](https://b.org/p)'), /<a href="https:\/\/b\.org\/p" rel="noopener" target="_blank">t<\/a>/);
});

test('inline: empty bold marks a stripped label', () => {
  assert.match(inline('**** 香港'), /class="stripped"/);
});

test('inline: Markdown inside a code span stays literal', { todo: 'BUG: md.js inline() runs bold/italic/link rules over <code> contents' }, () => {
  assert.equal(inline('`**x**`'), '<code>**x**</code>');
});

const DB = {
  tables: {
    documents: [
      { id: 'openfix/a', hall: 'openfix', kind: 'founding', created: '2026-11-01', title: 'Alpha doc', body: '按金 rules' },
      { id: 'openzz/b', hall: 'openzz', kind: 'content-pack', created: '2026-11-05', title: 'Beta', body: 'nothing' }
    ],
    cards: [
      { id: 'openfix/a#10', doc: 'openfix/a', hall: 'openfix', no: '10', title: 'b-title', body: '', created: '2026-11-02', origin: 't', degree: 1, labels: [], label_terms: [], label_status: 'none-marked', jurisdiction: [], source_types: [], tags: [], urls: ['u1'], section_urls: [] },
      { id: 'openfix/a#2', doc: 'openfix/a', hall: 'openfix', no: '2', title: 'a-title', body: '', created: '2026-11-02', origin: 't', degree: 3, labels: ['已核實'], label_terms: [], label_status: 'present', jurisdiction: ['香港'], source_types: ['official'], tags: [], urls: [], section_urls: [] },
      { id: 'openzz/b#1', doc: 'openzz/b', hall: 'openzz', no: '1', title: 'c-title', body: '', created: '2026-11-01', origin: 't', degree: 0, labels: [], label_terms: [], label_status: 'none-marked', jurisdiction: [], source_types: [], tags: [], urls: ['u1', 'u2'], section_urls: ['u3'] }
    ],
    links: [{ from: 'openfix/a#2', to: 'openfix/a#99', kind: 'card-ref', resolved: false }]
  }
};
const ids = rows => rows.map(c => c.id);

test('query sorts: default hall+numeric id, degree, created, title, sources', () => {
  assert.deepEqual(ids(query(DB, {})), ['openfix/a#2', 'openfix/a#10', 'openzz/b#1']);
  assert.deepEqual(ids(query(DB, { sort: 'degree' })), ['openfix/a#2', 'openfix/a#10', 'openzz/b#1']);
  assert.deepEqual(ids(query(DB, { sort: 'created' })), ['openzz/b#1', 'openfix/a#2', 'openfix/a#10']);
  assert.deepEqual(ids(query(DB, { sort: 'title' })), ['openfix/a#2', 'openfix/a#10', 'openzz/b#1']);
  assert.deepEqual(ids(query(DB, { sort: 'sources' })), ['openzz/b#1', 'openfix/a#10', 'openfix/a#2']);
  assert.deepEqual(ids(query(DB, { sort: 'nonsense' })), ids(query(DB, {})), 'unknown sort falls back to hall');
});

test('query: minDegree, date range, kind facet and empty facets', () => {
  assert.deepEqual(ids(query(DB, { minDegree: 1 })), ['openfix/a#2', 'openfix/a#10']);
  assert.deepEqual(ids(query(DB, { from: '2026-11-02', to: '2026-11-02' })), ['openfix/a#2', 'openfix/a#10']);
  assert.deepEqual(ids(query(DB, { kind: ['founding'] })), ['openfix/a#2', 'openfix/a#10']);
  assert.equal(query(DB, { hall: [] }).length, 3, 'an empty facet list filters nothing');
  assert.deepEqual(ids(query(DB, { label: ['status:present'] })), ['openfix/a#2']);
  assert.deepEqual(ids(query(DB, { jurisdiction: ['—'] })), ['openfix/a#10', 'openzz/b#1']);
  assert.deepEqual(ids(query(DB, { stype: ['none'] })), ['openfix/a#10', 'openzz/b#1']);
});

test('cardFacet: unknown facet is empty; missing doc kind defaults to content-pack', () => {
  assert.deepEqual(cardFacet(DB.tables.cards[0], 'bogus'), []);
  assert.deepEqual(cardFacet(DB.tables.cards[0], 'kind', new Map()), ['content-pack']);
});

test('queryDocs: text (case-insensitive, all terms), hall, kind and date filters', () => {
  assert.deepEqual(queryDocs(DB, { q: 'ALPHA 按金' }).map(d => d.id), ['openfix/a']);
  assert.deepEqual(queryDocs(DB, { q: 'alpha missing' }), []);
  assert.deepEqual(queryDocs(DB, { hall: ['openzz'] }).map(d => d.id), ['openzz/b']);
  assert.deepEqual(queryDocs(DB, { kind: ['founding'] }).map(d => d.id), ['openfix/a']);
  assert.deepEqual(queryDocs(DB, { from: '2026-11-03' }).map(d => d.id), ['openzz/b']);
  assert.equal(queryDocs(DB).length, 2);
});

test('graph: a dangling link target becomes a dangling node and edge', () => {
  const g = graph(DB, query(DB, { hall: ['openfix'] }));
  assert.ok(g.nodes.some(n => n.id === 'openfix/a#99' && n.type === 'dangling'));
  assert.ok(g.edges.some(e => e.to === 'openfix/a#99' && e.kind === 'dangling'));
  assert.ok(!g.nodes.some(n => n.id === 'openzz/b#1'), 'cards outside the filter are not drawn');
});

test('hash: special characters round-trip; empty values are dropped; garbage is safe', () => {
  assert.deepEqual(fromHash(toHash('shelf', { q: 'a&b c#d', hall: [] })), { view: 'shelf', filter: { q: 'a&b c#d' } });
  assert.deepEqual(fromHash(''), { view: 'shelf', filter: {} });
  assert.deepEqual(fromHash(undefined), { view: 'shelf', filter: {} });
  const bad = fromHash('#v=table&minDegree=abc&bogus=1');
  assert.equal(bad.filter.bogus, undefined);
  assert.equal(query(DB, bad.filter).length, 3, 'a non-numeric minDegree filters nothing');
});
