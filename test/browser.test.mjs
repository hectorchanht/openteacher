// Coverage burn 2026-12-29: the BUILT site in a real browser. Every other page test runs component code
// on the server or against a fake DOM, so nothing proved that a tap on the page reaches its handler, that
// the DOM updates, or that dist/ boots at all. This builds dist into a temp folder, serves it, and taps
// through it with real mouse and key events.
//
// No dependency: headless Chrome is driven over its DevTools socket with Node's own WebSocket.
// Chrome: $CHROME_PATH, or an installed Google Chrome / Chromium (GitHub's ubuntu runner has one). Without
// one these tests are SKIPPED on a laptop and RED on CI. The network is closed: only the local server resolves, the lesson
// file is answered here, and no analytics event leaves the machine.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import config from '../vite.config.js';
import { offline } from '../offline.mjs';
import { STEPS, BOSS, I18N } from '../src/lib/data.js';
import { PATHS, KEY as TB_KEY, UI, hashFor } from '../src/lib/teachback.js';
import { shellFiles, checkOrigin } from '../.github/deploy/live-check.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const KEY = 'openteacher-v1-progress';
const CHROME = [process.env.CHROME_PATH, '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Chromium.app/Contents/MacOS/Chromium',
].find((p) => p && fs.existsSync(p));
const browser = (name, fn, opts = {}) => test(name, { skip: !CHROME && 'no Chrome found: set CHROME_PATH', timeout: 60000, ...opts }, fn);

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png' };
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'openteacher-browser-'));
const DIST = path.join(tmp, 'dist');
let server, ORIGIN, chrome, cdp;

