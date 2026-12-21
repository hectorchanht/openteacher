// Coverage burn 2026-12-14: the canon ingest CLI's write paths (rebuild, add,
// seed, sweep) and two pure helpers (sourceType, declaresLabels) had no test.
// canon.test.mjs only runs `ingest.mjs check` against the real repo.
//
// Every CLI test runs a COPY of canon/, public/canon/ and the manifest's docs/ files in a temp dir, so the
// committed manifest, queue and DB are never touched. ingest.mjs resolves ROOT
// from its own location, which makes the copy self-contained.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { sourceType, declaresLabels } from '../canon/lib.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function sandbox() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'canon-ingest-'));
  fs.cpSync(path.join(ROOT, 'canon'), path.join(dir, 'canon'), { recursive: true });
  fs.cpSync(path.join(ROOT, 'public/canon'), path.join(dir, 'public/canon'), { recursive: true });
  // manifest rows also point outside canon/ (docs/pedagogy/*.md): copy every such file
  for (const r of JSON.parse(fs.readFileSync(path.join(ROOT, 'canon/manifest.json'), 'utf8')).sources)
    if (!r.path.startsWith('canon/')) { fs.mkdirSync(path.dirname(path.join(dir, r.path)), { recursive: true }); fs.copyFileSync(path.join(ROOT, r.path), path.join(dir, r.path)); }
  const run = (...args) => {
    const r = spawnSync('node', [path.join(dir, 'canon/ingest.mjs'), ...args], { cwd: dir, encoding: 'utf8' });
    return { code: r.status, out: r.stdout, err: r.stderr };
  };
  const read = f => fs.readFileSync(path.join(dir, f), 'utf8');
  const json = f => JSON.parse(read(f));
  const write = (f, s) => { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), s); return path.join(dir, f); };
  const done = () => fs.rmSync(dir, { recursive: true, force: true });
  return { dir, run, read, json, write, done };
}

const FIXTURE = (n, tag = 'x') => `# Fixture ${tag}\n\n` +
  Array.from({ length: n }, (_, i) => `## 卡 ${i + 1} — card ${tag}${i + 1}\n**【已核實】** 香港｜來源：https://www.gov.hk/${tag}/${i + 1}\n`).join('\n');

test('sandbox baseline: the copied repo passes `check` before anything is changed', () => {
  const s = sandbox();
  try {
    const r = s.run('check');
    assert.equal(r.code, 0, r.err);
    assert.match(r.out, /canon check ok/);
  } finally { s.done(); }
});

test('rebuild (no command) rewrites the DB, appends a run, keeps first_ingested, and `check` still passes', () => {
  const s = sandbox();
  try {
    const before = s.json('public/canon/canon.json');
    const r = s.run();
    assert.equal(r.code, 0, r.err);
    const after = s.json('public/canon/canon.json');
    assert.equal(after.tables.documents.length, before.tables.documents.length);
    assert.equal(after.tables.cards.length, before.tables.cards.length);
    assert.equal(after.tables.runs.length, before.tables.runs.length + 1, 'one run appended');
    for (const d of after.tables.documents) {
      const old = before.tables.documents.find(x => x.id === d.id);
      assert.equal(d.first_ingested, old.first_ingested, `${d.id} first_ingested survives`);
      assert.equal(d.changed, false, `${d.id} unchanged source → changed:false`);
    }
    assert.equal(s.run('check').code, 0);
  } finally { s.done(); }
});

