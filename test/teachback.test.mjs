// Seam tests: the teach-back path that reads another Dawn product's lessons live.
// Run: npm test. `TEACHBACK_LIVE=1 node --test test/teachback.test.mjs` also reads the real files with the same
// reader the page uses (.github/workflows/teachback-contract.yml runs that daily, red on drift).
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import {
  PATHS, KEY, UI, readLessons, loadLessons, parseHash, hashFor, parseSaved, openProgress, labelText, groupLessons, lessonLabels,
} from '../src/lib/teachback.js';

const P = PATHS.opendefi;
const file = () => ({
  format: P.format,
  note: 'unknown top-level field',
  lessons: [
    { id: 'alpha', url: P.home + '#alpha', title: { en: 'Alpha <b>', zh: '甲' }, label: 'primary', checked: '2026-01-02',
      sources: [{ url: 'https://example.org/a', title: 'Source A' }], dawnsci: null, points: ['unknown field'] },
    { id: 'beta-2', url: P.home + '#beta-2', title: { en: 'Beta', zh: '乙' }, label: 'secondary', checked: '2026-01-03',
      sources: [{ url: 'https://example.org/b', title: 'Source B' }] },
  ],
});
const M = PATHS.openmetaphysics;
const halls = () => ({
  format: M.format,
  lessons: ['one-a', 'one-b', 'two-a'].map((id) => ({
    id, url: `${M.home}${id.replace('-', '#')}`, group: { en: `Hall ${id.split('-')[0]}`, zh: `殿 ${id.split('-')[0]}` }, title: { en: `T ${id}`, zh: `題 ${id}` },
    label: 'open', labels: [{ id: 'agreed', en: 'Widely agreed', zh: '普遍共識', claims: 2 }, { id: 'open', en: 'Open question', zh: '未有定論', claims: 1 }],
    checked: '2026-12-31', sources: [{ url: 'https://example.org/s', title: 'Source', title_zh: '出處' }],
  })),
});
const memory = (init = {}) => {
  const m = new Map(Object.entries(init));
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), m };
};

test('reader: takes a v1 file in order and ignores fields it does not need', () => {
  const r = readLessons(file(), P);
  assert.equal(r.error, undefined);
  assert.deepEqual(r.lessons.map((l) => l.id), ['alpha', 'beta-2']);
  assert.deepEqual(Object.keys(r.lessons[0]).sort(), ['checked', 'group', 'id', 'label', 'labels', 'sources', 'title', 'url']);
});

test('reader: every contract field that goes missing or changes shape refuses the whole file', () => {
  const breaks = {
    'other format': (f) => { f.format = 'opendefi.lessons/v2'; },
    'no lessons': (f) => { f.lessons = []; },
    'id missing': (f) => { delete f.lessons[1].id; },
    'id unsafe': (f) => { f.lessons[1].id = 'a b"'; },
    'id twice': (f) => { f.lessons[1].id = 'alpha'; },
    'url elsewhere': (f) => { f.lessons[1].url = 'https://opendefi.dawnstudio.app.evil.example/'; },
    'title.en': (f) => { delete f.lessons[1].title.en; },
    'title.zh': (f) => { f.lessons[1].title.zh = ''; },
    label: (f) => { delete f.lessons[1].label; },
    checked: (f) => { f.lessons[1].checked = 'last week'; },
    'no sources': (f) => { f.lessons[1].sources = []; },
    'source title': (f) => { delete f.lessons[1].sources[0].title; },
    'source url': (f) => { f.lessons[1].sources[0].url = 'javascript:alert(1)'; },
  };
  for (const [name, fn] of Object.entries(breaks)) {
    const f = file(); fn(f);
    const r = readLessons(f, P);
    assert.equal(r.error, 'format', name);
    assert.equal(r.lessons, undefined, `${name}: nothing half-read`);
  }
  for (const f of [null, [], 'x', {}]) assert.equal(readLessons(f, P).error, 'format');
});