before(async () => {
  // The config names 'dist' to the offline plugin whatever outDir is, so that one plugin is pointed at DIST here:
  // as it stands it would read, and write sw.js into, the checkout's own dist/.
  const plugins = [...config.plugins.flat(9).filter((p) => p.name !== 'dawn-offline'), offline(DIST)];
  await build({ ...config, plugins, root: ROOT, configFile: false, logLevel: 'error', build: { ...config.build, outDir: DIST, emptyOutDir: true } });
  server = createServer((q, r) => {
    let f = path.join(DIST, decodeURIComponent(new URL(q.url, 'http://x').pathname));
    if (f.endsWith('/')) f += 'index.html';
    if (!fs.existsSync(f)) { r.writeHead(404); r.end(); return; }
    r.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' });
    r.end(fs.readFileSync(f));
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  ORIGIN = `http://127.0.0.1:${server.address().port}`;
  if (CHROME) cdp = await launch();
});
after(async () => {
  if (cdp) {
    const gone = new Promise((ok) => chrome.once('exit', ok));
    cdp.send('Browser.close').catch(() => {});
    const slow = setTimeout(() => chrome.kill('SIGKILL'), 5000);
    await gone; clearTimeout(slow); cdp.ws.close();
  } else chrome?.kill('SIGKILL');
  chrome?.stderr.destroy(); // a helper process may still hold it, which would keep this file running
  server?.closeAllConnections(); server?.close();
  fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
});

async function launch() {
  chrome = spawn(CHROME, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${path.join(tmp, 'profile')}`,
    '--no-first-run', '--no-default-browser-check', '--disable-background-networking', '--disable-gpu', '--mute-audio', '--use-mock-keychain',
    ...(process.env.CI ? ['--no-sandbox'] : []), // the runner blocks Chrome's own sandbox
    '--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  const ws = new WebSocket(await new Promise((ok, no) => {
    let err = '';
    const timer = setTimeout(() => no(new Error(`Chrome did not start: ${err}`)), 30000);
    chrome.stderr.on('data', (d) => { err += d; const m = /DevTools listening on (ws:\S+)/.exec(err); if (m) { clearTimeout(timer); ok(m[1]); } });
    chrome.once('error', no);
  }));
  await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
  let id = 0;
  const waiting = new Map(), listeners = new Map();
  ws.onmessage = ({ data }) => {
    const m = JSON.parse(data);
    if (!m.id) { listeners.get(m.sessionId)?.(m); return; }
    const { ok, no } = waiting.get(m.id); waiting.delete(m.id);
    m.error ? no(new Error(m.error.message)) : ok(m.result);
  };
  const send = (method, params = {}, sessionId) => new Promise((ok, no) => { waiting.set(++id, { ok, no }); ws.send(JSON.stringify({ id, method, params, sessionId })); });
  return { ws, send, listeners };
}

const LESSON = (id, on = 'opendefi') => ({ id, url: `${PATHS[on].home}#${id}`, title: { en: `Lesson ${id}`, zh: `課 ${id}` }, label: 'primary', checked: '2026-01-02', sources: [{ url: 'https://example.org/a', title: 'Source' }] });
const LESSONS = { format: PATHS.opendefi.format, lessons: [LESSON('alpha'), LESSON('beta')] };
const META = (...ids) => ({ format: PATHS.openmetaphysics.format, lessons: ids.map((id) => LESSON(id, 'openmetaphysics')) });
const both = (...ids) => (url) => (url === PATHS.openmetaphysics.url ? META(...ids) : LESSONS);

// One tab with its own empty storage. `lessons(url)` answers a path's lesson file (null = connection refused).
async function open(t, url, { width = 390, saved, reduced = false, lessons = () => LESSONS } = {}) {
  const { browserContextId } = await cdp.send('Target.createBrowserContext');
  t.after(() => cdp.send('Target.disposeBrowserContext', { browserContextId }));
  const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank', browserContextId });
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
  const send = (m, p) => cdp.send(m, p, sessionId);
  const errors = [], asked = [];
  cdp.listeners.set(sessionId, ({ method, params }) => {
    if (method === 'Runtime.exceptionThrown') errors.push(params.exceptionDetails.exception?.description || params.exceptionDetails.text);
    if (method !== 'Fetch.requestPaused') return;
    asked.push(params.request.url);
    const file = lessons(params.request.url);
    const { requestId } = params;
    (file ? send('Fetch.fulfillRequest', { requestId, responseCode: 200, body: Buffer.from(JSON.stringify(file)).toString('base64'),
      responseHeaders: [{ name: 'access-control-allow-origin', value: '*' }, { name: 'content-type', value: 'application/json' }] })
      : send('Fetch.failRequest', { requestId, errorReason: 'ConnectionRefused' })).catch(() => {}); // the tab may be gone
  });
  await send('Runtime.enable'); await send('Page.enable');
  await send('Fetch.enable', { patterns: Object.values(PATHS).map((x) => ({ urlPattern: `${x.home}*` })) });
  await send('Emulation.setDeviceMetricsOverride', { width, height: 800, deviceScaleFactor: 1, mobile: false });
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: reduced ? 'reduce' : 'no-preference' }] });
  if (saved) await send('Page.addScriptToEvaluateOnNewDocument', { source: `if (!localStorage.getItem('${KEY}')) localStorage.setItem('${KEY}', ${JSON.stringify(JSON.stringify(saved))})` });
  const js = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(`${expression}\n${r.exceptionDetails.exception?.description}`);
    return r.result.value;
  };
  const until = async (expression, what = expression) => {
    for (const end = Date.now() + 15000; ;) {
      let why = '';
      // "Cannot read properties of" = the element is not there yet; "context" = the page is being replaced.
      const v = await js(expression).catch((e) => { if (/context|navigat|Cannot read prop/i.test(e.message)) { why = e.message; return null; } throw e; });
      if (v) return v;
      if (Date.now() > end) assert.fail(`never became true: ${what}\n${why}\npage errors: ${errors.join('\n') || 'none'}`);
      await new Promise((r) => setTimeout(r, 30));
    }
  };
  // A real tap: waits until the element stands still and is what a finger would hit at its middle.
  const tap = async (find, what = find) => {
    const at = await until(`(async () => {
      const el = ${find}; if (!el || el.disabled) return null;
      el.scrollIntoView({ block: 'center', behavior: 'instant' });
      const box = () => el.getClientRects()[0]; // the first line of a link that wraps
      const a = box(); await new Promise((r) => setTimeout(r, 60)); const b = box();
      if (a.x !== b.x || a.y !== b.y) return null;
      const x = b.x + b.width / 2, y = b.y + b.height / 2;
      return el.contains(document.elementFromPoint(x, y)) ? { x, y } : null;
    })()`, `tappable: ${what}`);
    for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, ...at, button: 'left', clickCount: 1 });
  };
  const type = (text) => send('Input.insertText', { text });
  // Types only once the field has the focus: a page still scrolling to a linked lesson can move it from under the tap.
  const write = async (find, text) => {
    for (let n = 0; n < 5; n++) {
      await tap(find);
      if (await js(`document.activeElement === ${find}`)) return type(text);
    }
    assert.fail(`never got the focus: ${find}`);
  };
  const goto = async (u) => { await send('Page.navigate', { url: ORIGIN + u }); };
  await goto(url);
  return { js, until, tap, write, send, goto, errors, asked, saved: (k = KEY) => js(`JSON.parse(localStorage.getItem('${k}'))`) };
}

