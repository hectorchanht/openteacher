// Coverage burn (third pass): the live-check CLI itself. deploy.yml rolls
// production back on its exit code, and the existing unit tests
// (.github/deploy/live-check.test.mjs, not part of `npm test`) only call the
// exported functions. These run the real script against a local HTTP server.
// Run: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';

const CLI = new URL('../.github/deploy/live-check.mjs', import.meta.url).pathname;
const HTML = '<script type="module" src="/assets/a.js"></script><link rel="stylesheet" href="/assets/b.css">';

function build() {
  const d = mkdtempSync(join(tmpdir(), 'live-check-cli-'));
  mkdirSync(join(d, 'assets'));
  writeFileSync(join(d, 'index.html'), HTML);
  writeFileSync(join(d, 'assets/a.js'), 'A');
  writeFileSync(join(d, 'assets/b.css'), 'B');
  return d;
}

async function serve(files) {
  const srv = createServer((req, res) => {
    const body = files[new URL(req.url, 'http://x').pathname];
    if (body === undefined) { res.writeHead(404); res.end('nf'); } else { res.writeHead(200); res.end(body); }
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  return { origin: `http://127.0.0.1:${srv.address().port}`, close: () => new Promise((r) => srv.close(r)) };
}

function run(args) {
  return new Promise((resolve) => {
    const p = spawn(process.execPath, [CLI, ...args]);
    let out = '';
    p.stdout.on('data', (b) => { out += b; });
    p.stderr.on('data', (b) => { out += b; });
    p.on('close', (code) => resolve({ code, out }));
  });
}

test('no args → usage, exit 2 (not 0: a misconfigured deploy step must not pass)', async () => {
  assert.equal((await run([])).code, 2);
  assert.equal((await run([build()])).code, 2);
});

test('origin serving this build → exit 0 and "live ok"', async () => {
  const s = await serve({ '/': HTML, '/assets/a.js': 'A', '/assets/b.css': 'B' });
  try {
    const r = await run([build(), s.origin + '/']);
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /live ok · .* serves this build \(3 files\)/);
  } finally { await s.close(); }
});

test('drift on one origin → exit 1, each miss printed, the good origin still reported ok', async () => {
  const good = await serve({ '/': HTML, '/assets/a.js': 'A', '/assets/b.css': 'B' });
  const bad = await serve({ '/': HTML, '/assets/a.js': 'stale' });
  try {
    const r = await run([build(), good.origin, bad.origin]);
    assert.equal(r.code, 1, r.out);
    assert.match(r.out, new RegExp(`live ok · ${good.origin}`));
    assert.match(r.out, new RegExp(`FAIL ${bad.origin}/assets/a.js  live [0-9a-f]{32} != build`));
    assert.match(r.out, new RegExp(`FAIL ${bad.origin}/assets/b.css  live missing != build`));
  } finally { await good.close(); await bad.close(); }
});

test('unreachable origin → exit 1 (not a crash, not a pass)', async () => {
  const s = await serve({});
  const dead = s.origin; await s.close();
  const r = await run([build(), dead]);
  assert.equal(r.code, 1, r.out);
  assert.equal((r.out.match(/^FAIL /gm) || []).length, 3);
});