test('add: copies the MD under canon/sources/<hall>/, writes one manifest row, rebuilds the DB', () => {
  const s = sandbox();
  try {
    const src = s.write('incoming/fixture-v1.md', FIXTURE(3));
    const r = s.run('add', src, '--hall', 'OpenTest', '--kind', 'doc', '--origin', 'burn', '--created', '2026-12-14', '--expect', '3');
    assert.equal(r.code, 0, r.err);
    assert.match(r.out, /added canon\/sources\/opentest\/fixture-v1\.md/);
    assert.equal(s.read('canon/sources/opentest/fixture-v1.md'), FIXTURE(3), 'file copied verbatim');
    const rows = s.json('canon/manifest.json').sources.filter(x => x.path === 'canon/sources/opentest/fixture-v1.md');
    assert.deepEqual(rows, [{ path: 'canon/sources/opentest/fixture-v1.md', hall: 'opentest', kind: 'doc', origin: 'burn', created: '2026-12-14', vm_path: null, expect_cards: 3 }]);
    const db = s.json('public/canon/canon.json');
    const doc = db.tables.documents.find(d => d.id === 'opentest/fixture-v1');
    assert.ok(doc, 'document in DB');
    assert.equal(doc.card_count, 3);
    assert.equal(db.tables.cards.filter(c => c.doc === doc.id).length, 3);
    assert.equal(s.run('check').code, 0, 'repo consistent after add');
  } finally { s.done(); }
});

test('add twice replaces the manifest row (no duplicate) and drops the matching known-missing seed', () => {
  const s = sandbox();
  try {
    const m0 = s.json('canon/manifest.json');
    const seed = m0.missing.find(x => x.vm_path);
    const name = path.basename(seed.vm_path);
    const src = s.write(`incoming/${name}`, FIXTURE(2));
    assert.equal(s.run('add', src, '--hall', seed.hall).code, 0);
    s.write(`incoming/${name}`, FIXTURE(4));
    const r = s.run('add', src, '--hall', seed.hall);
    assert.equal(r.code, 0, r.err);
    const m = s.json('canon/manifest.json');
    const dest = `canon/sources/${seed.hall}/${name}`;
    assert.equal(m.sources.filter(x => x.path === dest).length, 1, 'one row, not two');
    assert.ok(!m.missing.some(x => x.vm_path && path.basename(x.vm_path) === name), 'missing seed removed');
    assert.equal(m.missing.length, m0.missing.length - 1);
    const doc = s.json('public/canon/canon.json').tables.documents.find(d => d.path === dest);
    assert.equal(doc.card_count, 4, 'DB reflects the second copy');
    assert.equal(doc.changed, true);
  } finally { s.done(); }
});

test('add without --hall fails (exit 1) and writes nothing', () => {
  const s = sandbox();
  try {
    const m0 = s.read('canon/manifest.json');
    const db0 = s.read('public/canon/canon.json');
    const r = s.run('add', s.write('incoming/a.md', FIXTURE(1)));
    assert.equal(r.code, 1);
    assert.match(r.err, /--hall is required/);
    assert.equal(s.read('canon/manifest.json'), m0);
    assert.equal(s.read('public/canon/canon.json'), db0);
  } finally { s.done(); }
});

test('rebuild refuses to write the DB when verify fails (declared count wrong)', () => {
  const s = sandbox();
  try {
    const db0 = s.read('public/canon/canon.json');
    const r = s.run('add', s.write('incoming/bad.md', FIXTURE(2)), '--hall', 'opentest', '--expect', '5');
    assert.equal(r.code, 1);
    assert.match(r.err, /ingest NOT written/);
    assert.match(r.err, /opentest\/bad: 2 cards in DB, 5 declared/);
    assert.equal(s.read('public/canon/canon.json'), db0, 'DB untouched');
  } finally { s.done(); }
});

// Latent bug, not fixed here (test files only): addFile() copies the MD and writes the
// manifest row BEFORE rebuild() verifies. When verify fails, the DB is left alone but the
// manifest and canon/sources keep the new row, so `check` (and so `npm run build`) fails
// until someone hand-edits the manifest.
test('a failed add leaves the repo as it was (manifest + sources rolled back)', {
  todo: 'BUG: canon/ingest.mjs addFile writes manifest + copies file before rebuild() verifies; a rejected add leaves the repo failing `check`',
}, () => {
  const s = sandbox();
  try {
    const m0 = s.read('canon/manifest.json');
    assert.equal(s.run('add', s.write('incoming/bad.md', FIXTURE(2)), '--hall', 'opentest', '--expect', '5').code, 1);
    assert.equal(s.read('canon/manifest.json'), m0, 'manifest unchanged after a rejected add');
    assert.equal(s.run('check').code, 0, 'check still passes after a rejected add');
  } finally { s.done(); }
});

