#!/usr/bin/env node
// OpenSchool canon DB — ingest CLI. Run from the repo root.
//   node canon/ingest.mjs                 rebuild public/canon/canon.json from the manifest + queue, verify; exit 1 on any problem
//   node canon/ingest.mjs check           verify the committed DB against the sources (no write); exit 1 on drift
//   node canon/ingest.mjs add <file.md> --hall <hall> --kind <kind> --origin <origin> [--created YYYY-MM-DD] [--expect N]
//                                         FUTURE RULE: an MD is "done" only once it is added here (copied in, manifest row, DB rebuilt)
//   node canon/ingest.mjs seed <file.md> --hall <hall> --space <name>
//                                         SPACES ARE SEEDS: a Space build registers its content into the queue at build completion
//   node canon/ingest.mjs sweep <root> [--add]
//                                         PAST SWEEP: list every *.md under <root> not yet in the DB (--add ingests them all)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDb, verify, md5, looseFiles } from './lib.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MANIFEST = path.join(ROOT, 'canon/manifest.json');
const QUEUE = path.join(ROOT, 'canon/queue.jsonl');

const readJson = f => JSON.parse(fs.readFileSync(f, 'utf8'));
const manifest = () => readJson(MANIFEST);
const dbPath = m => path.join(ROOT, m.db);
const queue = () => fs.existsSync(QUEUE) ? fs.readFileSync(QUEUE, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l)) : [];

function inputs(m) {
  const rows = [...m.sources, ...queue().filter(q => q.status !== 'rejected')];
  return rows.map(entry => {
    const f = path.join(ROOT, entry.path);
    if (!fs.existsSync(f)) throw new Error(`manifest row has no file: ${entry.path}`);
    return { entry, text: fs.readFileSync(f, 'utf8') };
  });
}

function flags(argv) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith('--')) { const k = argv[i].slice(2); const v = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : true; out[k] = v; }
    else out._.push(argv[i]);
  }
  return out;
}

function rebuild({ now } = {}) {
  const m = manifest();
  const ins = inputs(m);
  const prev = fs.existsSync(dbPath(m)) ? readJson(dbPath(m)) : null;
  const db = buildDb(ins, { now: now || new Date().toISOString(), prev, missing: m.missing || [], queue: queue() });
  const problems = verify(db, ins);
  if (problems.length) { console.error('canon: ingest NOT written —\n  ' + problems.join('\n  ')); process.exit(1); }
  fs.mkdirSync(path.dirname(dbPath(m)), { recursive: true });
  fs.writeFileSync(dbPath(m), JSON.stringify(db));
  report(db, dbPath(m));
}

function report(db, file) {
  const t = db.tables;
  console.log(`canon: ${t.documents.length} documents, ${t.cards.length} cards, ${t.links.length} links (${t.dangling.length} dangling), ${t.sources.length} sources, ${t.missing.length} known-missing seeds → ${path.relative(ROOT, file)} md5 ${md5(fs.readFileSync(file, 'utf8'))}`);
  for (const d of t.documents) console.log(`  ${d.id.padEnd(44)} ${String(d.card_count).padStart(3)} cards${d.expect_cards != null ? ` (declared ${d.expect_cards})` : ''}  labels:${d.label_status}${d.label_damage ? ` (${d.label_damage} stripped)` : ''}`);
}

function addFile(file, o, { seed = false } = {}) {
  if (!o.hall) throw new Error('--hall is required');
  const hall = String(o.hall).toLowerCase();
  const dest = path.join('canon/sources', hall, path.basename(file));
  fs.mkdirSync(path.join(ROOT, path.dirname(dest)), { recursive: true });
  if (path.resolve(file) !== path.join(ROOT, dest)) fs.copyFileSync(file, path.join(ROOT, dest));
  const row = { path: dest, hall, kind: o.kind || (seed ? 'space-seed' : 'doc'), origin: o.origin || (seed ? `space:${o.space}` : 'unknown'),
    created: o.created || new Date(fs.statSync(file).mtime).toISOString().slice(0, 10), vm_path: o['vm-path'] || null };
  if (o.expect) row.expect_cards = Number(o.expect);
  if (seed) {
    const q = queue().filter(x => x.path !== dest);
    q.push({ ...row, status: 'queued', queued_at: new Date().toISOString() });
    fs.writeFileSync(QUEUE, q.map(x => JSON.stringify(x)).join('\n') + '\n');
    return dest;
  }
  const m = manifest();
  m.sources = [...m.sources.filter(s => s.path !== dest), row];
  m.missing = (m.missing || []).filter(x => path.basename(x.vm_path) !== path.basename(file));
  fs.writeFileSync(MANIFEST, JSON.stringify(m, null, 2) + '\n');
  return dest;
}

const HALL_GUESS = f => (/(open[a-z]+)/.exec(f.toLowerCase()) || [])[1] || 'workspace';

function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name.startsWith('.') || e.name === 'node_modules') continue;
    const f = path.join(dir, e.name);
    if (e.isDirectory()) walk(f, out); else if (e.name.endsWith('.md')) out.push(f);
  }
  return out;
}

const [cmd, ...rest] = process.argv.slice(2);
const o = flags(rest);
try {
  if (!cmd) rebuild();
  else if (cmd === 'check') {
    const m = manifest();
    const db = readJson(dbPath(m));
    const problems = verify(db, inputs(m));
    const listed = [...m.sources, ...queue()].map(r => r.path);
    const onDisk = walk(path.join(ROOT, 'canon/sources')).map(f => path.relative(ROOT, f));
    for (const f of looseFiles(listed, onDisk)) problems.push(`${f}: loose MD — on disk but not in the DB (run \`node canon/ingest.mjs add\`)`);
    if (problems.length) { console.error('canon check FAILED —\n  ' + problems.join('\n  ')); process.exit(1); }
    report(db, dbPath(m));
    console.log('canon check ok');
  } else if (cmd === 'add') { console.log('added', addFile(o._[0], o)); rebuild(); }
  else if (cmd === 'seed') { console.log('queued', addFile(o._[0], o, { seed: true })); rebuild(); }
  else if (cmd === 'sweep') {
    const have = new Set(inputs(manifest()).map(i => md5(i.text)));
    const todo = walk(path.resolve(o._[0])).filter(f => !have.has(md5(fs.readFileSync(f, 'utf8'))));
    console.log(`sweep: ${todo.length} MD under ${o._[0]} not in the canon DB`);
    for (const f of todo) {
      console.log(`  ${f}`);
      if (o.add) addFile(f, { hall: HALL_GUESS(f), kind: 'past-sweep', origin: `sweep:${path.relative(path.resolve(o._[0]), path.dirname(f)) || '.'}`, 'vm-path': f });
    }
    if (o.add) rebuild();
  } else { console.error('unknown command ' + cmd); process.exit(2); }
} catch (e) { console.error('canon: ' + e.message); process.exit(1); }
