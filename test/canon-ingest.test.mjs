// canon/ingest.mjs write path: add / seed / sweep / rebuild. Each test runs the CLI
// inside a throwaway copy of the repo's canon/ + public/canon/ (ROOT is derived from
// the script's own location), so the committed manifest, queue and DB are never touched.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function sandbox() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'canon-ingest-'));
  fs.cpSync(path.join(ROOT, 'canon'), path.join(dir, 'canon'), { recursive: true });
  fs.cpSync(path.join(ROOT, 'public/canon'), path.join(dir, 'public/canon'), { recursive: true });
  // some manifest/queue rows live outside canon/ (e.g. docs/): copy every listed file
  const m = JSON.parse(fs.readFileSync(path.join(ROOT, 'canon/manifest.json'), 'utf8'));
  const q = fs.readFileSync(path.join(ROOT, 'canon/queue.jsonl'), 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l));
  for (const { path: p } of [...m.sources, ...q]) {
    if (fs.existsSync(path.join(dir, p)) || !fs.existsSync(path.join(ROOT, p))) continue;
    fs.mkdirSync(path.dirname(path.join(dir, p)), { recursive: true });
    fs.copyFileSync(path.join(ROOT, p), path.join(dir, p));
  }
  const run = (...args) => spawnSync('node', [path.join(dir, 'canon/ingest.mjs'), ...args], { cwd: dir, encoding: 'utf8' });
  const read = f => fs.readFileSync(path.join(dir, f), 'utf8');
  const manifest = () => JSON.parse(read('canon/manifest.json'));
  const queue = () => read('canon/queue.jsonl').split('\n').filter(Boolean).map(l => JSON.parse(l));
  const db = () => JSON.parse(read(manifest().db));
  const done = () => fs.rmSync(dir, { recursive: true, force: true });
  return { dir, run, read, manifest, queue, db, done };
}

const MD = (title, n = 1) => `# ${title}\n\n` + Array.from({ length: n }, (_, i) => `## 卡 ${i + 1} — ${title}\n\nBody ${i + 1} of ${title}.\n`).join('\n');

function writeMd(dir, rel, text) {
  const f = path.join(dir, rel);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, text);
  return f;
}

test('ingest add: copies into canon/sources/<hall>, writes a manifest row, rebuilds the DB, and check then passes', t => {
  const s = sandbox(); t.after(s.done);
  const before = s.manifest().sources.length;
  const src = writeMd(s.dir, 'incoming/zz-add.md', MD('ZZ add', 2));
  const r = s.run('add', src, '--hall', 'OpenLaw', '--kind', 'note', '--origin', 'test', '--created', '2026-12-01', '--expect', '2');
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /added canon\/sources\/openlaw\/zz-add\.md/);
  assert.equal(s.read('canon/sources/openlaw/zz-add.md'), MD('ZZ add', 2), 'hall is lower-cased and the file is copied verbatim');
  const m = s.manifest();
  assert.equal(m.sources.length, before + 1);
  assert.deepEqual(m.sources.at(-1), { path: 'canon/sources/openlaw/zz-add.md', hall: 'openlaw', kind: 'note', origin: 'test', created: '2026-12-01', vm_path: null, expect_cards: 2 });
  const doc = s.db().tables.documents.find(d => d.path === 'canon/sources/openlaw/zz-add.md' || d.id?.includes('zz-add'));
  assert.ok(doc, 'the new file is a document in the rebuilt DB');
  assert.equal(doc.card_count, 2);
  const c = s.run('check');
  assert.equal(c.status, 0, c.stderr);
  assert.match(c.stdout, /canon check ok/);
});