test('reader: the second path goes through the same reader, with its groups, labels and source names', () => {
  const { lessons } = readLessons(halls(), M);
  assert.deepEqual(groupLessons(lessons).map((g) => [g.group.en, g.lessons.map((l) => l.id)]), [['Hall one', ['one-a', 'one-b']], ['Hall two', ['two-a']]]);
  assert.equal(lessonLabels(lessons[0], 'en'), 'Widely agreed, Open question', 'an open question is never hidden behind one label');
  assert.equal(lessonLabels(lessons[0], 'zh'), '普遍共識、未有定論');
  assert.deepEqual(lessons[0].sources[0].title, { en: 'Source', zh: '出處' });
  assert.equal(readLessons(halls(), P).error, 'format', 'one path never reads the other\'s file');
  const plain = readLessons(file(), P).lessons;
  assert.deepEqual(groupLessons(plain).map((g) => [g.group, g.lessons.length]), [[null, 2]], 'a file without groups is one list');
  assert.equal(lessonLabels(plain[0], 'en'), 'Primary source');
  for (const fn of [(l) => { delete l.group.zh; }, (l) => { l.labels = []; }, (l) => { delete l.labels[1].en; }]) {
    const f = halls(); fn(f.lessons[1]);
    assert.equal(readLessons(f, M).error, 'format', String(fn));
  }
});

test('progress: two paths on one page do not erase each other, nor does a reset from either', () => {
  const ls = memory();
  const a = openProgress(ls), b = openProgress(ls);
  a.set('opendefi', 'alpha', { words: 'long explanation', claimed: true });
  b.set('openmetaphysics', 'one-a', { words: 'shadows', claimed: true });
  a.set('opendefi', 'beta-2', { claimed: true });
  assert.deepEqual(openProgress(ls).entry('opendefi', 'alpha'), { claimed: true, words: 'long explanation' });
  assert.deepEqual(openProgress(ls).entry('openmetaphysics', 'one-a'), { claimed: true, words: 'shadows' });
  a.dropClaims();
  assert.deepEqual(openProgress(ls).entry('openmetaphysics', 'one-a'), { claimed: false, words: 'shadows' });
});

test('load: reads the live URL; network failure, HTTP error and non-JSON each say so', async () => {
  let asked;
  const ok = await loadLessons(P, async (u) => { asked = u; return Response.json(file()); });
  assert.equal(asked, 'https://opendefi.dawnstudio.app/lessons.json');
  assert.equal(ok.lessons.length, 2);
  assert.equal((await loadLessons(P, async () => { throw new TypeError('offline'); })).error, 'unreachable');
  assert.equal((await loadLessons(P, async () => new Response('gone', { status: 404 }))).error, 'unreachable');
  assert.equal((await loadLessons(P, async () => new Response('<html>'))).error, 'format');
});

test('deep link: #path=opendefi&lesson=<id> round-trips; other hashes are not ours', () => {
  assert.equal(hashFor('opendefi', 'trap-il'), '#path=opendefi&lesson=trap-il');
  assert.deepEqual(parseHash('#path=opendefi&lesson=trap-il'), { path: 'opendefi', lesson: 'trap-il' });
  assert.deepEqual(parseHash(hashFor('opendefi')), { path: 'opendefi', lesson: null });
  assert.deepEqual(parseHash('#path=openmetaphysics&lesson=what-is-real-cave'), { path: 'openmetaphysics', lesson: 'what-is-real-cave' });
  for (const h of ['', '#top', '#path=nope', '#path=constructor', undefined]) assert.equal(parseHash(h), null, String(h));
});

test('progress: saved by lesson id under its own key; retired lessons stay; no lesson content is stored', () => {
  const ls = memory({ 'openteacher-v1-progress': 'untouched' });
  let p = openProgress(ls);
  assert.equal(p.set('opendefi', 'alpha', { claimed: true }), true);
  p.set('opendefi', 'retired', { words: 'kept' });
  p = openProgress(ls);
  assert.deepEqual(p.entry('opendefi', 'alpha'), { claimed: true, words: '' });
  assert.deepEqual(p.entry('opendefi', 'retired'), { claimed: false, words: 'kept' });
  assert.deepEqual(p.entry('opendefi', 'never-seen'), { claimed: false, words: '' });
  assert.equal(ls.m.get(KEY), '{"v":1,"paths":{"opendefi":{"alpha":{"claimed":true},"retired":{"words":"kept"}}}}');
  assert.equal(ls.m.get('openteacher-v1-progress'), 'untouched');
});

