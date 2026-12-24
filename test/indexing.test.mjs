import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
test('indexing files point at the canonical OpenTeacher URLs', () => {
  const robots = read('public/robots.txt');
  assert.match(robots, /^User-agent: \*$/m);
  assert.match(robots, /^Allow: \/$/m);
  assert.ok(robots.includes('Sitemap: https://openteacher.dawnstudio.app/sitemap.xml'));
  const sitemap = read('public/sitemap.xml');
  assert.ok(sitemap.includes('<loc>https://openteacher.dawnstudio.app/</loc>'));
  assert.ok(sitemap.includes('<loc>https://openteacher.dawnstudio.app/canon/</loc>'));
});
test('static shell and complete link card are in the first HTML', () => {
  const html = read('index.html');
  assert.ok(html.includes('id="static-shell"'));
  assert.match(html, /<h1>OpenTeacher/);
  assert.match(html, /<noscript>/);
  assert.ok(html.includes('<link rel="canonical" href="https://openteacher.dawnstudio.app/">'));
  for (const key of ['og:title','og:description','og:type','og:url','og:site_name','og:image','og:image:width','og:image:height','og:image:alt','twitter:card','twitter:title','twitter:description','twitter:image','twitter:image:alt'])
    assert.ok(html.includes(key), key);
  assert.match(read('src/main.js'), /replaceChildren\(\)/);
});
