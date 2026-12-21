// The canon DB seams: source MD → DB (counts, labels, sources, md5), DB → Explorer
// queries. Each check is proven to fail on a deliberately broken fixture.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { buildDb, verify, parseCards, cardFields, looseFiles } from '../canon/lib.mjs';
import { query, facetCounts, inventory, labelMix, growth, graph, toHash, fromHash } from '../src/canon/query.js';
import { render } from '../src/canon/md.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'canon/manifest.json'), 'utf8'));
const DB = JSON.parse(fs.readFileSync(path.join(ROOT, manifest.db), 'utf8'));
const inputs = manifest.sources.map(entry => ({ entry, text: fs.readFileSync(path.join(ROOT, entry.path), 'utf8') }));

const FIX = `# Fixture pack
**真理標籤：** 【已核實】= 有官方來源；【未能核實】= 搵唔到。

## 卡 1 — 第一張
內容。參考卡 2 同卡 9。OpenLaw 有講。
**【已核實】** 香港｜來源：https://www.gov.hk/a

## 卡 2 — 第二張
**【未能核實】** 通用｜來源：https://example.com/b

## 附錄
完。`;
const fixEntry = { path: 'fixture/pack-v1.md', hall: 'openfix', kind: 'content-pack', origin: 'test', created: '2026-11-21', expect_cards: 2 };
const fix = () => buildDb([{ entry: fixEntry, text: FIX }], { now: '2026-12-01T00:00:00Z' });

test('committed DB matches every source file (the `check` command passes)', () => {
  assert.deepEqual(verify(DB, inputs), []);
  const out = execFileSync('node', ['canon/ingest.mjs', 'check'], { cwd: ROOT, encoding: 'utf8' });
  assert.match(out, /canon check ok/);
});

test('per-file card counts in the DB equal the counts declared in the todo', () => {
  const want = { 'opentriad/content-pack-v1': 52, 'opentriad/content-pack-v2': 17, 'openpaper/content-pack-v1': 8, 'openlaw/content-pack-v1': 8, 'openhealth/content-pack-v1': 8, 'openbible/content-pack-v1': 10, 'openinsurance/content-pack-v1': 8 };
  for (const [id, n] of Object.entries(want)) assert.equal(DB.tables.cards.filter(c => c.doc === id).length, n, id);
});

test('label damage in the mirror copies is recorded as data, not hidden', () => {
  for (const d of DB.tables.documents.filter(d => d.kind === 'content-pack' && d.label_rule)) assert.notEqual(d.label_status, 'none-marked', d.id);
  assert.ok(DB.tables.cards.every(c => ['present', 'stripped-in-copy', 'missing-in-copy', 'none-marked'].includes(c.label_status)));
});

test('fixture: labels, jurisdiction and sources become fields; dangling refs are reported', () => {
  const db = fix();
  assert.deepEqual(verify(db, [{ entry: fixEntry, text: FIX }]), []);
  const [a, b] = db.tables.cards;
  assert.deepEqual(a.labels, ['已核實']); assert.equal(a.label_status, 'present');
  assert.deepEqual(a.jurisdiction, ['香港']); assert.deepEqual(a.source_types, ['official']);
  assert.deepEqual(b.labels, ['未能核實']); assert.deepEqual(b.jurisdiction, ['通用']);
  assert.ok(db.tables.links.some(l => l.to === 'openfix/pack-v1#2' && l.resolved));
  assert.ok(db.tables.dangling.some(l => l.to === 'openfix/pack-v1#9'));
  assert.ok(db.tables.dangling.some(l => l.to === 'hall:openlaw'));
  assert.equal(parseCards(FIX).at(-1).raw.includes('附錄'), false, 'appendix is not inside the last card');
});

test('verify FAILS when a card is dropped from the DB', () => {
  const db = fix(); db.tables.cards.pop();
  assert.ok(verify(db, [{ entry: fixEntry, text: FIX }]).some(p => /1 cards in DB, 2 card headings/.test(p)));
});

test('verify FAILS when a label is lost from a card', () => {
  const db = fix(); db.tables.cards[0].labels = [];
  assert.ok(verify(db, [{ entry: fixEntry, text: FIX }]).some(p => /label 【已核實】 lost/.test(p)));
});

test('verify FAILS when a source URL is lost', () => {
  const db = fix(); db.tables.cards[1].urls = [];
  assert.ok(verify(db, [{ entry: fixEntry, text: FIX }]).some(p => /source https:\/\/example.com\/b lost/.test(p)));
});

test('verify FAILS when the source changes after ingest, or a declared count is wrong', () => {
  const db = fix();
  assert.ok(verify(db, [{ entry: fixEntry, text: FIX + '\n' }]).some(p => /md5/.test(p)));
  assert.ok(verify(db, [{ entry: { ...fixEntry, expect_cards: 3 }, text: FIX }]).some(p => /3 declared/.test(p)));
});