test('progress: reset drops the claims and keeps the learner\'s words', () => {
  const ls = memory();
  openProgress(ls).dropClaims();
  assert.equal(ls.m.size, 0, 'nothing to reset: nothing written');
  const p = openProgress(ls);
  p.set('opendefi', 'alpha', { claimed: true, words: 'mine' });
  p.dropClaims();
  assert.deepEqual(openProgress(ls).entry('opendefi', 'alpha'), { claimed: false, words: 'mine' });
});

test('progress: unreadable data is never overwritten, blocked storage never throws, both are reported', () => {
  for (const raw of ['{corrupt', '{"v":2,"paths":{}}', '[]', '{"v":1,"paths":{"opendefi":{"alpha":5}}}']) {
    const ls = memory({ [KEY]: raw });
    const p = openProgress(ls);
    assert.equal(p.keeps, false, raw);
    assert.equal(p.set('opendefi', 'alpha', { claimed: true }), false);
    assert.equal(ls.m.get(KEY), raw);
    assert.equal(p.entry('opendefi', 'alpha').claimed, true, 'still works until the tab closes');
  }
  assert.equal(openProgress(null).keeps, false);
  const full = { getItem: () => null, setItem() { throw new Error('quota'); } };
  assert.equal(openProgress(full).set('opendefi', 'alpha', { words: 'x' }), false);
  assert.deepEqual(parseSaved(null), { v: 1, paths: {} });
});

test('progress: two open tabs do not erase each other\'s words', { todo: 'BUG: teachback.js openProgress() reads storage once and save() writes its whole copy back, so the last tab to save deletes what the other tab saved' }, () => {
  const ls = memory();
  const a = openProgress(ls), b = openProgress(ls);
  a.set('opendefi', 'alpha', { words: 'long explanation' });
  b.set('opendefi', 'beta-2', { claimed: true });
  assert.equal(openProgress(ls).entry('opendefi', 'alpha').words, 'long explanation');
});

test('load: a connection lost half way through the file is a network failure, not a format change', { todo: 'BUG: teachback.js loadLessons() reports any r.json() rejection as "format", so a dropped or timed-out download tells the learner OpenDeFi changed its lesson file' }, async () => {
  const cut = () => new Response(new ReadableStream({
    start(c) { c.enqueue(new TextEncoder().encode('{"format":')); },
    pull(c) { c.error(new TypeError('network error')); },
  }));
  assert.equal((await loadLessons(P, async () => cut())).error, 'unreachable');
});

test('load: always asks for a fresh copy, with a time limit', async () => {
  let opts;
  await loadLessons(P, async (_u, o) => { opts = o; return Response.json(file()); });
  assert.equal(opts.cache, 'no-cache');
  assert.ok(opts.signal instanceof AbortSignal);
});

test('copy: EN and 繁中 carry the same strings; an unknown label is shown as written', () => {
  assert.deepEqual(Object.keys(UI.en), Object.keys(UI.zh));
  for (const k of Object.keys(UI.en)) assert.equal(typeof UI.en[k], typeof UI.zh[k], k);
  assert.equal(labelText('primary', 'zh'), '一手來源');
  assert.equal(labelText('disputed', 'en'), 'disputed');
  assert.equal(labelText('constructor', 'en'), 'constructor');
});

test('one owner: no OpenDeFi or OpenMetaphysics lesson title or id is written in the app source', () => {
  const src = ['teachback.js', 'TeachBack.svelte', 'TeachBackCard.svelte'].map((f) => readFileSync(new URL(`../src/lib/${f}`, import.meta.url), 'utf8')).join('\n');
  assert.doesNotMatch(src, /impermanent loss|staking|\btrap-|\bxyk\b|Uniswap|what-is-|what-exists|Widely agreed|Plato/i);
});

