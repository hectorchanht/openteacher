// Coverage burn 2026-12-28: the exit code of .github/deploy/live-check.mjs. deploy.yml decides
// "live" or "roll production back" on that code alone; live-check.test.mjs covers only the functions.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const CLI = fileURLToPath(new URL('../.github/deploy/live-check.mjs', import.meta.url));
const HTML = '<script type="module" src="/assets/a.js"></script>';
const out = mkdtempSync(join(tmpdir(), 'live-check-cli-'));
mkdirSync(join(out, 'assets'));
writeFileSync(join(out, 'index.html'), HTML);
writeFileSync(join(out, 'assets/a.js'), 'A');

const servers = [];
after(() => { servers.forEach((s) => s.close()); rmSync(out, { recursive: true, force: true }); });
async function origin(files) {
  const s = createServer((q, r) => {
    const body = files[new URL(q.url, 'http://x').pathname]; // the check asks under a throwaway query first
    r.writeHead(body === undefined ? 404 : 200, { connection: 'close' });
    r.end(body);
  });
  servers.push(s);
  await new Promise((ok) => s.listen(0, '127.0.0.1', ok));
  return `http://127.0.0.1:${s.address().port}`;
}
const run = (...args) => new Promise((ok, no) => {
  const p = spawn(process.execPath, [CLI, ...args]);
  let text = '';
  p.stdout.on('data', (d) => (text += d));
  p.stderr.on('data', (d) => (text += d));
  p.on('error', no);
  p.on('close', (code) => ok({ code, text }));
});

test('exit 0 when the origin serves this build (trailing slash or not)', async () => {
  const good = await origin({ '/': HTML, '/assets/a.js': 'A' });
  for (const o of [good, `${good}/`]) {
    const r = await run(out, o);
    assert.equal(r.code, 0, r.text);
    assert.match(r.text, /live ok .*\(2 files\)/);
  }
});

test('exit 1 and the drifted file named when the origin serves another build', async () => {
  const r = await run(out, await origin({ '/': HTML, '/assets/a.js': 'old' }));
  assert.equal(r.code, 1, r.text);
  assert.match(r.text, /FAIL .*\/assets\/a\.js/);
  assert.doesNotMatch(r.text, /live ok/);
});

test('one drifted origin fails the run even when another is fine', async () => {
  const good = await origin({ '/': HTML, '/assets/a.js': 'A' });
  const bad = await origin({ '/': HTML });
  const r = await run(out, bad, good);
  assert.equal(r.code, 1, r.text);
  assert.match(r.text, /live missing/);
  assert.match(r.text, /live ok/);
});

test('missing arguments or a missing build never read as live', async () => {
  assert.equal((await run()).code, 2);
  assert.equal((await run(out)).code, 2);
  assert.notEqual((await run(join(out, 'nope'), await origin({ '/': HTML }))).code, 0);
});

test('an unreachable origin is a FAIL per file, exit 1 (not a crash, not a pass)', async () => {
  const s = createServer(() => {});
  await new Promise((ok) => s.listen(0, '127.0.0.1', ok));
  const dead = `http://127.0.0.1:${s.address().port}`;
  await new Promise((ok) => s.close(ok));
  const r = await run(out, dead);
  assert.equal(r.code, 1, r.text);
  assert.equal((r.text.match(/^FAIL /gm) || []).length, 2, r.text);
});
