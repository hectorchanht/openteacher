// Seam tests: the learner's saved progress (src/lib/state.svelte.js) and the UI copy (I18N).
// Run: npm test   (node:test, no extra deps — the Svelte compiler already in devDependencies
// turns the runes module into plain JS so it can run here against a fake localStorage).
//
// Seams pinned:
//  - localStorage key + shape are the v1 contract: a returning student keeps their progress.
//  - corrupt / missing / unwritable storage never breaks the page (fresh start, no throw).
//  - a fresh map has exactly one slot per step in data.js, so adding a step without
//    updating the progress shape fails here instead of unlocking the boss early.
//  - every UI string exists in both en and zh, with the same kind (text vs template fn).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { compileModule } from 'svelte/compiler';
import { I18N, STEPS, BOSS } from '../src/lib/data.js';

const SRC = new URL('../src/lib/state.svelte.js', import.meta.url);
const compiled = (() => {
  const { js } = compileModule(readFileSync(SRC, 'utf8'), { generate: 'server', filename: 'state.svelte.js' });
  // Absolute specifiers so the compiled module can be loaded from a data: URL.
  return js.code.replace(/from\s+(['"])([^'"]+)\1/g, (m, q, spec) => {
    const abs = spec.startsWith('.') ? new URL(spec, SRC).href : import.meta.resolve(spec);
    return `from ${q}${abs}${q}`;
  });
})();

let n = 0;
// Fresh module instance per call: load() runs at import time against `storage`.
async function loadState(storage) {
  globalThis.localStorage = storage;
  return import(`data:text/javascript;charset=utf-8,${encodeURIComponent(compiled + `\n// ${n++}`)}`);
}

function memStorage(init = {}) {
  const m = new Map(Object.entries(init));
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
    raw: m,
  };
}

const V1_KEY = 'openteacher-v1-progress';

test('storage key is the v1 key (returning students keep progress)', async () => {
  const s = await loadState(memStorage());
  assert.equal(s.KEY, V1_KEY);
});

test('fresh start: one unlit slot per step in data.js, boss shut, English', async () => {
  const s = await loadState(memStorage());
  assert.deepEqual(s.store.steps, STEPS.map(() => false), 'progress shape must track STEPS.length');
  assert.equal(s.store.boss, false);
  assert.equal(s.store.lang, 'en');
  assert.equal(s.allSteps(), false);
});

test('v1-shaped saved progress loads as-is', async () => {
  const saved = { steps: [true, true, false, true, false, false], boss: false, lang: 'zh' };
  const s = await loadState(memStorage({ [V1_KEY]: JSON.stringify(saved) }));
  assert.deepEqual(s.store.steps, saved.steps);
  assert.equal(s.store.boss, false);
  assert.equal(s.store.lang, 'zh');
  assert.equal(s.T(), I18N.zh);
});

test('saved progress from a shorter path never unlocks the boss early (step added)', async () => {
  // A returning student saved 6×true; the path now has one more step than they saw.
  const s = await loadState(memStorage({ [V1_KEY]: JSON.stringify({ steps: STEPS.map(() => true), boss: false }) }));
  const seven = s.fitSteps(s.store.steps, STEPS.length + 1);
  assert.equal(seven.length, STEPS.length + 1);
  assert.equal(seven.every(Boolean), false, 'the new step must start unlit');
  // and a too-short saved array is padded on load, so allSteps() stays false
  const short = await loadState(memStorage({ [V1_KEY]: JSON.stringify({ steps: STEPS.slice(1).map(() => true) }) }));
  assert.equal(short.store.steps.length, STEPS.length);
  assert.equal(short.allSteps(), false);
});

test('saved progress is trimmed to the path and only literal true counts as done', async () => {
  const long = await loadState(memStorage({ [V1_KEY]: JSON.stringify({ steps: [...STEPS.map(() => true), true, true] }) }));
  assert.equal(long.store.steps.length, STEPS.length);
  const junk = await loadState(memStorage({ [V1_KEY]: JSON.stringify({ steps: ['yes', 1, null, true] }) }));
  assert.deepEqual(junk.store.steps, STEPS.map((_, i) => i === 3));
});

test('App and ProgressMap derive the step count from STEPS, never a literal 6', () => {
  for (const f of ['../src/App.svelte', '../src/lib/ProgressMap.svelte']) {
    const src = readFileSync(new URL(f, import.meta.url), 'utf8');
    assert.doesNotMatch(src, /\[\s*(false|0)\s*(,\s*(false|0)\s*){5}\]|length:\s*6\b|=== 6\b|fillVals\[5\]|steps\[5\]|j < 5/, `${f} hard-codes 6 steps`);
  }
});

test('saved boss is coerced to a boolean; missing lang falls back to en', async () => {
  const s = await loadState(memStorage({ [V1_KEY]: JSON.stringify({ steps: STEPS.map(() => true), boss: 1 }) }));
  assert.equal(s.store.boss, true);
  assert.equal(s.store.lang, 'en');
  assert.equal(s.allSteps(), true);
});

test('language: the one the visitor came with wins over the saved one, and costs no progress', async (t) => {
  t.after(() => { delete globalThis.DawnLang; });
  const steps = STEPS.map((_, i) => i === 0);
  const saved = (lang) => memStorage({ [V1_KEY]: JSON.stringify({ steps, boss: false, lang }) });
  let came;
  globalThis.DawnLang = { pick: (langs) => { assert.deepEqual(langs, Object.keys(I18N)); return came; } };
  for (const [c, lang, want] of [['zh', 'en', 'zh'], ['en', 'zh', 'en'], [null, 'zh', 'zh'], [null, undefined, 'en']]) {
    came = c;
    const s = await loadState(saved(lang));
    assert.equal(s.store.lang, want, `came with ${c}, saved ${lang}`);
    assert.deepEqual(s.store.steps, steps);
  }
  came = 'zh';
  assert.equal((await loadState(memStorage())).store.lang, 'zh', 'a first visit too');
});

test('corrupt or shapeless saved progress means a fresh start, not a crash', async () => {
  for (const bad of ['{not json', '"a string"', 'null', '{}', JSON.stringify({ boss: true })]) {
    const s = await loadState(memStorage({ [V1_KEY]: bad }));
    assert.deepEqual(s.store.steps, STEPS.map(() => false), `input ${bad}`);
    assert.equal(s.store.boss, false, `input ${bad}`);
  }
});

test('save() writes exactly the v1 shape and round-trips', async () => {
  const mem = memStorage();
  const s = await loadState(mem);
  s.store.steps[0] = true;
  s.store.boss = false;
  s.store.lang = 'zh';
  s.save();
  const written = JSON.parse(mem.raw.get(V1_KEY));
  assert.deepEqual(Object.keys(written).sort(), ['boss', 'lang', 'steps']);
  assert.deepEqual(written.steps, [true, ...STEPS.slice(1).map(() => false)]);
  const again = await loadState(mem);
  assert.deepEqual(again.store.steps, written.steps);
  assert.equal(again.store.lang, 'zh');
});

test('unreadable or unwritable storage (private mode) never throws', async () => {
  const hostile = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('quota'); } };
  const s = await loadState(hostile);
  assert.deepEqual(s.store.steps, STEPS.map(() => false));
  assert.doesNotThrow(() => s.save());
});