const S = (s) => JSON.stringify(s);
const byText = (sel, text) => `[...document.querySelectorAll(${S(sel)})].find((e) => e.textContent.trim() === ${S(text)})`;
const option = (box, text) => `[...document.querySelectorAll(${S(`${box} .opt`)})].find((e) => e.querySelector('.opt-text').textContent === ${S(text)})`;
const step = (i) => `document.querySelectorAll('article.step')[${i}]`;
const stepOption = (i, oi) => `[...${step(i)}.querySelectorAll('.opt')].find((e) => e.querySelector('.opt-text').textContent === ${S(STEPS[i].opts[oi].en)})`;
const ALL = STEPS.map(() => true), NONE = STEPS.map(() => false);
const wrongOf = (q) => q.opts.findIndex((_, i) => i !== q.ans);

async function playBoss(p, right) {
  for (let n = 1; n <= 3; n++) {
    await p.until(`document.querySelector('.bossbody .check-label')?.textContent === ${S(I18N.en.qOf(n, 3))}`);
    // The old question flies out beside the new one, so read the one whose options are live.
    const text = await p.until(`[...document.querySelectorAll('.bossq')].find((e) => e.parentElement.querySelector('.opt:not(:disabled)'))?.textContent`);
    const q = BOSS.find((b) => b.q.en === text);
    await p.tap(option('.bossbody', q.opts[right(n) ? q.ans : wrongOf(q)].en), `boss question ${n}`);
  }
}

test('on CI a missing Chrome is red: the deploy gate must not lose these tests in silence', { skip: !process.env.CI && 'CI only' }, () => {
  assert.ok(CHROME, 'no Chrome on this runner: install one or set CHROME_PATH');
});