test('ingest add: re-adding the same path replaces its row (no duplicate) and clears a matching known-missing seed', t => {
  const s = sandbox(); t.after(s.done);
  const m0 = s.manifest();
  m0.missing = [...(m0.missing || []), { vm_path: '~/workspace/openlaw/zz-missing.md', note: 'test' }];
  fs.writeFileSync(path.join(s.dir, 'canon/manifest.json'), JSON.stringify(m0, null, 2));
  const src = writeMd(s.dir, 'incoming/zz-missing.md', MD('ZZ missing'));
  assert.equal(s.run('add', src, '--hall', 'openlaw', '--created', '2026-12-01').status, 0);
  assert.equal(s.run('add', src, '--hall', 'openlaw', '--created', '2026-12-02').status, 0);
  const m = s.manifest();
  const rows = m.sources.filter(r => r.path === 'canon/sources/openlaw/zz-missing.md');
  assert.equal(rows.length, 1);
  assert.equal(rows[0].created, '2026-12-02');
  assert.deepEqual([rows[0].kind, rows[0].origin], ['doc', 'unknown'], 'defaults when --kind/--origin are absent');
  assert.ok(!m.missing.some(x => x.vm_path.endsWith('zz-missing.md')), 'the known-missing seed is resolved');
});

test('ingest add: --hall is required, and nothing is written without it', t => {
  const s = sandbox(); t.after(s.done);
  const before = s.read('canon/manifest.json');
  const src = writeMd(s.dir, 'incoming/zz-nohall.md', MD('ZZ nohall'));
  const r = s.run('add', src);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /--hall is required/);
  assert.equal(s.read('canon/manifest.json'), before);
});

test('ingest seed: queues a space-seed row (deduped on re-seed) that the DB and check include', t => {
  const s = sandbox(); t.after(s.done);
  const q0 = s.queue().length;
  const src = writeMd(s.dir, 'incoming/zz-seed.md', MD('ZZ seed'));
  for (let i = 0; i < 2; i++) {
    const r = s.run('seed', src, '--hall', 'openpaper', '--space', 'demo-space');
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /queued canon\/sources\/openpaper\/zz-seed\.md/);
  }
  const q = s.queue();
  assert.equal(q.length, q0 + 1, 're-seeding the same file does not duplicate the queue row');
  const row = q.at(-1);
  assert.equal(row.status, 'queued');
  assert.equal(row.kind, 'space-seed');
  assert.equal(row.origin, 'space:demo-space');
  assert.match(row.queued_at, /^\d{4}-\d\d-\d\dT/);
  assert.ok(!s.manifest().sources.some(r => r.path.endsWith('zz-seed.md')), 'a seed goes to the queue, not the manifest');
  assert.equal(s.run('check').status, 0);
});

test('ingest rebuild: a rejected queue row is left out of the DB but is not a loose MD', t => {
  const s = sandbox(); t.after(s.done);
  const src = writeMd(s.dir, 'incoming/zz-reject.md', MD('ZZ reject'));
  assert.equal(s.run('seed', src, '--hall', 'openpaper', '--space', 'x').status, 0);
  const q = s.queue().map(r => r.path.endsWith('zz-reject.md') ? { ...r, status: 'rejected' } : r);
  fs.writeFileSync(path.join(s.dir, 'canon/queue.jsonl'), q.map(r => JSON.stringify(r)).join('\n') + '\n');
  const r = s.run();
  assert.equal(r.status, 0, r.stderr);
  assert.ok(!r.stdout.includes('zz-reject'), 'rejected row is not a document');
  assert.equal(s.run('check').status, 0);
});

test('ingest rebuild: a manifest row with no file fails and leaves the DB unwritten', t => {
  const s = sandbox(); t.after(s.done);
  const m = s.manifest();
  m.sources.push({ path: 'canon/sources/openlaw/zz-gone.md', hall: 'openlaw', kind: 'doc', origin: 'test', created: '2026-12-01' });
  fs.writeFileSync(path.join(s.dir, 'canon/manifest.json'), JSON.stringify(m, null, 2));
  const before = s.read(m.db);
  const r = s.run();
  assert.equal(r.status, 1);
  assert.match(r.stderr, /manifest row has no file: canon\/sources\/openlaw\/zz-gone\.md/);
  assert.equal(s.read(m.db), before);
});

test('ingest: an unknown command exits 2', t => {
  const s = sandbox(); t.after(s.done);
  const r = s.run('frobnicate');
  assert.equal(r.status, 2);
  assert.match(r.stderr, /unknown command frobnicate/);
});

