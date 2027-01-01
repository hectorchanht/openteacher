// The school opens without a network only when the service worker lists every page, asset and data file of the build.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { offlineSw } from '../offline.mjs';

const TAG = '<script src="https://dawnstudio.app/lib/dawn-offline/v1/dawn-offline.js" defer></script>';
const read = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');

test('sw.js lists every page, asset, data file and shared script of the build', () => {
  const dir = mkdtempSync(join(tmpdir(), 'offline-'));
  try {
    mkdirSync(join(dir, 'assets')); mkdirSync(join(dir, 'canon'));
    for (const [f, s] of Object.entries({ 'index.html': TAG, 'canon/index.html': TAG, 'canon/canon.json': '{}', 'assets/main-abc.js': '1', 'og.png': '1', 'robots.txt': '', _headers: '' })) writeFileSync(join(dir, f), s);
    assert.deepEqual(JSON.parse(/= (\[[\s\S]*?\]);/.exec(offlineSw(dir))[1]), ['/assets/main-abc.js', '/canon/canon.json', '/canon/', '/', 'https://dawnstudio.app/lib/dawn-offline/v1/dawn-offline.js']);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
test('both pages load Dawn Offline, and the build writes sw.js', () => {
  for (const f of ['index.html', 'canon/index.html']) assert.ok(read(f).includes(TAG), f);
  assert.match(read('vite.config.js'), /offline\('dist'\)/);
});
