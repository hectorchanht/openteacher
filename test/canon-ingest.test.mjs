// canon/ingest.mjs write path: add / seed / sweep / rebuild. Each test runs the CLI
// inside a throwaway copy of the repo's canon/ + public/canon/
// (helpers/canon-sandbox.mjs), so the committed manifest, queue and DB are never touched.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sandbox } from './helpers/canon-sandbox.mjs';
import fs from 'node:fs';
import path from 'node:path';

const MD = (title, n = 1) => `# ${title}\n\n` + Array.from({ length: n }, (_, i) => `## 卡 ${i + 1} — ${title}\n\nBody ${i + 1} of ${title}.\n`).join('\n');

test('ingest add: copies into canon/sources/<hall>, writes a manifest row, rebuilds the DB, and check then passes', t => {
  const s = sandbox(); t.after(s.done);
  const before = s.manifest().sources.length;
  const src = s.write('incoming/zz-add.md', MD('ZZ add', 2));
  const r = s.run('add', src, '--hall', 'OpenLaw', '--kind', 'note', '--origin', 'test', '--created', '2026-12-01', '--expect', '2');
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /added canon\/sources\/openlaw\/zz-add\.md/);
  assert.equal(s.read('canon/sources/openlaw/zz-add.md'), MD('ZZ add', 2), 'hall is lower-cased and the file is copied verbatim');
  const m = s.manifest();
  assert.equal(m.sources.length, before + 1);
  assert.deepEqual(m.sources.at(-1), { path: 'canon/sources/openlaw/zz-add.md', hall: 'openlaw', kind: 'note', origin: 'test', created: '2026-12-01', vm_path: null, expect_cards: 2 });
  const doc = s.db().tables.documents.find(d => d.path === 'canon/sources/openlaw/zz-add.md' || d.id?.includes('zz-add'));
  assert.ok(doc, 'the new file is a document in the rebuilt DB');
  assert.equal(doc.card_count, 2);
  const c = s.run('check');
  assert.equal(c.code, 0, c.err);
  assert.match(c.out, /canon check ok/);
});

test('ingest add: re-adding the same path replaces its row (no duplicate) and clears a matching known-missing seed', t => {
  const s = sandbox(); t.after(s.done);
  const m0 = s.manifest();
  m0.missing = [...(m0.missing || []), { vm_path: '~/workspace/openlaw/zz-missing.md', note: 'test' }];
  fs.writeFileSync(path.join(s.dir, 'canon/manifest.json'), JSON.stringify(m0, null, 2));
  const src = s.write('incoming/zz-missing.md', MD('ZZ missing'));
  assert.equal(s.run('add', src, '--hall', 'openlaw', '--created', '2026-12-01').code, 0);
  assert.equal(s.run('add', src, '--hall', 'openlaw', '--created', '2026-12-02').code, 0);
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
  const src = s.write('incoming/zz-nohall.md', MD('ZZ nohall'));
  const r = s.run('add', src);
  assert.equal(r.code, 1);
  assert.match(r.err, /--hall is required/);
  assert.equal(s.read('canon/manifest.json'), before);
});

test('ingest seed: queues a space-seed row (deduped on re-seed) that the DB and check include', t => {
  const s = sandbox(); t.after(s.done);
  const q0 = s.queue().length;
  const src = s.write('incoming/zz-seed.md', MD('ZZ seed'));
  for (let i = 0; i < 2; i++) {
    const r = s.run('seed', src, '--hall', 'openpaper', '--space', 'demo-space');
    assert.equal(r.code, 0, r.err);
    assert.match(r.out, /queued canon\/sources\/openpaper\/zz-seed\.md/);
  }
  const q = s.queue();
  assert.equal(q.length, q0 + 1, 're-seeding the same file does not duplicate the queue row');
  const row = q.at(-1);
  assert.equal(row.status, 'queued');
  assert.equal(row.kind, 'space-seed');
  assert.equal(row.origin, 'space:demo-space');
  assert.match(row.queued_at, /^\d{4}-\d\d-\d\dT/);
  assert.ok(!s.manifest().sources.some(r => r.path.endsWith('zz-seed.md')), 'a seed goes to the queue, not the manifest');
  assert.equal(s.run('check').code, 0);
});

test('ingest rebuild: a rejected queue row is left out of the DB but is not a loose MD', t => {
  const s = sandbox(); t.after(s.done);
  const src = s.write('incoming/zz-reject.md', MD('ZZ reject'));
  assert.equal(s.run('seed', src, '--hall', 'openpaper', '--space', 'x').code, 0);
  const q = s.queue().map(r => r.path.endsWith('zz-reject.md') ? { ...r, status: 'rejected' } : r);
  fs.writeFileSync(path.join(s.dir, 'canon/queue.jsonl'), q.map(r => JSON.stringify(r)).join('\n') + '\n');
  const r = s.run();
  assert.equal(r.code, 0, r.err);
  assert.ok(!r.out.includes('zz-reject'), 'rejected row is not a document');
  assert.equal(s.run('check').code, 0);
});

