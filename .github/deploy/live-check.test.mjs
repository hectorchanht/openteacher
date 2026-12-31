// Seam: deployed == in GitHub. .github/deploy/live-check.mjs gates every
// deploy run; these fail if it stops catching drift.
// Run: node --test .github/deploy/live-check.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { shellFiles, diffBuild, checkOrigin } from './live-check.mjs'

const HTML = '<script type="module" src="/assets/a.js"></script><link rel="stylesheet" href="/_app/b.css"><link rel="icon" href="/favicon.svg"><script src="https://cdn.x/c.js"></script>'
function out() {
  const d = mkdtempSync(join(tmpdir(), 'live-check-'))
  mkdirSync(join(d, 'assets')); mkdirSync(join(d, '_app'))
  writeFileSync(join(d, 'index.html'), HTML)
  writeFileSync(join(d, 'assets/a.js'), 'A'); writeFileSync(join(d, '_app/b.css'), 'B')
  return d
}
const served = (files) => async (url) => {
  const body = files[new URL(url).pathname]
  return body === undefined ? new Response('nf', { status: 404 }) : new Response(body)
}

test('checks the shell and each same-origin script/style it loads', () => {
  assert.deepEqual(shellFiles(HTML), ['/', '/_app/b.css', '/assets/a.js'])
})
test('diffBuild reports only differing files', () => {
  assert.deepEqual(diffBuild({ '/': 'a', '/x': 'b' }, { '/': 'a', '/x': 'c' }), [{ path: '/x', want: 'b', got: 'c' }])
})
test('an origin serving this build passes', async () => {
  const r = await checkOrigin(out(), 'https://x.test', served({ '/': HTML, '/assets/a.js': 'A', '/_app/b.css': 'B' }))
  assert.equal(r.misses.length, 0)
})
// An edge like Pages: a file it does not have yet is answered with HTML 200 and kept under that exact URL.
const edge = (has) => {
  const cache = new Map(), files = { '/': HTML, '/assets/a.js': 'A', '/_app/b.css': 'B' }
  return async (url) => {
    const u = new URL(url)
    if (!cache.has(url)) cache.set(url, has(u.pathname) ? files[u.pathname] : 'fallback html')
    return new Response(cache.get(url))
  }
}
test('a deploy that is still spreading fails, and passes once it has spread: the probe leaves no fallback in the cache', async () => {
  const d = out()
  let have = ['/'] // the new shell is there before its assets (2026-12-31)
  const fetchEdge = edge((p) => have.includes(p))
  assert.deepEqual((await checkOrigin(d, 'https://x.test', fetchEdge)).misses.map((m) => m.path), ['/_app/b.css', '/assets/a.js'])
  have = ['/', '/assets/a.js', '/_app/b.css']
  assert.deepEqual((await checkOrigin(d, 'https://x.test', fetchEdge)).misses, [])
})
test('an asset that is wrong only under its real URL still fails', async () => {
  const ok = edge(() => true)
  const r = await checkOrigin(out(), 'https://x.test', async (url) => (url === 'https://x.test/assets/a.js' ? new Response('fallback html') : ok(url)))
  assert.deepEqual(r.misses.map((m) => m.path), ['/assets/a.js'])
})
test('drift (other bundle, missing file, unreachable origin) fails', async () => {
  const r = await checkOrigin(out(), 'https://x.test', served({ '/': HTML, '/assets/a.js': 'other' }))
  assert.deepEqual(r.misses.map((m) => m.path), ['/_app/b.css', '/assets/a.js'])
  const down = await checkOrigin(out(), 'https://x.test', async () => { throw new Error('down') })
  assert.equal(down.misses.length, 3)
})
