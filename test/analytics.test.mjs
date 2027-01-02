// Coverage burn 2026-12-21: the Dawn Analytics script inlined in index.html runs on every visit and
// had no test in this repo. The module's own suite lives in dawn-analytics; these pin what THIS page
// ships: its product slug, and the privacy promises (anonymous, opt-out, scrubbed) of the inlined copy.
// The script runs in a vm with a fake window: nothing is ever sent.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const HTML = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const scripts = [...HTML.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]).filter((s) => s.includes('window.DA'));

function visit({ storage = {}, dnt = null, blocked = false } = {}) {
  const ls = new Map(Object.entries(storage)), on = {}, sent = [];
  const deny = () => { throw new Error('denied'); };
  const w = {
    localStorage: blocked ? { getItem: deny, setItem: deny, removeItem: deny }
      : { getItem: (k) => ls.get(k) ?? null, setItem: (k, v) => ls.set(k, String(v)), removeItem: (k) => ls.delete(k) },
    navigator: { doNotTrack: dnt }, innerWidth: 390, crypto: globalThis.crypto, URL,
    location: { href: 'https://openteacher.dawnstudio.app/?token=secret', origin: 'https://openteacher.dawnstudio.app', pathname: '/' },
    document: { documentElement: { lang: 'en' }, addEventListener() {} },
    addEventListener: (t, fn) => { on[t] = fn; }, setInterval: () => 1, clearInterval() {},
    fetch: async (url, o) => { sent.push(...JSON.parse(o.body).batch); },
  };
  w.window = w;
  vm.runInNewContext(scripts[0], w);
  return { DA: w.DA, ls, on, events: () => { w.DA.flush(); return sent; } };
}

test('one analytics script; a visit sends session_start + pageview for product "openteacher"', () => {
  assert.equal(scripts.length, 1);
  const ev = visit().events();
  assert.deepEqual(ev.map((e) => e.event), ['session_start', 'pageview']);
  for (const e of ev) {
    assert.equal(e.properties.game, 'openteacher');
    assert.equal(e.properties.product_type, 'app');
    assert.equal(e.properties.$ip, '0.0.0.0');
    assert.equal(e.properties.$geoip_disable, true);
    assert.equal(e.properties.$process_person_profile, false);
  }
  assert.ok(!JSON.stringify(ev).includes('secret'), 'URL query never leaves the page');
});

test('Do-Not-Track and a saved opt-out send nothing and store no ID', () => {
  for (const o of [{ dnt: '1' }, { storage: { 'dawn-analytics-off': '1' } }]) {
    const v = visit(o);
    v.DA.track('x');
    v.on.error?.({ message: 'boom' });
    assert.deepEqual(v.events(), []);
    assert.equal(v.ls.has('dawn-anon-id'), false);
  }
});

test('opting out mid-visit stops collection and deletes the ID', () => {
  const v = visit();
  v.DA.setOptOut(true);
  const before = v.events().length;
  v.DA.track('after');
  assert.equal(v.events().length, before);
  assert.equal(v.ls.has('dawn-anon-id'), false);
  assert.equal(v.ls.get('dawn-analytics-off'), '1');
});

test('blocked storage never throws, so the page still loads', () => {
  assert.doesNotThrow(() => visit({ blocked: true }).events());
});

test('errors: scrubbed, de-duplicated, at most five; $-props from callers are dropped', () => {
  const v = visit();
  const boom = (message) => v.on.error({ message, filename: 'https://openteacher.dawnstudio.app/a.js?k=1', lineno: 1, colno: 1 });
  boom('bad "my secret" from a@b.com 1234567');
  boom('bad "my secret" from a@b.com 1234567');
  for (const w of ['one', 'two', 'three', 'four', 'five', 'six']) boom(w);
  v.DA.track('x', { $set: { email: 'a@b.com' }, ok: 1 });
  const ev = v.events(), errs = ev.filter((e) => e.event === 'error');
  assert.equal(errs.length, 5);
  assert.equal(errs[0].properties.message, 'bad "..." from [email] #');
  assert.equal(errs[0].properties.source, '/a.js');
  const x = ev.find((e) => e.event === 'x').properties;
  assert.equal(x.ok, 1);
  assert.ok(!('$set' in x));
});