// The card, rendered through Vite SSR with the real component.
let server;
after(() => server?.close());
async function card(props) {
  server ??= await createServer({
    root: fileURLToPath(new URL('..', import.meta.url)), logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false },
  });
  const { render } = await server.ssrLoadModule('svelte/server');
  const { default: Card } = await server.ssrLoadModule('/src/lib/TeachBackCard.svelte');
  return render(Card, { props: { name: P.name, lang: 'en', keeps: true, open: true, entry: { claimed: false, words: '' }, ...props } }).body;
}

test('card: shows the file\'s title, label, date and sources, escaped, and links to the lesson', async () => {
  const [lesson] = readLessons(file(), P).lessons;
  const h = await card({ lesson });
  assert.match(h, /id="tb-alpha"/);
  assert.match(h, /Alpha &lt;b>/);
  assert.match(h, /Primary source · checked 2026-01-02/);
  assert.match(h, /href="https:\/\/opendefi\.dawnstudio\.app\/#alpha"/);
  assert.match(h, /href="https:\/\/example\.org\/a"[^>]*>Source A/);
  assert.match(h, new RegExp(UI.en.claim));
  assert.ok(!h.includes(UI.en.claimNote), 'no claim shown before the learner makes one');
  assert.match(await card({ lesson, lang: 'zh' }), /甲[\s\S]*一手來源 · 2026-01-02 查核/);
});

test('card: a hall lesson shows every label it wears, its source in the reader\'s language, under its hall heading', async () => {
  const [lesson] = readLessons(halls(), M).lessons;
  const h = await card({ lesson, name: M.name });
  assert.match(h, /<h4[^>]*>[\s\S]*T one-a[\s\S]*<\/h4>/);
  assert.match(h, /Widely agreed, Open question · checked 2026-12-31/);
  assert.match(h, /href="https:\/\/openmetaphysics\.dawnstudio\.app\/one#a"/);
  assert.match(await card({ lesson, name: M.name, lang: 'zh' }), /普遍共識、未有定論[\s\S]*>出處</);
});

test('page: every path in PATHS is on the page', async () => {
  server ??= await createServer({
    root: fileURLToPath(new URL('..', import.meta.url)), logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false },
  });
  const { render } = await server.ssrLoadModule('svelte/server');
  const { body } = render((await server.ssrLoadModule('/src/App.svelte')).default);
  for (const [id, path] of Object.entries(PATHS)) assert.ok(body.includes(`id="teachback-${id}"`) && body.includes(UI.en.open(path.name)), id);
});

test('card: a claim is labelled as the learner\'s own word, and unsaved progress is said out loud', async () => {
  const [lesson] = readLessons(file(), P).lessons;
  const h = await card({ lesson, keeps: false, entry: { claimed: true, words: 'my </textarea><img src=x>' } });
  assert.ok(h.includes(UI.en.claimNote) && h.includes(UI.en.undo) && !h.includes(UI.en.claim));
  assert.ok(h.includes(UI.en.notKept) && !h.includes(UI.en.kept));
  assert.ok(!h.includes('<img src=x>'), 'the learner\'s words are escaped');
});

for (const [id, path] of Object.entries(PATHS)) {
  test(`live contract: ${path.url} still reads as ${path.format}`, { skip: !process.env.TEACHBACK_LIVE && 'set TEACHBACK_LIVE=1' }, async () => {
    const res = await fetch(path.url, { headers: { origin: 'https://openteacher.dawnstudio.app' } });
    assert.equal(res.headers.get('access-control-allow-origin'), '*', 'the browser may read it from this site');
    const r = await loadLessons(path);
    assert.equal(r.error, undefined, `${id}: ${r.error}: ${r.detail}`);
    assert.ok(r.lessons.length > 0);
  });
}