test('ingest sweep: lists only MD whose content is not in the DB; skips dot dirs and node_modules; --add ingests with a guessed hall', t => {
  const s = sandbox(); t.after(s.done);
  const root = path.join(s.dir, 'past');
  const known = s.read(s.manifest().sources[0].path);
  writeMd(root, 'copy-of-known.md', known);           // same content as a DB source → not listed
  writeMd(root, 'openhealth/zz-new.md', MD('ZZ new'));
  writeMd(root, 'misc/zz-other.md', MD('ZZ other'));
  writeMd(root, '.hidden/zz-hidden.md', MD('ZZ hidden'));
  writeMd(root, 'node_modules/zz-dep.md', MD('ZZ dep'));
  writeMd(root, 'openhealth/notes.txt', 'not markdown');

  const list = s.run('sweep', root);
  assert.equal(list.status, 0, list.stderr);
  assert.match(list.stdout, /sweep: 2 MD under /);
  assert.ok(list.stdout.includes('zz-new.md') && list.stdout.includes('zz-other.md'));
  assert.ok(!/zz-hidden|zz-dep|copy-of-known|notes\.txt/.test(list.stdout));
  assert.equal(s.manifest().sources.some(r => r.path.includes('zz-')), false, 'without --add nothing is written');

  const add = s.run('sweep', root, '--add');
  assert.equal(add.status, 0, add.stderr);
  const rows = s.manifest().sources.filter(r => r.kind === 'past-sweep');
  const byName = Object.fromEntries(rows.map(r => [path.basename(r.path), r]));
  assert.equal(byName['zz-new.md'].hall, 'openhealth');
  assert.equal(byName['zz-new.md'].origin, 'sweep:openhealth');
  assert.equal(byName['zz-other.md'].hall, 'workspace', 'no open* segment → workspace');
  assert.equal(byName['zz-other.md'].vm_path, path.join(root, 'misc/zz-other.md'));
  assert.equal(s.run('check').status, 0);
  assert.match(s.run('sweep', root).stdout, /sweep: 0 MD/, 'a second sweep finds nothing left');
});

test('ingest sweep: the hall is guessed from the file\'s own folders, not the sweep root\'s ancestry', { todo: 'BUG: HALL_GUESS runs on the absolute path, so the first open* word anywhere above the sweep root (e.g. a checkout under ~/repos/openteacher) wins; "reopened" also matches' }, t => {
  const s = sandbox(); t.after(s.done);
  const root = path.join(s.dir, 'openarchive');
  writeMd(root, 'openhealth/zz-a.md', MD('ZZ a'));
  writeMd(root, 'reopened/zz-b.md', MD('ZZ b'));
  assert.equal(s.run('sweep', root, '--add').status, 0);
  const hall = n => s.manifest().sources.find(r => r.path.endsWith(n))?.hall;
  assert.equal(hall('zz-a.md'), 'openhealth');
  assert.equal(hall('zz-b.md'), 'workspace');
});

test('ingest add: a different file with the same name in the same hall must not silently overwrite a committed source', { todo: 'BUG: addFile copies to canon/sources/<hall>/<basename> without a content check, so add/sweep --add replaces an existing source and its manifest row' }, t => {
  const s = sandbox(); t.after(s.done);
  const existing = s.manifest().sources[0];
  const original = s.read(existing.path);
  const src = writeMd(s.dir, `elsewhere/${path.basename(existing.path)}`, MD('Impostor'));
  const r = s.run('add', src, '--hall', existing.hall);
  assert.notEqual(r.status, 0, 'a name clash with different content should be refused');
  assert.equal(s.read(existing.path), original);
});

test('ingest seed: --space is required (no "space:undefined" origin)', { todo: 'BUG: seed without --space writes origin "space:undefined" into the queue' }, t => {
  const s = sandbox(); t.after(s.done);
  const src = writeMd(s.dir, 'incoming/zz-nospace.md', MD('ZZ nospace'));
  const r = s.run('seed', src, '--hall', 'openpaper');
  assert.notEqual(r.status, 0);
  assert.ok(!s.read('canon/queue.jsonl').includes('space:undefined'));
});
