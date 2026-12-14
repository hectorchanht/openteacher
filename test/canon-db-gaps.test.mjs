// Coverage burn 2026-12-14 (fourth pass): buildDb's derived tables that the
// Explorer shows as numbers — link resolution, dedupe and degree, the sources
// table, tags, the `changed` flag — plus verify's remaining failure branches
// and the exact semantics of the chart/facet helpers (the other suites only
// smoke-test them on the committed DB). Tests marked `todo` pin a known bug
// (reported, not fixed): they run and show as failing todos without failing
// the suite.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildDb, verify } from '../canon/lib.mjs';
import { query, facetCounts, inventory, labelMix, growth, graph, norm } from '../src/canon/query.js';
import { SUBJECTS } from '../src/lib/data.js';

const A = `# Pack A
**真理標籤：** 每張卡必有標籤。 Mentions OpenLaw, OpenLaw again, OpenTriad (own hall), OpenBible.
See b-v1.md, zz-v1.md and a-v1.md (self).

## 一、基礎 — 入門
https://example.com/sec

## 卡 1 — One
參考卡 2，再講卡 2，自己卡 1，#卡3 唔係引用。
**【已核實】** 香港｜來源：https://www.gov.hk/x

## 卡 2 — Two
**【未能核實】** 通用｜來源：https://www.gov.hk/x 同 http://[bad
`;
const B = `# Pack B

## 卡 1 — Only
冇標籤。
`;
const eA = { path: 'fixture/a-v1.md', hall: 'opentriad', kind: 'content-pack', origin: 'test', created: '2026-11-20' };
const eB = { path: 'fixture/b-v1.md', hall: 'openlaw', kind: 'idea', origin: 'test', created: '2026-11-22' };
const ins = () => [{ entry: eA, text: A }, { entry: eB, text: B }];
const NOW = '2026-12-01T00:00:00Z';
const build = (o = {}) => buildDb(ins(), { now: NOW, ...o });
const link = (db, from, to) => db.tables.links.filter(l => l.from === from && l.to === to);

test('buildDb: the fixture is faithful (verify passes)', () => {
  assert.deepEqual(verify(build(), ins()), []);
});

test('buildDb links: hall refs skip own hall and resolve only to ingested halls; deduped', () => {
  const db = build();
  const a = 'opentriad/a-v1';
  assert.equal(link(db, a, 'hall:openlaw').length, 1, 'OpenLaw twice → one link');
  assert.equal(link(db, a, 'hall:openlaw')[0].resolved, true);
  assert.equal(link(db, a, 'hall:openbible')[0].resolved, false);
  assert.equal(link(db, a, 'hall:opentriad').length, 0, 'own hall is not a link');
  assert.ok(db.tables.dangling.some(l => l.to === 'hall:openbible'));
});

test('buildDb links: doc refs resolve by file name; a self reference is dropped', () => {
  const db = build();
  const a = 'opentriad/a-v1';
  assert.equal(link(db, a, 'doc:b-v1.md')[0].resolved, true);
  assert.equal(link(db, a, 'doc:zz-v1.md')[0].resolved, false);
  assert.equal(link(db, a, 'doc:a-v1.md').length, 0);
});

test('buildDb links: card refs skip the heading, self refs and "#卡N"; repeats collapse', () => {
  const db = build();
  const c1 = 'opentriad/a-v1#1';
  assert.equal(link(db, c1, 'opentriad/a-v1#2').length, 1);
  assert.equal(link(db, c1, 'opentriad/a-v1#1').length, 0);
  assert.equal(link(db, c1, 'opentriad/a-v1#3').length, 0, '#卡3 is not a reference');
  assert.equal(db.tables.links.filter(l => l.from.startsWith('openlaw/')).length, 0);
});

test('buildDb degree: a card counts in- and out-links; a doc adds its cards\' degree', () => {
  const db = build();
  const card = id => db.tables.cards.find(c => c.id === id);
  assert.equal(card('opentriad/a-v1#1').degree, 1);
  assert.equal(card('opentriad/a-v1#2').degree, 1, 'incoming card-ref counts');
  // 4 doc-level links (openlaw, openbible, b-v1.md, zz-v1.md) + cards 1 + 1.
  assert.equal(db.tables.documents.find(d => d.id === 'opentriad/a-v1').degree, 6);
});

test('buildDb degree: a document referenced by another document gains degree', { todo: 'BUG: doc-ref links point at `doc:<file>.md`, never the doc id, so incoming doc refs never count toward the target doc degree (Charts "top 10 by degree" and the doc panel under-count); the graph also draws the target as a separate ref node' }, () => {
  const db = build();
  assert.ok(db.tables.documents.find(d => d.id === 'openlaw/b-v1').degree > 0);
});

test('buildDb sources: one row per URL with every card citing it (section URLs too); bad URL has empty host', () => {
  const db = build();
  const row = u => db.tables.sources.find(s => s.url === u);
  assert.deepEqual(row('https://www.gov.hk/x'), { url: 'https://www.gov.hk/x', host: 'www.gov.hk', type: 'official', cards: ['opentriad/a-v1#1', 'opentriad/a-v1#2'] });
  assert.deepEqual(row('https://example.com/sec').cards, ['opentriad/a-v1#1', 'opentriad/a-v1#2']);
  assert.equal(row('http://[bad').host, '');
  assert.equal(row('http://[bad').type, 'other');
  const c1 = db.tables.cards.find(c => c.id === 'opentriad/a-v1#1');
  assert.deepEqual(c1.section_urls, ['https://example.com/sec']);
  assert.deepEqual(c1.source_types.sort(), ['official', 'other']);
});

