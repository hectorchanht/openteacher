// `npm test` must run every test file on the Node of each host that runs it: CI (26) and the test fleet (24).
// `node --test test/` runs on 26, but Node 24 loads the directory as a module and exits before any test.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { globSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const script = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).scripts.test;
const posix = (p) => p.split(sep).join('/');

test('npm test: names files by glob, never a directory, and reaches every test file', () => {
  const [, args] = script.match(/^node --test (.+)$/) ?? assert.fail(`unexpected test script: ${script}`);
  const found = args.split(' ').flatMap((a) => globSync(a.replace(/^"|"$/g, ''), { cwd: root }));
  for (const f of found) assert.ok(statSync(join(root, f)).isFile(), `${f} is a directory: Node 24 cannot run it`);
  const onDisk = readdirSync(join(root, 'test'), { recursive: true }).filter((f) => /\.test\.[cm]?js$/.test(f)).map((f) => posix(join('test', f)));
  assert.ok(onDisk.length > 0);
  assert.deepEqual(found.map(posix).sort(), onDisk.sort());
});