test('seed: queues the MD in queue.jsonl (status queued, space origin), leaves the manifest alone, DB includes it', () => {
  const s = sandbox();
  try {
    const m0 = s.read('canon/manifest.json');
    const r = s.run('seed', s.write('incoming/space-v1.md', FIXTURE(2, 's')), '--hall', 'opentest', '--space', 'demo');
    assert.equal(r.code, 0, r.err);
    assert.match(r.out, /queued canon\/sources\/opentest\/space-v1\.md/);
    assert.equal(s.read('canon/manifest.json'), m0);
    const q = s.read('canon/queue.jsonl').split('\n').filter(Boolean).map(l => JSON.parse(l));
    assert.equal(q.length, 1);
    assert.equal(q[0].status, 'queued');
    assert.equal(q[0].kind, 'space-seed');
    assert.equal(q[0].origin, 'space:demo');
    assert.ok(!Number.isNaN(Date.parse(q[0].queued_at)));
    const db = s.json('public/canon/canon.json');
    assert.ok(db.tables.documents.some(d => d.id === 'opentest/space-v1'));
    assert.equal(db.tables.queue.length, 1);
    // seeding the same path again replaces the queue row
    assert.equal(s.run('seed', path.join(s.dir, 'incoming/space-v1.md'), '--hall', 'opentest', '--space', 'demo').code, 0);
    assert.equal(s.read('canon/queue.jsonl').split('\n').filter(Boolean).length, 1);
    assert.equal(s.run('check').code, 0);
  } finally { s.done(); }
});

test('a rejected queue row is left out of the DB but does not count as a loose file', () => {
  const s = sandbox();
  try {
    s.write('canon/sources/opentest/rej-v1.md', FIXTURE(1));
    s.write('canon/queue.jsonl', JSON.stringify({ path: 'canon/sources/opentest/rej-v1.md', hall: 'opentest', kind: 'space-seed', origin: 'space:x', created: '2026-12-14', status: 'rejected' }) + '\n');
    assert.equal(s.run().code, 0);
    assert.ok(!s.json('public/canon/canon.json').tables.documents.some(d => d.id === 'opentest/rej-v1'));
    assert.equal(s.run('check').code, 0);
  } finally { s.done(); }
});

test('sweep lists only MD whose content is not already in the DB; --add ingests them with a guessed hall', () => {
  const s = sandbox();
  try {
    const known = s.json('canon/manifest.json').sources[0].path;
    s.write('vault/openlaw/new-v1.md', FIXTURE(2, 'n'));
    s.write('vault/misc/note.md', FIXTURE(1, 'm'));
    s.write('vault/dupe.md', s.read(known));
    s.write('vault/.hidden/skip.md', FIXTURE(1, 'h'));
    s.write('vault/node_modules/skip.md', FIXTURE(1, 'nm'));
    const r = s.run('sweep', path.join(s.dir, 'vault'));
    assert.equal(r.code, 0, r.err);
    assert.match(r.out, /sweep: 2 MD under/);
    assert.match(r.out, /openlaw\/new-v1\.md/);
    assert.match(r.out, /misc\/note\.md/);
    assert.doesNotMatch(r.out, /dupe\.md|skip\.md/);
    const m0 = s.read('canon/manifest.json');
    assert.equal(s.read('canon/manifest.json'), m0, 'listing alone writes nothing');

    const a = s.run('sweep', path.join(s.dir, 'vault'), '--add');
    assert.equal(a.code, 0, a.err);
    const rows = s.json('canon/manifest.json').sources;
    const law = rows.find(x => x.path === 'canon/sources/openlaw/new-v1.md');
    assert.equal(law.kind, 'past-sweep');
    assert.equal(law.origin, 'sweep:openlaw');
    const ws = rows.find(x => x.path === 'canon/sources/workspace/note.md');
    assert.ok(ws, 'no open<hall> in the path → hall "workspace"');
    assert.equal(ws.origin, 'sweep:misc');
    assert.equal(s.run('check').code, 0);
    assert.match(s.run('sweep', path.join(s.dir, 'vault')).out, /sweep: 0 MD/, 'second sweep finds nothing new');
  } finally { s.done(); }
});

