// Coverage burn (third pass): ladder.js failure branches the seam tests in
// ladder.test.mjs never reach. Each fixture breaks ONE rule and asserts the
// audit names it, so a refactor that silently drops a check fails here.
// Run: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { STEPS, BOSS } from '../src/lib/data.js';
import { LADDER, auditPath, auditLadder, auditRelay } from '../src/lib/ladder.js';

const clone = (x) => JSON.parse(JSON.stringify(x));
const P = () => ({ STEPS: clone(STEPS), BOSS: clone(BOSS) });
const msgs = (fails, id) => fails.filter((f) => f.id === id).map((f) => `${f.where}: ${f.msg}`);

test('AC-YJ-1: a non-bilingual option and a non-bilingual boss q are each caught', () => {
  const p = P();
  p.STEPS[0].opts[1] = { en: 'only english' };
  p.BOSS[0].q = { en: 'q', zh: '   ' };
  const m = msgs(auditPath(p), 'AC-YJ-1');
  assert.ok(m.includes('step 1: option 2 missing en or zh'), m.join('\n'));
  assert.ok(m.includes('boss 1: q missing en or zh'), m.join('\n'));
});

test('AC-YJ-2: en teach over 120 words fails; exactly 120 passes; zh counts code points', () => {
  const p = P();
  p.STEPS[0].teach.en = Array(121).fill('w').join(' ');
  assert.deepEqual(msgs(auditPath(p), 'AC-YJ-2'), ['step 1: en teach > 120 words']);
  p.STEPS[0].teach.en = Array(120).fill('w').join('  ');
  assert.deepEqual(msgs(auditPath(p), 'AC-YJ-2'), []);
  // 250 astral chars = 500 UTF-16 units; the limit is on characters, so this passes.
  p.STEPS[0].teach.zh = '𠀀'.repeat(250);
  assert.deepEqual(msgs(auditPath(p), 'AC-YJ-2'), []);
});

test('AC-QF-3: answer index out of range / non-integer / missing q', () => {
  for (const mut of [(s) => { s.ans = s.opts.length; }, (s) => { s.ans = -1; }, (s) => { s.ans = 1.5; }, (s) => { delete s.q; }]) {
    const p = P(); mut(p.STEPS[2]);
    assert.ok(msgs(auditPath(p), 'AC-QF-3').some((m) => m.startsWith('step 3:')), mut.toString());
  }
  const p = P(); p.BOSS[1].ans = 99;
  assert.deepEqual(msgs(auditPath(p), 'AC-QF-3'), ['boss 2: answer out of range']);
});

test('AC-QF-1: a step with no hint fails; answer match ignores case and spacing', () => {
  let p = P(); delete p.STEPS[0].hint;
  assert.ok(msgs(auditPath(p), 'AC-QF-1').includes('step 1: no hint'));
  p = P();
  const right = p.STEPS[0].opts[p.STEPS[0].ans].en;
  p.STEPS[0].hint.en = 'Think: ' + right.toUpperCase().replace(/ /g, '   ');
  assert.ok(msgs(auditPath(p), 'AC-QF-1').includes('step 1: hint gives the answer away'));
});

test('AC-SJ-1: punishment wording in zh and "you are wrong" mid-sentence are caught', () => {
  let p = P(); p.STEPS[0].bad.zh = '答錯了，再試。';
  assert.ok(msgs(auditPath(p), 'AC-SJ-1').includes('step 1: bad.zh: punishment wording'));
  p = P(); p.STEPS[0].bad.en = 'Hmm, you are wrong here.';
  assert.ok(msgs(auditPath(p), 'AC-SJ-1').includes('step 1: bad.en: punishment wording'));
  p = P(); p.STEPS[0].good.zh = '太棒';
  assert.ok(msgs(auditPath(p), 'AC-SJ-1').includes('step 1: good.zh: praise spam'));
});

test('AC-JL-1: an array of questions in one step fails', () => {
  const p = P(); p.STEPS[0].q = [p.STEPS[0].q, p.STEPS[1].q];
  assert.ok(msgs(auditPath(p), 'AC-JL-1').includes('step 1: more than one question in a step'));
});

test('AC-JL-1: duplicate titles match after case/space normalisation', () => {
  const p = P();
  p.STEPS[1].t = { en: '  ' + p.STEPS[0].t.en.toUpperCase() + ' ', zh: p.STEPS[0].t.zh };
  assert.ok(msgs(auditPath(p), 'AC-JL-1').includes('step 2: duplicate title — two steps teach the same gate'));
});

test('AC-JC-2: fewer than 3 boss questions, and a missing BOSS, both fail', () => {
  let p = P(); p.BOSS = p.BOSS.slice(0, 2);
  assert.ok(msgs(auditPath(p), 'AC-JC-2').includes('boss: fewer than 3 boss questions'));
  p = P(); p.BOSS = undefined;
  const m = msgs(auditPath(p), 'AC-JC-2');
  assert.ok(m.includes('boss: fewer than 3 boss questions'));
  assert.equal(m.filter((x) => x.includes('has no boss question')).length, STEPS.length);
});

test('AC-JC-1: rung gap, missing form, wrong rung count, bad intervals', () => {
  const where = (lad) => auditLadder(lad).map((f) => `${f.where}: ${f.msg}`);
  let lad = clone(LADDER); lad.rungs[2].level = 7;
  assert.ok(where(lad).includes('rung 2: rungs must ascend 0..4 with no gaps'));
  lad = clone(LADDER); lad.rungs[1].form = null;
  assert.ok(where(lad).includes('rung 1: no evidence form'));
  lad = clone(LADDER); lad.rungs.push({ level: 5, name: {}, form: 'x' });
  assert.ok(where(lad).includes('ladder: expected 5 rungs (L0–L4)'));
  for (const iv of [[], [0, 3, 7], [1, 1, 7], [1, NaN], [-1, 3]]) {
    lad = clone(LADDER); lad.intervalsDays = iv;
    assert.ok(where(lad).includes('intervals: intervals must be positive and strictly ascending'), JSON.stringify(iv));
  }
});

test('AC-JL-2: two teachers claiming one gate fails, naming the first owner', () => {
  const { failures, gaps } = auditRelay([
    { id: 'a', gate: 'g', signature: 's' },
    { id: 'b', gate: 'g', signature: 's' },
  ], ['g', 'h']);
  assert.deepEqual(failures, [{ id: 'AC-JL-2', where: 'b', msg: 'gate "g" already taught by a' }]);
  assert.deepEqual(gaps, ['h']);
});

// BUG (pinned): the boss copy check compares en+zh joined, so a boss that
// reuses a step question word-for-word in ONE language (other language
// reworded) is not flagged — the learner sees the same question twice.
test('AC-JC-2: a boss copying a step question in one language only fails', { todo: 'BUG: copy check needs both languages to match' }, () => {
  const p = P();
  p.BOSS[0].q = { en: p.STEPS[0].q.en, zh: p.STEPS[0].q.zh + '（再答一次）' };
  assert.ok(msgs(auditPath(p), 'AC-JC-2').some((m) => m.includes('copies a step question')));
});