test('ingest rebuild: a manifest row with no file fails and leaves the DB unwritten', t => {
  const s = sandbox(); t.after(s.done);
  const m = s.manifest();
  m.sources.push({ path: 'canon/sources/openlaw/zz-gone.md', hall: 'openlaw', kind: 'doc', origin: 'test', created: '2026-12-01' });
  fs.writeFileSync(path.join(s.dir, 'canon/manifest.json'), JSON.stringify(m, null, 2));
  const before = s.read(m.db);
  const r = s.run();
  assert.equal(r.code, 1);
  assert.match(r.err, /manifest row has no file: canon\/sources\/openlaw\/zz-gone\.md/);
  assert.equal(s.read(m.db), before);
});

test('ingest: an unknown command exits 2', t => {
  const s = sandbox(); t.after(s.done);
  const r = s.run('frobnicate');
  assert.equal(r.code, 2);
  assert.match(r.err, /unknown command frobnicate/);
});

test('ingest sweep: lists only MD whose content is not in the DB; skips dot dirs and node_modules; --add ingests with a guessed hall', t => {
  const s = sandbox(); t.after(s.done);
  const root = path.join(s.dir, 'past');
  const known = s.read(s.manifest().sources[0].path);
  s.write('past/copy-of-known.md', known);           // same content as a DB source → not listed
  s.write('past/openhealth/zz-new.md', MD('ZZ new'));
  s.write('past/misc/zz-other.md', MD('ZZ other'));
  s.write('past/.hidden/zz-hidden.md', MD('ZZ hidden'));
  s.write('past/node_modules/zz-dep.md', MD('ZZ dep'));
  s.write('past/openhealth/notes.txt', 'not markdown');

  const list = s.run('sweep', root);
  assert.equal(list.code, 0, list.err);
  assert.match(list.out, /sweep: 2 MD under /);
  assert.ok(list.out.includes('zz-new.md') && list.out.includes('zz-other.md'));
  assert.ok(!/zz-hidden|zz-dep|copy-of-known|notes\.txt/.test(list.out));
  assert.equal(s.manifest().sources.some(r => r.path.includes('zz-')), false, 'without --add nothing is written');

  const add = s.run('sweep', root, '--add');
  assert.equal(add.code, 0, add.err);
  const rows = s.manifest().sources.filter(r => r.kind === 'past-sweep');
  const byName = Object.fromEntries(rows.map(r => [path.basename(r.path), r]));
  assert.equal(byName['zz-new.md'].hall, 'openhealth');
  assert.equal(byName['zz-new.md'].origin, 'sweep:openhealth');
  assert.equal(byName['zz-other.md'].hall, 'workspace', 'no open* segment → workspace');
  assert.equal(byName['zz-other.md'].vm_path, path.join(root, 'misc/zz-other.md'));
  assert.equal(s.run('check').code, 0);
  assert.match(s.run('sweep', root).out, /sweep: 0 MD/, 'a second sweep finds nothing left');
});

test('ingest sweep: the hall is guessed from the file\'s own folders, not the sweep root\'s ancestry', { todo: 'BUG: HALL_GUESS runs on the absolute path, so the first open* word anywhere above the sweep root (e.g. a checkout under ~/repos/openteacher) wins; "reopened" also matches' }, t => {
  const s = sandbox(); t.after(s.done);
  const root = path.join(s.dir, 'openarchive');
  s.write('openarchive/openhealth/zz-a.md', MD('ZZ a'));
  s.write('openarchive/reopened/zz-b.md', MD('ZZ b'));
  assert.equal(s.run('sweep', root, '--add').code, 0);
  const hall = n => s.manifest().sources.find(r => r.path.endsWith(n))?.hall;
  assert.equal(hall('zz-a.md'), 'openhealth');
  assert.equal(hall('zz-b.md'), 'workspace');
});

test('ingest add: a different file with the same name in the same hall must not silently overwrite a committed source', { todo: 'BUG: addFile copies to canon/sources/<hall>/<basename> without a content check, so add/sweep --add replaces an existing source and its manifest row' }, t => {
  const s = sandbox(); t.after(s.done);
  const existing = s.manifest().sources[0];
  const original = s.read(existing.path);
  const src = s.write(`elsewhere/${path.basename(existing.path)}`, MD('Impostor'));
  const r = s.run('add', src, '--hall', existing.hall);
  assert.notEqual(r.code, 0, 'a name clash with different content should be refused');
  assert.equal(s.read(existing.path), original);
});

test('ingest seed: --space is required (no "space:undefined" origin)', { todo: 'BUG: seed without --space writes origin "space:undefined" into the queue' }, t => {
  const s = sandbox(); t.after(s.done);
  const src = s.write('incoming/zz-nospace.md', MD('ZZ nospace'));
  const r = s.run('seed', src, '--hall', 'openpaper');
  assert.notEqual(r.code, 0);
  assert.ok(!s.read('canon/queue.jsonl').includes('space:undefined'));
});