test('build: both pages, the canon DB and every file they load are in dist, with no source path left', () => {
  for (const f of ['index.html', 'canon/index.html', 'canon/canon.json', '_headers', 'robots.txt', 'sitemap.xml', 'og.png']) assert.ok(fs.existsSync(path.join(DIST, f)), f);
  for (const page of ['index.html', 'canon/index.html']) {
    const html = fs.readFileSync(path.join(DIST, page), 'utf8');
    assert.doesNotMatch(html, /src="\/src\//, page);
    const files = shellFiles(html);
    for (const ext of ['.js', '.css']) assert.ok(files.some((f) => f.startsWith('/assets/') && f.endsWith(ext)), `${page} loads a built ${ext}`);
    for (const f of files.filter((x) => x !== '/')) assert.ok(fs.existsSync(path.join(DIST, f)), `${page} → ${f}`);
  }
});

// The service worker saves exactly this list; a file it misses, or one that is not there, is a page that does not open offline.
test('offline list: every file of the real build is on it, and every address on it answers with that file', async () => {
  const list = JSON.parse(/DAWN_OFFLINE = (\[[\s\S]*?\]);/.exec(fs.readFileSync(path.join(DIST, 'sw.js'), 'utf8'))[1]);
  const own = list.filter((u) => u.startsWith('/')), shared = list.filter((u) => !u.startsWith('/'));
  for (const u of own) {
    const r = await fetch(ORIGIN + u);
    assert.equal(r.status, 200, u);
    if (/\.(js|css|json)$/.test(u)) assert.doesNotMatch(r.headers.get('content-type'), /html/, u);
  }
  for (const u of ['/', '/canon/', '/canon/canon.json']) assert.ok(own.includes(u), u);
  for (const page of ['index.html', 'canon/index.html']) {
    const html = fs.readFileSync(path.join(DIST, page), 'utf8');
    for (const f of shellFiles(html)) assert.ok(own.includes(f), `${page} → ${f}`);
    for (const [, u] of html.matchAll(/<script[^>]* src="(https:[^"]+)"/g)) assert.ok(shared.includes(u), `${page} → ${u}`);
  }
  for (const f of fs.readdirSync(path.join(DIST, 'assets'))) assert.ok(own.includes(`/assets/${f}`), f);
});

test('deploy live check compares the real bundle, not only the HTML shell', async () => {
  const seen = [];
  const r = await checkOrigin(DIST, ORIGIN, (u, o) => { seen.push(new URL(u).pathname); return fetch(u, o); });
  assert.deepEqual(r.misses, []);
  const main = seen.find((p) => /^\/assets\/main-.*\.js$/.test(p));
  assert.ok(main, `app bundle checked, got ${seen}`);
  const stale = await checkOrigin(DIST, ORIGIN, (u, o) => (u.endsWith(main) ? Promise.resolve(new Response('old build')) : fetch(u, o)));
  assert.deepEqual(stale.misses.map((m) => m.path), [main]);
});

browser('learner page: the app replaces the static shell, one card per step, no page error', async (t) => {
  const p = await open(t, '/');
  await p.until(`document.querySelectorAll('article.step').length === ${STEPS.length}`);
  assert.equal(await p.js(`document.getElementById('static-shell')`), null);
  assert.equal(await p.js(`document.querySelectorAll('article.step .opt').length`), STEPS.reduce((n, s) => n + s.opts.length, 0));
  assert.equal(await p.js(`document.querySelector('.bossbody').textContent.trim()`), I18N.en.bossLocked);
  assert.deepEqual(p.asked, [], 'no lesson file is fetched before the learner asks');
  assert.deepEqual(p.errors, []);
});

browser('a whole path by tapping: hint on a miss, six steps lit, boss failed, retried and cleared, all kept after a reload', async (t) => {
  const p = await open(t, '/');
  await p.tap(stepOption(0, wrongOf(STEPS[0])), 'a wrong answer');
  await p.until(`${step(0)}.querySelector('[role=status]')?.textContent.includes(${S(STEPS[0].hint.en)})`, 'the hint shows');
  assert.equal(await p.js(`${stepOption(0, wrongOf(STEPS[0]))}.disabled`), true, 'a missed option cannot be tapped again');
  assert.equal(await p.saved(), null, 'a miss saves nothing');
  for (const [i, s] of STEPS.entries()) {
    await p.tap(stepOption(i, s.ans), `step ${i + 1}`);
    await p.until(`${step(i)}.classList.contains('done') && ${step(i)}.textContent.includes(${S(s.good.en)})`, `step ${i + 1} is done`);
    assert.deepEqual((await p.saved()).steps, STEPS.map((_, k) => k <= i));
  }
  assert.equal(await p.js(`document.querySelectorAll('.map .node.done').length`), STEPS.length);
  await p.tap(byText('.bossbody button', I18N.en.bossStart), 'start the boss');
  await playBoss(p, (n) => n !== 2);
  await p.until(`document.querySelector('.bossbody').textContent.includes(${S(I18N.en.bossScore(2).trim())})`, 'the score of the failed run');
  assert.equal((await p.saved()).boss, false);
  await p.tap(byText('.bossbody button', I18N.en.bossRetry), 'retry the boss');
  await playBoss(p, () => true);
  await p.until(`document.querySelector('.bossbody').textContent.includes(${S(I18N.en.bossPass)})`, 'the boss is cleared');
  assert.deepEqual(await p.saved(), { steps: ALL, boss: true, lang: 'en' });
  await p.goto('/?again');
  await p.until(`location.search === '?again' && document.querySelectorAll('.map .node.done').length === ${STEPS.length + 1}`, 'steps and boss still lit after a reload');
  assert.deepEqual(p.errors, []);
});

browser('language: a tap changes the copy and <html lang>, and is kept', async (t) => {
  const p = await open(t, '/');
  await p.tap(byText('.lang-switch button', '繁中'));
  await p.until(`${step(0)}?.querySelector('h3').textContent === ${S(STEPS[0].t.zh)}`);
  assert.equal(await p.js('document.documentElement.lang'), 'zh-Hant');
  assert.equal((await p.saved()).lang, 'zh');
  assert.deepEqual(p.errors, []);
});

browser('"Reset my progress" shuts the boss and unlights the map', async (t) => {
  const p = await open(t, '/', { saved: { steps: ALL, boss: true, lang: 'en' } });
  await p.tap(byText('button', I18N.en.reset));
  await p.until(`document.querySelectorAll('.map .node.done').length === 0`);
  assert.equal(await p.js(`document.querySelector('.bossbody').textContent.includes(${S(I18N.en.bossLocked)})`), true);
  assert.deepEqual(await p.saved(), { steps: NONE, boss: false, lang: 'en' });
  assert.deepEqual(p.errors, []);
});

// Bug 13 of coverage-2026-12-21.md, seen there at handler level only; this is it in a browser.
browser('"Reset my progress" also clears the answers shown on the step cards', async (t) => {
  const p = await open(t, '/');
  await p.tap(stepOption(0, STEPS[0].ans));
  await p.until(`${step(0)}.classList.contains('done')`);
  await p.tap(byText('button', I18N.en.reset));
  await p.until(`!${step(0)}.classList.contains('done')`);
  assert.equal(await p.js(`${step(0)}.querySelectorAll('.feedback, .picked-good').length`), 0);
}, { todo: 'BUG: src/App.svelte reset() clears the store but not StepCard\'s own state, so "Not yet" stands beside the old answer and its praise until a reload' });

browser('gate and progress line: drawn open for a cleared boss, at once under reduced motion', async (t) => {
  const p = await open(t, '/', { saved: { steps: ALL, boss: true, lang: 'en' }, reduced: true });
  await p.until(`document.querySelector('.door.left')`);
  const box = (s) => p.js(`(() => { const r = document.querySelector('${s}').getBoundingClientRect(); return { left: r.left, right: r.right, width: r.width }; })()`);
  const frame = await box('.gate-frame'), left = await box('.door.left'), right = await box('.door.right');
  assert.ok(left.right <= frame.left + 2 && right.left >= frame.right - 2, `doors are off the frame: ${S({ frame, left, right })}`);
  assert.equal(await p.js(`[...document.querySelectorAll('.link-fill')].every((e) => e.style.width === '100%')`), true);
});

browser('teach-back link: opens and focuses its lesson; typed words and a claim are kept after a reload', async (t) => {
  const p = await open(t, `/${hashFor('opendefi', 'beta')}`);
  await p.until(`document.activeElement?.closest('#tb-beta') && document.activeElement.getAttribute('aria-expanded') === 'true'`, 'the linked lesson is open and focused');
  assert.equal(await p.js(`document.getElementById('tb-body-alpha').hidden`), true);
  await p.write(`document.querySelector('#tb-beta textarea')`, 'in my own words');
  await p.tap(byText('#tb-beta button', UI.en.claim));
  await p.until(`document.querySelector('.tb-count').textContent === ${S(UI.en.count(1, 2))}`);
  assert.deepEqual((await p.saved(TB_KEY)).paths.opendefi, { beta: { words: 'in my own words', claimed: true } });
  await p.goto(`/?again${hashFor('opendefi', 'beta')}`);
  await p.until(`location.search === '?again' && document.querySelector('#tb-beta textarea')?.value === 'in my own words' && document.querySelector('#tb-beta .tb-mark')`, 'words and claim are back');
  assert.deepEqual(p.errors, []);
});

browser('teach-back offline: an alert with a way out, and Try again recovers', async (t) => {
  let up = false;
  const p = await open(t, '/', { lessons: () => (up ? LESSONS : null) });
  await p.tap(byText('.teachback button', UI.en.open(PATHS.opendefi.name)));
  await p.until(`document.querySelector('.tb-error[role=alert]')?.textContent.includes(${S(UI.en.unreachable(PATHS.opendefi.name))})`);
  assert.equal(await p.js(`document.querySelector('.tb-error a').href`), PATHS.opendefi.home);
  up = true;
  await p.tap(byText('.tb-error button', UI.en.retry));
  await p.until(`document.querySelectorAll('.tb-item .tb-row').length === 2 && !document.querySelector('.tb-error')`);
  await p.tap(`document.querySelector('#tb-alpha .tb-row')`);
  await p.until(`!document.getElementById('tb-body-alpha').hidden && location.hash === ${S(hashFor('opendefi', 'alpha'))}`);
  assert.deepEqual(p.errors, []);
});

browser('reset: the claims of both teach-back paths go, the words in both stay', async (t) => {
  const p = await open(t, '/', { lessons: both('gamma') });
  for (const [id, lesson] of [['opendefi', 'alpha'], ['openmetaphysics', 'gamma']]) {
    await p.tap(byText(`#teachback-${id} button`, UI.en.open(PATHS[id].name)));
    await p.tap(`document.querySelector('#tb-${lesson} .tb-row')`);
    await p.write(`document.querySelector('#tb-${lesson} textarea')`, `words on ${lesson}`);
    await p.tap(byText(`#tb-${lesson} button`, UI.en.claim));
    await p.until(`document.querySelector('#tb-${lesson} .tb-mark')`);
  }
  const want = (claimed) => ({ opendefi: { alpha: { words: 'words on alpha', claimed } }, openmetaphysics: { gamma: { words: 'words on gamma', claimed } } });
  assert.deepEqual((await p.saved(TB_KEY)).paths, want(true), 'the second path did not erase the first');
  await p.tap(byText('button', I18N.en.reset));
  await p.until(`!document.querySelector('.tb-mark')`);
  assert.deepEqual((await p.saved(TB_KEY)).paths, want(false));
  assert.deepEqual(p.errors, []);
});

browser('teach-back: a link opens the lesson of its own path when the other path has a lesson with the same id', async (t) => {
  const p = await open(t, '/', { lessons: both('alpha') });
  await p.tap(byText('#teachback-opendefi button', UI.en.open(PATHS.opendefi.name)));
  await p.until(`document.querySelector('#teachback-opendefi .tb-row')`);
  await p.js(`void (location.hash = ${S(hashFor('openmetaphysics', 'alpha'))})`);
  await p.until(`document.activeElement?.matches('.tb-row')`, 'a lesson row has the focus');
  assert.equal(await p.js(`document.activeElement.closest('section').id`), 'teachback-openmetaphysics');
}, { todo: 'BUG: TeachBackCard.svelte ids are tb-<lesson id> without the path, so two paths that share a lesson id put the id on the page twice and TeachBack.svelte follow() goes to the first. No shared id in the live files on 2027-01-01' });

browser('theme: dark first; a tap turns the page cream, and the choice holds after a reload and on the Canon page', async (t) => {
  const p = await open(t, '/');
  const paper = () => p.js(`getComputedStyle(document.documentElement).backgroundColor`);
  const theme = (v) => `document.documentElement.dataset.theme === '${v}' && document.querySelector('.theme-switch svg')`;
  await p.until(theme('dark'));
  const dark = await paper();
  await p.tap(`document.querySelector('.theme-switch')`);
  await p.until(theme('light'));
  const light = await paper();
  assert.notEqual(light, dark, 'the page itself changes colour, not only the attribute');
  assert.equal(await p.js(`document.querySelector('.theme-switch').getAttribute('aria-label')`), I18N.en.toDark);
  for (const url of ['/?again', '/canon/']) {
    await p.goto(url);
    await p.until(`location.pathname + location.search === '${url}' && ${theme('light')}`, `${url} is light`);
    assert.equal(await paper(), light, url);
  }
  await p.tap(`document.querySelector('.theme-switch')`);
  await p.until(theme('dark'), 'the Canon page switches too');
  assert.equal(await paper(), dark);
  assert.deepEqual(p.errors, []);
});

for (const [name, url, ready] of [
  ['learner page', `/${hashFor('opendefi', 'alpha')}`, `document.querySelector('#tb-alpha .tb-body:not([hidden])')`],
  ['Canon Explorer', '/canon/', `document.querySelector('#main .card')`],
]) browser(`${name}: a screen reader has a name for every control and picture`, async (t) => {
  const p = await open(t, url);
  await p.until(ready);
  const { nodes } = await p.send('Accessibility.getFullAXTree');
  const controls = nodes.filter((n) => !n.ignored && /^(button|link|textbox|searchbox|combobox|checkbox|spinbutton|image|Date)$/.test(n.role?.value));
  assert.ok(controls.length > 10, `controls found: ${controls.length}`);
  assert.deepEqual(controls.filter((n) => !n.name?.value?.trim()).map((n) => `${n.role.value} ${JSON.stringify(n.properties)}`), []);
});

browser('Canon Explorer: boots from the built DB; search, facet, tab, record and Reset work by hand', async (t) => {
  const DB = JSON.parse(fs.readFileSync(path.join(DIST, 'canon/canon.json'), 'utf8'));
  const p = await open(t, '/canon/', { width: 1200 });
  const shown = `Number(document.querySelector('#stats strong')?.textContent)`;
  await p.until(`${shown} === ${DB.tables.cards.length}`);
  const hall = DB.tables.cards[0].hall, inHall = DB.tables.cards.filter((c) => c.hall === hall).length;
  await p.tap(`document.querySelector('input[data-facet=hall][value=${S(hall)}]')`);
  await p.until(`${shown} === ${inHall}`, 'the hall facet filters');
  await p.tap(`document.querySelector('[data-view=table]')`);
  await p.until(`document.querySelectorAll('table.raw tbody tr').length === ${inHall}`);
  await p.tap(`document.querySelector('table.raw tbody a')`);
  await p.until(`document.querySelector('article.record h1')`);
  await p.write(`document.getElementById('q')`, 'zzzz-no-such-card');
  await p.until(`${shown} === 0 && !document.querySelector('article.record')`, 'a search leaves the record');
  await p.tap(`document.getElementById('reset')`);
  await p.until(`${shown} === ${DB.tables.cards.length}`);
  assert.deepEqual(p.errors, []);
});

for (const [name, url, ready] of [
  ['learner page', `/${hashFor('opendefi', 'alpha')}`, `document.querySelector('#tb-alpha .tb-body:not([hidden])')`],
  ['Canon Explorer', '/canon/', `document.querySelector('#main .card')`],
]) browser(`${name} fits a 320 px phone: no sideways scroll`, async (t) => {
  const p = await open(t, url, { width: 320 });
  await p.until(ready);
  const wide = await p.js(`document.documentElement.scrollWidth`);
  assert.ok(wide <= 320, `page is ${wide}px wide; widest: ${await p.js(`[...document.querySelectorAll('body *')].filter((e) => e.getBoundingClientRect().right > 321).slice(0, 5).map((e) => e.tagName + '.' + e.className).join(', ')`)}`);
});