test('stripped chips are detected: empty bold → stripped-in-copy, rule without chips → missing-in-copy', () => {
  assert.equal(cardFields('**** 香港｜來源：x').label_status, 'stripped-in-copy');
  const stripped = FIX.replace(/【[^】]*】/g, '');
  const db = buildDb([{ entry: fixEntry, text: stripped }]);
  assert.ok(db.tables.cards.every(c => c.label_status === 'stripped-in-copy'));
  const plain = '# P\n每張卡必有標籤。\n\n## 卡 1 — x\n內容\n';
  assert.equal(buildDb([{ entry: { ...fixEntry, expect_cards: 1 }, text: plain }]).tables.cards[0].label_status, 'missing-in-copy');
});

test('re-ingest accretes: first_ingested survives, runs append', () => {
  const first = fix();
  const again = buildDb([{ entry: fixEntry, text: FIX }], { now: '2026-12-02T00:00:00Z', prev: first });
  assert.equal(again.tables.documents[0].first_ingested, '2026-12-01T00:00:00Z');
  assert.equal(again.tables.documents[0].changed, false);
  assert.equal(again.tables.runs.length, 2);
});

test('Explorer queries: facets combine (AND across, OR within); charts come from the rows', () => {
  const all = query(DB, {});
  assert.equal(all.length, DB.tables.cards.length);
  const triad = query(DB, { hall: ['opentriad'] });
  assert.equal(triad.length, 69);
  const both = query(DB, { hall: ['opentriad', 'openlaw'] });
  assert.equal(both.length, 77);
  const hk = query(DB, { hall: ['openlaw'], jurisdiction: ['香港'] });
  assert.ok(hk.length > 0 && hk.length < 8 && hk.every(c => c.hall === 'openlaw' && c.jurisdiction.includes('香港')));
  assert.ok(query(DB, { q: '按金' }).every(c => (c.title + c.body).includes('按金')));
  assert.equal(query(DB, { from: '2026-11-22' }).length, 0);
  assert.deepEqual(Object.fromEntries(inventory(both)), { opentriad: 69, openlaw: 8 });
  assert.equal(labelMix(all).reduce((s, [, n]) => s + n, 0), all.length);
  assert.equal(facetCounts(DB, triad).hall[0][1], 69);
  const g = growth(DB, all); assert.equal(g.at(-1).totalCards, all.length);
  const gr = graph(DB, triad); assert.ok(gr.nodes.some(n => n.type === 'hall') && gr.edges.length >= triad.length);
  const h = fromHash(toHash('table', { hall: ['opentriad', 'openlaw'], q: '荷蘭', minDegree: 1 }));
  assert.deepEqual(h, { view: 'table', filter: { hall: ['opentriad', 'openlaw'], q: '荷蘭', minDegree: 1 } });
});

test('document renderer escapes HTML and shows chips as labels', () => {
  const html = render('# T\n<script>x</script> **【已核實】** ok');
  assert.ok(!html.includes('<script>'));
  assert.match(html, /class="chip label">【已核實】/);
});

test('FUTURE RULE: no loose MD — every file under canon/sources is a DB row; a loose one FAILS check', () => {
  assert.deepEqual(looseFiles(['a/x.md'], ['a/x.md', 'b/y.md']), ['b/y.md']);
  assert.deepEqual(looseFiles(['a/x.md'], ['a/x.md']), []);
  // In a temp copy, never the real canon/sources: test files run in parallel, and ingest.test.mjs
  // copies canon/ while this runs — a loose file there made its `check` fail at random.
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'canon-loose-'));
  try {
    for (const f of ['canon', manifest.db, ...manifest.sources.map(r => r.path).filter(p => !p.startsWith('canon/'))])
      fs.cpSync(path.join(ROOT, f), path.join(dir, f), { recursive: true });
    const check = () => execFileSync('node', [path.join(dir, 'canon/ingest.mjs'), 'check'], { cwd: dir, stdio: 'pipe', encoding: 'utf8' });
    assert.match(check(), /canon check ok/, 'the copy is clean before the loose file');
    fs.writeFileSync(path.join(dir, 'canon/sources/zz-test-loose.md'), '# loose\n');
    assert.throws(check, /zz-test-loose\.md: loose MD/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('seed set: founding files of every seed hall are in the DB', () => {
  for (const h of ['opentriad', 'openpaper', 'openlaw', 'openhealth', 'openbible', 'opensecret', 'openteacher'])
    assert.ok(DB.tables.documents.some(d => d.hall === h && d.kind === 'founding'), h);
  assert.ok(DB.tables.documents.some(d => d.id === 'openschool/openschool-hub-2026-11-21'));
  assert.ok(DB.tables.documents.some(d => d.id === 'openschool/openschool-social-distribution-2026-11-21'));
});

test('build gate: the Explorer is a build input and `npm run build` runs the canon check first', () => {
  assert.match(fs.readFileSync(path.join(ROOT, 'vite.config.js'), 'utf8'), /canon\/index\.html/);
  assert.match(JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).scripts.build, /^node canon\/ingest\.mjs check && /);
});