test('buildDb tags: hall plus section stripped of its 一、 prefix and — subtitle', () => {
  const db = build();
  assert.deepEqual(db.tables.cards.find(c => c.id === 'opentriad/a-v1#1').tags, ['opentriad', '基礎']);
  assert.equal(db.tables.cards.find(c => c.id === 'opentriad/a-v1#1').section, '一、基礎 — 入門');
});

test('buildDb tags: a card right under the "# Title" line has no section topic', { todo: 'BUG: parseCards treats the level-1 document title as a section, so cards before any ## section get section = doc title and a Topic tag equal to it (committed DB: all 8 openinsurance/content-pack-v1 cards)' }, () => {
  const c = build().tables.cards.find(c => c.id === 'openlaw/b-v1#1');
  assert.equal(c.section, null);
  assert.deepEqual(c.tags, ['openlaw']);
});

test('buildDb document fields: entry.id overrides the derived id; label_status follows the rule', () => {
  const db = buildDb([{ entry: { ...eB, id: 'custom/id' }, text: B }, { entry: eA, text: A }], { now: NOW });
  assert.ok(db.tables.documents.some(d => d.id === 'custom/id'));
  assert.equal(db.tables.cards.find(c => c.doc === 'custom/id').id, 'custom/id#1');
  const a = db.tables.documents.find(d => d.id === 'opentriad/a-v1');
  assert.equal(a.label_status, 'present');
  assert.equal(db.tables.documents.find(d => d.id === 'custom/id').label_status, 'none-marked');
  assert.equal(a.lines, A.split('\n').length);
  assert.equal(a.bytes, Buffer.byteLength(A));
});

test('buildDb changed: true when new, false on identical re-ingest, true when the text moves', () => {
  const first = build();
  assert.ok(first.tables.documents.every(d => d.changed));
  const same = build({ prev: first, now: '2026-12-02T00:00:00Z' });
  assert.ok(same.tables.documents.every(d => !d.changed));
  assert.deepEqual(same.tables.runs.at(-1).changed, []);
  const moved = buildDb([{ entry: eA, text: A + '\n' }, { entry: eB, text: B }], { now: '2026-12-03T00:00:00Z', prev: same });
  assert.deepEqual(moved.tables.runs.at(-1).changed, ['opentriad/a-v1']);
  assert.equal(moved.tables.runs.length, 3);
  assert.equal(moved.tables.documents[0].first_ingested, NOW);
});

test('verify FAILS for a DB document with no source file, and for a wrong label-damage count', () => {
  const db = build();
  assert.ok(verify(db, [{ entry: eA, text: A }]).includes('openlaw/b-v1: in DB with no source file'));
  db.tables.cards[0].label_damage = 2;
  assert.ok(verify(db, ins()).some(p => p === 'opentriad/a-v1#1: label damage 2 in DB, 0 in source'));
});

test('verify FAILS for a document absent from the DB', () => {
  const db = buildDb([{ entry: eA, text: A }], { now: NOW });
  assert.ok(verify(db, ins()).includes('openlaw/b-v1: not in DB'));
});

test('facetCounts: each card counts once per value; ties sort by name', () => {
  const db = build();
  const fc = facetCounts(db, db.tables.cards);
  assert.deepEqual(fc.hall, [['opentriad', 2], ['openlaw', 1]]);
  assert.deepEqual(fc.kind, [['content-pack', 2], ['idea', 1]]);
  assert.deepEqual(fc.jurisdiction, [['—', 1], ['通用', 1], ['香港', 1]]);
  assert.deepEqual(fc.stype.find(([v]) => v === 'official'), ['official', 2]);
});

test('inventory and labelMix: counts by hall / label status, largest first', () => {
  const db = build();
  assert.deepEqual(inventory(db.tables.cards), [['opentriad', 2], ['openlaw', 1]]);
  assert.deepEqual(labelMix(db.tables.cards), [['present', 2], ['none-marked', 1]]);
  assert.deepEqual(inventory([]), []);
});

test('growth: per-day documents and cards with running totals, sorted by day', () => {
  const db = build();
  const g = growth(db, db.tables.cards.filter(c => c.hall === 'openlaw'));
  assert.deepEqual(g, [
    { day: '2026-11-20', documents: 1, cards: 0, totalDocuments: 1, totalCards: 0 },
    { day: '2026-11-22', documents: 1, cards: 1, totalDocuments: 2, totalCards: 1 }
  ]);
});

test('graph: links from cards outside the filtered set are left out', () => {
  const db = build();
  const g = graph(db, db.tables.cards.filter(c => c.hall === 'openlaw'));
  assert.ok(!g.edges.some(e => e.from.startsWith('opentriad/')));
  assert.deepEqual(g.nodes.map(n => n.type).sort(), ['card', 'doc', 'hall']);
});

test('query text: NFKC folds full-width and case; every term must match', () => {
  const db = build();
  assert.equal(norm('ＯＮＥ'), 'one');
  assert.equal(norm(null), '');
  assert.deepEqual(query(db, { q: 'ＯＮＥ' }).map(c => c.id), ['opentriad/a-v1#1']);
  assert.deepEqual(query(db, { q: 'one only' }), []);
  assert.deepEqual(query(db, { q: 'openlaw/b-v1#1' }).map(c => c.id), ['openlaw/b-v1#1'], 'card id is searchable');
});

test('SUBJECTS: every subject is bilingual with a bilingual note', () => {
  assert.ok(SUBJECTS.length > 0);
  for (const s of SUBJECTS) for (const v of [s.en, s.zh, s.note?.en, s.note?.zh]) assert.ok(typeof v === 'string' && v.trim(), JSON.stringify(s));
});
