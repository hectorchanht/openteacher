// T43 (conv-742): both pages ship a dark and a cream light theme, dark first, a saved choice wins,
// and text is at least 4.5:1 in both. Reads the real CSS and runs the real head script.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { themeInitScript } from '@dawn-studio/theme';
import config from '../vite.config.js';
import { THEME, themeSwitch } from '../src/lib/theme.js';

const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const scope = read('src/astryx-scope.css');
const vars = new Map([...scope.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));

function value(name, theme) {
  let v = vars.get(name);
  assert.ok(v, `${name} is defined`);
  for (let m; (m = /^var\((--[\w-]+)\)$/.exec(v)); ) v = vars.get(m[1]);
  const pair = /^light-dark\((#\w{6}), (#\w{6})\)$/.exec(v);
  return pair ? pair[theme === 'light' ? 1 : 2] : v;
}
const lum = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
  .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  .reduce((n, c, i) => n + c * [0.2126, 0.7152, 0.0722][i], 0);
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

const SURFACES = ['--canvas', '--panel', '--panel2'];
const TEXT = {
  '--text': [...SURFACES, '--boss-top', '--sel-bg', '--good-bg', '--bad-bg'],
  '--text-soft': [...SURFACES, '--boss-top'],
  '--muted': [...SURFACES, '--boss-top'],
  '--accent-soft': [...SURFACES, '--boss-top'],
  '--good': [...SURFACES, '--good-bg'],
  '--color-text-error': SURFACES,
  '--on-accent': ['--accent'],
  '--color-on-success': ['--good']
};

for (const theme of ['dark', 'light']) {
  test(`${theme}: every text colour is at least 4.5:1 on the surfaces it sits on`, () => {
    for (const [fg, bgs] of Object.entries(TEXT)) for (const bg of bgs) {
      const r = ratio(value(fg, theme), value(bg, theme));
      assert.ok(r >= 4.5, `${fg} on ${bg} is ${r.toFixed(2)}:1`);
    }
  });
}

test('light is cream, never pure white; the browser bar matches the page', () => {
  for (const s of SURFACES) {
    assert.ok(lum(value(s, 'light')) > 0.7 && value(s, 'light') !== '#ffffff', s);
    assert.ok(lum(value(s, 'dark')) < 0.05, s);
  }
  for (const t of ['dark', 'light']) assert.equal(THEME.colors[t], value('--canvas', t));
});

test('no stylesheet paints a hard-coded colour outside the gate scene', () => {
  for (const f of ['src/app.css', 'src/canon/explorer.css', 'src/theme-switch.css']) {
    const left = read(f).split('}').filter((r) => /#[0-9a-f]{3,8}\b/i.test(r.split('{').at(-1)) && !/\.(gate|door)/.test(r));
    assert.deepEqual(left, [], f);
  }
});

const button = () => ({ attrs: {}, setAttribute(k, v) { this.attrs[k] = v; }, getAttribute(k) { return this.attrs[k]; },
  addEventListener(k, f) { this[k] = f; }, removeEventListener() {} });
function page(saved) {
  const store = new Map(saved ? [['dawn-theme', saved]] : []), meta = {}, on = {};
  const root = { attrs: {}, style: {}, setAttribute(k, v) { this.attrs[k] = v; }, getAttribute(k) { return this.attrs[k] ?? null; } };
  const document = { documentElement: root, querySelector: (s) => (s.includes('theme-color') ? { setAttribute: (_, v) => (meta.color = v) } : null) };
  const localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
  return { root, meta, store, on, document, localStorage, window: { localStorage, addEventListener: (k, f) => (on[k] = f), removeEventListener() {} } };
}

test('the build puts the theme script in every page: dark first, a saved choice wins', () => {
  const tags = config.plugins.flat(9).find((p) => p.name === 'theme-script').transformIndexHtml();
  assert.equal(tags[0].children, themeInitScript(THEME));
  assert.equal(tags[0].injectTo, 'head', 'after the theme-color meta it sets');
  for (const [saved, want] of [[null, 'dark'], ['light', 'light'], ['dark', 'dark'], ['nonsense', 'dark']]) {
    const p = page(saved);
    vm.runInNewContext(tags[0].children, p);
    assert.equal(p.root.attrs['data-theme'], want, `saved: ${saved}`);
    assert.equal(p.root.style.colorScheme, want);
    assert.equal(p.meta.color, THEME.colors[want]);
  }
});

test('the switch flips, saves, names the theme it opens, and follows another tab', (t) => {
  const p = page();
  Object.assign(globalThis, { document: p.document, window: p.window });
  t.after(() => { delete globalThis.document; delete globalThis.window; });
  const b = button(), seen = [];
  themeSwitch(b, { label: { dark: 'to dark', light: 'to light' }, onchange: (v) => seen.push(v) });
  assert.equal(b.attrs['aria-label'], 'to light');
  b.click();
  assert.equal(p.root.attrs['data-theme'], 'light');
  assert.equal(p.store.get('dawn-theme'), 'light');
  assert.equal(b.attrs['aria-label'], 'to dark');
  p.on.storage({ key: 'dawn-theme', newValue: 'dark' });
  assert.equal(p.root.attrs['data-theme'], 'dark');
  assert.deepEqual(seen, ['light', 'dark']);
});

test('both pages carry the switch', () => {
  assert.match(read('src/App.svelte'), /class="theme-switch" use:themeSwitch/);
  assert.match(read('canon/index.html'), /id="theme" type="button" class="theme-switch"/);
});
