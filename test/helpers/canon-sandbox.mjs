// A throwaway copy of canon/ + public/canon/ for tests that run the canon/ingest.mjs CLI. The CLI derives
// its root from its own location, so the committed manifest, queue and DB are never touched.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));

export function sandbox() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'canon-ingest-'));
  const read = (f) => fs.readFileSync(path.join(dir, f), 'utf8');
  const json = (f) => JSON.parse(read(f));
  const manifest = () => json('canon/manifest.json');
  const queue = () => read('canon/queue.jsonl').split('\n').filter(Boolean).map((l) => JSON.parse(l));
  for (const d of ['canon', 'public/canon']) fs.cpSync(path.join(ROOT, d), path.join(dir, d), { recursive: true });
  // Some manifest and queue rows live outside canon/ (docs/): copy every listed file.
  for (const { path: p } of [...manifest().sources, ...queue()])
    if (!fs.existsSync(path.join(dir, p)) && fs.existsSync(path.join(ROOT, p))) fs.cpSync(path.join(ROOT, p), path.join(dir, p));
  return {
    dir, read, json, manifest, queue,
    db: () => json(manifest().db),
    // Writes a file in the copy and returns its absolute path.
    write(f, text) { const to = path.join(dir, f); fs.mkdirSync(path.dirname(to), { recursive: true }); fs.writeFileSync(to, text); return to; },
    run(...args) {
      const r = spawnSync('node', [path.join(dir, 'canon/ingest.mjs'), ...args], { cwd: dir, encoding: 'utf8' });
      return { code: r.status, out: r.stdout, err: r.stderr };
    },
    done: () => fs.rmSync(dir, { recursive: true, force: true }),
  };
}