// Latent bug, not fixed here: addFile's destination is canon/sources/<hall>/<basename>, so two
// swept files with the same name in different folders of one hall overwrite each other. The
// first copy's content is lost from the DB with no warning, and the sweep reports both added.
test('sweep --add keeps two same-named MD from different folders as two documents', {
  todo: 'BUG: canon/ingest.mjs addFile dest = sources/<hall>/<basename>; same-named files collide and the first is silently overwritten',
}, () => {
  const s = sandbox();
  try {
    s.write('vault/openlaw/a/notes.md', FIXTURE(1, 'a'));
    s.write('vault/openlaw/b/notes.md', FIXTURE(2, 'b'));
    assert.equal(s.run('sweep', path.join(s.dir, 'vault'), '--add').code, 0);
    const docs = s.json('public/canon/canon.json').tables.documents.filter(d => d.hall === 'openlaw' && /notes/.test(d.id));
    assert.equal(docs.length, 2, 'both swept files survive');
  } finally { s.done(); }
});

test('a manifest row whose file is gone fails rebuild and check (exit 1)', () => {
  const s = sandbox();
  try {
    const m = s.json('canon/manifest.json');
    m.sources.push({ path: 'canon/sources/opentest/ghost.md', hall: 'opentest', kind: 'doc', origin: 'x', created: '2026-12-14' });
    s.write('canon/manifest.json', JSON.stringify(m));
    for (const args of [[], ['check']]) {
      const r = s.run(...args);
      assert.equal(r.code, 1);
      assert.match(r.err, /manifest row has no file: canon\/sources\/opentest\/ghost\.md/);
    }
  } finally { s.done(); }
});

test('unknown command exits 2', () => {
  const s = sandbox();
  try {
    const r = s.run('frobnicate');
    assert.equal(r.code, 2);
    assert.match(r.err, /unknown command frobnicate/);
  } finally { s.done(); }
});

test('sourceType buckets hosts: official / academic / reference / media / other', () => {
  const cases = {
    'https://www.gov.hk/x': 'official', 'https://www.elegislation.gov.hk/hk/cap200': 'official', 'https://www.canada.ca/en': 'official',
    'https://www.who.int/news': 'official', 'https://www.police.gov.hk/': 'official',
    'https://doi.org/10.1/x': 'academic', 'https://www.hku.hk.edu/x': 'academic',
    'https://www.ox.ac.uk/': 'academic', 'https://www.britannica.com/x': 'academic',
    'https://zh.wikipedia.org/wiki/x': 'reference', 'https://en.wikisource.org/x': 'reference',
    'https://www.imdb.com/title/1': 'media', 'https://www.scmp.com/news': 'media', 'https://news.rthk.hk/x': 'media',
    'https://example.com/': 'other', 'not a url': 'other', '': 'other'
  };
  for (const [u, want] of Object.entries(cases)) assert.equal(sourceType(u), want, u);
  // Pinned as-is: the official test runs first and any *.gov host matches it, so PubMed / NCBI
  // (nih.gov) are 'official'. The `pubmed|ncbi|cdc` alternatives later in the regexes never fire.
  assert.equal(sourceType('https://pubmed.ncbi.nlm.nih.gov/1'), 'official');
  assert.equal(sourceType('https://www.ncbi.nlm.nih.gov/pmc/1'), 'official');
});

test('declaresLabels reads only the preamble before the first card heading', () => {
  assert.equal(declaresLabels('# Doc\n每張卡必有標籤\n\n## 卡 1 — a\nbody'), true);
  assert.equal(declaresLabels('# Doc\n一律標來源\n## 卡 1 — a'), true);
  assert.equal(declaresLabels('# Doc\nUses a truth label per card\n## 卡 1 — a'), true);
  assert.equal(declaresLabels('# Doc\nplain intro\n## 卡 1 — a\n標籤 inside a card does not count'), false);
  // no card heading at all → the first line is the whole preamble (findIndex -1 → max(1, -1))
  assert.equal(declaresLabels('# 標籤\nmore'), true);
  assert.equal(declaresLabels('# Title\n標籤 on line 2'), false);
});