test('shuffle is an in-place permutation', async () => {
  const s = await loadState(memStorage());
  const a = [0, 1, 2, 3, 4, 5, 6, 7];
  const out = s.shuffle(a);
  assert.equal(out, a);
  assert.deepEqual([...out].sort((x, y) => x - y), [0, 1, 2, 3, 4, 5, 6, 7]);
});

test('reduced motion is off outside a browser, and dur() passes full motion through', async () => {
  const s = await loadState(memStorage());
  assert.equal(s.reduced, false);
  assert.equal(s.dur(650), 650);
});

test('the boss can always deal its 3-question run', () => {
  // BossGate draws 3 distinct questions and passes only on 3/3; the copy says "of 3".
  assert.ok(BOSS.length >= 3);
  assert.match(I18N.en.bossScore(2), /of 3/);
  assert.match(I18N.zh.bossScore(2), /\/ 3/);
});

test('I18N: en and zh carry the same keys, each the same kind, none empty', () => {
  const en = Object.keys(I18N.en).sort();
  assert.deepEqual(Object.keys(I18N.zh).sort(), en);
  for (const k of en) {
    assert.equal(typeof I18N.zh[k], typeof I18N.en[k], `${k}: en is ${typeof I18N.en[k]}, zh is ${typeof I18N.zh[k]}`);
    for (const l of ['en', 'zh']) {
      const v = I18N[l][k];
      if (typeof v === 'string') assert.ok(v.trim(), `${l}.${k} is empty`);
      else assert.ok(String(v(1, 2)).trim(), `${l}.${k}() renders empty`);
    }
  }
});

test('I18N: map progress copy names the real step count', () => {
  // mapMid / mapReady say "6"; if STEPS grows, the copy (Hector's words) must be revisited with him.
  assert.equal(STEPS.length, 6, 'step count changed: revisit the mapMid/mapReady copy ("of 6") with Hector');
  assert.match(I18N.en.mapMid(3), /of 6/);
  assert.match(I18N.zh.mapMid(3), /\/ 6/);
});

test('every component that reads I18N uses keys that exist', () => {
  const files = ['../src/App.svelte', '../src/lib/BossGate.svelte', '../src/lib/StepCard.svelte', '../src/lib/ProgressMap.svelte', '../src/lib/OptionButton.svelte'];
  const used = new Set();
  for (const f of files) {
    const src = readFileSync(new URL(f, import.meta.url), 'utf8');
    for (const m of src.matchAll(/\bt\.([a-zA-Z]\w*)/g)) used.add(m[1]);
  }
  assert.ok(used.size > 0, 'found no t.<key> uses — the pattern drifted');
  const missing = [...used].filter((k) => !(k in I18N.en));
  assert.deepEqual(missing, [], `components use I18N keys that do not exist: ${missing.join(', ')}`);
});
