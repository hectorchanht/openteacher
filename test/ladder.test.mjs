// Seam tests: playbook §12 acceptance criteria ↔ ladder.js ↔ the live path in data.js.
// Run: npm test   (node:test, no dependencies)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { STEPS, BOSS } from '../src/lib/data.js';
import { LADDER, CRITERIA, auditPath, auditLadder, auditRelay } from '../src/lib/ladder.js';

const clone = (x) => JSON.parse(JSON.stringify(x));
const ids = (fails) => [...new Set(fails.map((f) => f.id))].sort();
const playbook = readFileSync(new URL('../docs/pedagogy/pedagogy-playbook-v1.md', import.meta.url), 'utf8');

test('live path passes every auto criterion', () => {
  assert.deepEqual(auditPath({ STEPS, BOSS }), []);
});

test('ladder passes AC-JC-1', () => {
  assert.deepEqual(auditLadder(LADDER), []);
});

test('doc ↔ code: every criterion id in playbook §12 is in CRITERIA and vice versa', () => {
  const start = playbook.indexOf('## 12.');
  assert.ok(start >= 0, 'playbook has no §12');
  const sec = playbook.slice(start, playbook.indexOf('## 13.', start));
  const inDoc = [...new Set(sec.match(/AC-[A-Z]{2}-\d/g))].sort();
  assert.deepEqual(inDoc, CRITERIA.map((c) => c.id).sort());
  for (const c of CRITERIA) {
    const row = sec.split('\n').find((l) => l.startsWith(`| ${c.id}`));
    assert.ok(row, `${c.id}: no table row in §12`);
    assert.match(row, c.auto ? /\[auto\]/ : /\[design\]/, `${c.id}: auto/design tag differs between doc and code`);
  }
});

test('every auto criterion has a failing fixture (failing-if-broken)', () => {
  const broken = {};
  const P = () => ({ STEPS: clone(STEPS), BOSS: clone(BOSS) });

  let p = P(); delete p.STEPS[0].hint.zh; broken['AC-YJ-1'] = auditPath(p);
  p = P(); p.STEPS[0].teach.zh = '字'.repeat(251); broken['AC-YJ-2'] = auditPath(p);
  p = P(); p.STEPS[2].hint.en = 'Try: ' + p.STEPS[2].opts[p.STEPS[2].ans].en; broken['AC-QF-1'] = auditPath(p);
  p = P(); p.STEPS[1].bad.zh = '答案係：' + p.STEPS[1].opts[p.STEPS[1].ans].zh; broken['AC-QF-2'] = auditPath(p);
  p = P(); p.STEPS[3].opts = p.STEPS[3].opts.slice(0, 2); p.STEPS[3].ans = 1; broken['AC-QF-3'] = auditPath(p);
  p = P(); p.STEPS[4].t = clone(p.STEPS[0].t); broken['AC-JL-1'] = auditPath(p);
  p = P(); p.BOSS = p.BOSS.filter((b) => b.step !== 5); broken['AC-JC-2'] = auditPath(p);
  p = P(); p.STEPS[0].good.en = 'Amazing!! You are a genius'; broken['AC-SJ-1'] = auditPath(p);

  const lad = clone(LADDER); lad.intervalsDays = [1, 7, 3, 21]; broken['AC-JC-1'] = auditLadder(lad);
  const lad2 = clone(LADDER); lad2.rungs[3].form = 'recognise';
  assert.ok(ids(auditLadder(lad2)).includes('AC-JC-1'), 'reused evidence form must fail');

  broken['AC-JL-2'] = auditRelay([{ id: 'a', gate: 'x', signature: 's', handsTo: ['ghost'] }]).failures;

  for (const c of CRITERIA.filter((c) => c.auto))
    assert.ok(ids(broken[c.id] || []).includes(c.id), `${c.id} has no failing fixture or did not fail`);
});

test('tone check punishes verdicts, not the descriptive word', () => {
  const p = { STEPS: clone(STEPS), BOSS: clone(BOSS) };
  p.STEPS[1].good.en = 'Right. A wrong answer is a signpost, not a sentence.';
  assert.deepEqual(auditPath(p), []);
  p.STEPS[1].bad.en = 'Wrong. The correct answer was obvious.';
  assert.ok(ids(auditPath(p)).includes('AC-SJ-1'));
});

test('boss copying a step question fails AC-JC-2', () => {
  const p = { STEPS: clone(STEPS), BOSS: clone(BOSS) };
  p.BOSS[0].q = clone(p.STEPS[0].q);
  assert.ok(ids(auditPath(p)).includes('AC-JC-2'));
});

test('relay: 五十三參 shape — one gate each, explicit hand-offs, gaps listed', () => {
  const relay = [
    { id: 'manjushri', gate: 'awaken-the-question', signature: 'turn a wish into a question', handsTo: ['meghashri'] },
    { id: 'meghashri', gate: 'recollection', signature: 'hold one object in mind', handsTo: ['sagaramegha', 'manjushri'] },
    { id: 'sagaramegha', gate: 'vastness', signature: 'see the whole before the part', handsTo: [] },
  ];
  assert.deepEqual(auditRelay(relay, ['awaken-the-question', 'vastness', 'craft']), { failures: [], gaps: ['craft'] });
  const bad = clone(relay);
  bad[0].whole = true; bad[1].gate = ['recollection', 'vastness']; delete bad[2].signature;
  assert.deepEqual(ids(auditRelay(bad).failures), ['AC-JL-2']);
  assert.equal(auditRelay(bad).failures.length, 3);
});
