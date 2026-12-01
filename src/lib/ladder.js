// Teach-back ladder + the five 善知識 patterns as acceptance criteria.
// Doctrine: docs/pedagogy/pedagogy-playbook-v1.md §11 (五十三參 relay) and §12 (criteria).
// Pure data + pure functions, no Svelte, no DOM: `npm test` runs these against the
// live path content in data.js, so a content edit that breaks the pedagogy fails the test.
// Not imported by the app (nothing here ships in the bundle).

// The ladder: mastery rungs (playbook §3.2) and the teach-back schedule (§2 rule 3).
// Each rung names the check form that counts as evidence; a higher rung must not be
// earned with a form a lower rung already uses (evidence from different forms).
export const LADDER = {
  rungs: [
    { level: 0, name: { en: 'Unseen',       zh: '未見' },   form: null },
    { level: 1, name: { en: 'Seen',         zh: '見過' },   form: 'recognise' },     // pick the right one
    { level: 2, name: { en: 'Can say it',   zh: '講得出' }, form: 'teach-back' },    // own words, judged vs canon key points
    { level: 3, name: { en: 'Can use it',   zh: '用得到' }, form: 'new-situation' }, // unseen scenario (the boss form)
    { level: 4, name: { en: 'Can teach it', zh: '教得到' }, form: 'challenge' },     // answer the misconceptions, +21d retention
  ],
  intervalsDays: [1, 3, 7, 21],      // spaced re-checks after a point is learned
  retestCycle: 'periodic',           // Hector 2026-11-21 ruling 3: re-tested like a licence; period not yet set
};

// The acceptance criteria. `auto` ones are checked by the functions below;
// `design` ones are review items (playbook §12 / §10). IDs must match the playbook table.
export const CRITERIA = [
  { id: 'AC-YJ-1', pattern: '應機', auto: true,  text: 'Every learner-facing string exists in both en and zh.' },
  { id: 'AC-YJ-2', pattern: '應機', auto: true,  text: 'A teach card is short: <= 250 zh chars and <= 120 en words.' },
  { id: 'AC-YJ-3', pattern: '應機', auto: false, text: 'Rung per knowledge point from performance (calibration run), never from age.' },
  { id: 'AC-JC-1', pattern: '漸次', auto: true,  text: 'Ladder rungs ascend 0..4, each with a new evidence form; intervals strictly ascend.' },
  { id: 'AC-JC-2', pattern: '漸次', auto: true,  text: 'The boss covers every step, with >= 3 questions, none a copy of a step question.' },
  { id: 'AC-JC-3', pattern: '漸次', auto: false, text: 'The boss stays locked until every step is lit; learning steps stay open and easy.' },
  { id: 'AC-QF-1', pattern: '啟發', auto: true,  text: 'Every step has a hint, and the hint never contains the correct answer.' },
  { id: 'AC-QF-2', pattern: '啟發', auto: true,  text: 'Wrong-answer feedback never hands over the correct answer.' },
  { id: 'AC-QF-3', pattern: '啟發', auto: true,  text: 'Every teach ends in a learner move: a question with >= 3 options and a valid answer.' },
  { id: 'AC-JL-1', pattern: '一門接力', auto: true, text: 'One step teaches one gate: titles unique, one question per step.' },
  { id: 'AC-JL-2', pattern: '一門接力', auto: true, text: 'Relay map integrity: one gate per teacher, hand-off targets exist, no teacher claims the whole, gaps listed.' },
  { id: 'AC-SJ-1', pattern: '身教', auto: true,  text: 'Feedback tone: no praise spam, no punishment wording.' },
  { id: 'AC-SJ-2', pattern: '身教', auto: false, text: 'Every teaching card binds a canon card id + label; "I do not know" when the canon is silent.' },
];

const LANGS = ['en', 'zh'];
const textOf = (o) => (o && typeof o === 'object' ? LANGS.map((l) => o[l] || '').join(' ') : String(o || ''));
const norm = (s) => String(s).toLowerCase().replace(/\s+/g, ' ').trim();
const containsAnswer = (feedback, answer) =>
  LANGS.some((l) => answer?.[l] && feedback?.[l] && norm(feedback[l]).includes(norm(answer[l])));

const PRAISE_SPAM = /!!|🎉|genius|amazing|太棒|天才|好叻呀/i;
// Punishment = a verdict aimed at the learner ("Wrong.", "you are wrong"), not the word used descriptively.
const PUNISH = /^\s*(wrong|incorrect)\b|\byou('re| are) (wrong|incorrect)\b|pay attention|答錯了|請認真|不及格|你失敗/i;

function bilingual(o) { return !!o && LANGS.every((l) => typeof o[l] === 'string' && o[l].trim() !== ''); }

// Audit a path ({ STEPS, BOSS }) against the auto criteria. Returns [{ id, where, msg }].
export function auditPath({ STEPS, BOSS }) {
  const out = [];
  const fail = (id, where, msg) => out.push({ id, where, msg });

  STEPS.forEach((s, i) => {
    const at = `step ${i + 1}`;
    for (const k of ['t', 'teach', 'q', 'hint', 'good', 'bad'])
      if (!bilingual(s[k])) fail('AC-YJ-1', at, `${k} missing en or zh`);
    (s.opts || []).forEach((o, j) => { if (!bilingual(o)) fail('AC-YJ-1', at, `option ${j + 1} missing en or zh`); });

    if (s.teach?.zh && [...s.teach.zh].length > 250) fail('AC-YJ-2', at, `zh teach ${[...s.teach.zh].length} chars > 250`);
    if (s.teach?.en && s.teach.en.trim().split(/\s+/).length > 120) fail('AC-YJ-2', at, 'en teach > 120 words');

    const opts = s.opts || [];
    if (!s.q || opts.length < 3 || !Number.isInteger(s.ans) || s.ans < 0 || s.ans >= opts.length)
      fail('AC-QF-3', at, 'teach not followed by a valid learner move (q, >= 3 opts, ans in range)');
    const right = opts[s.ans];
    if (!s.hint) fail('AC-QF-1', at, 'no hint');
    else if (right && containsAnswer(s.hint, right)) fail('AC-QF-1', at, 'hint gives the answer away');
    if (right && containsAnswer(s.bad, right)) fail('AC-QF-2', at, 'wrong-answer feedback hands over the answer');

    for (const k of ['good', 'bad']) {
      for (const l of LANGS) {
        const txt = s[k]?.[l] || '';
        if (PRAISE_SPAM.test(txt)) fail('AC-SJ-1', at, `${k}.${l}: praise spam`);
        if (PUNISH.test(txt)) fail('AC-SJ-1', at, `${k}.${l}: punishment wording`);
      }
    }
  });

  const titles = STEPS.map((s) => norm(textOf(s.t)));
  titles.forEach((t, i) => { if (titles.indexOf(t) !== i) fail('AC-JL-1', `step ${i + 1}`, 'duplicate title — two steps teach the same gate'); });
  STEPS.forEach((s, i) => { if (Array.isArray(s.q)) fail('AC-JL-1', `step ${i + 1}`, 'more than one question in a step'); });

  if (!Array.isArray(BOSS) || BOSS.length < 3) fail('AC-JC-2', 'boss', 'fewer than 3 boss questions');
  const covered = new Set((BOSS || []).map((b) => b.step));
  STEPS.forEach((_, i) => { if (!covered.has(i)) fail('AC-JC-2', 'boss', `step ${i + 1} has no boss question`); });
  const stepQs = new Set(STEPS.map((s) => norm(textOf(s.q))));
  (BOSS || []).forEach((b, i) => {
    if (stepQs.has(norm(textOf(b.q)))) fail('AC-JC-2', `boss ${i + 1}`, 'copies a step question — the boss must change the form');
    if (!Number.isInteger(b.ans) || !b.opts || b.ans < 0 || b.ans >= b.opts.length) fail('AC-QF-3', `boss ${i + 1}`, 'answer out of range');
    if (!bilingual(b.q)) fail('AC-YJ-1', `boss ${i + 1}`, 'q missing en or zh');
  });
  return out;
}

// Audit the ladder itself (AC-JC-1).
export function auditLadder(ladder = LADDER) {
  const out = [];
  const seen = new Set();
  ladder.rungs.forEach((r, i) => {
    if (r.level !== i) out.push({ id: 'AC-JC-1', where: `rung ${i}`, msg: 'rungs must ascend 0..4 with no gaps' });
    if (i > 0) {
      if (!r.form) out.push({ id: 'AC-JC-1', where: `rung ${i}`, msg: 'no evidence form' });
      else if (seen.has(r.form)) out.push({ id: 'AC-JC-1', where: `rung ${i}`, msg: `form "${r.form}" already used by a lower rung` });
      seen.add(r.form);
    }
  });
  if (ladder.rungs.length !== 5) out.push({ id: 'AC-JC-1', where: 'ladder', msg: 'expected 5 rungs (L0–L4)' });
  const iv = ladder.intervalsDays;
  if (!iv.length || iv.some((d, i) => !(d > 0) || (i > 0 && d <= iv[i - 1])))
    out.push({ id: 'AC-JC-1', where: 'intervals', msg: 'intervals must be positive and strictly ascending' });
  return out;
}

// The 五十三參 relay (playbook §11). A teacher is one 善知識 holding ONE gate (法門):
//   { id, gate, signature, handsTo: [ids], whole?: false }
// Returns { failures, gaps } — gaps = wanted gates that nobody teaches yet (the build backlog).
export function auditRelay(teachers, wantedGates = []) {
  const failures = [];
  const ids = new Set(teachers.map((t) => t.id));
  const gateOwner = new Map();
  for (const t of teachers) {
    if (!t.gate || Array.isArray(t.gate)) failures.push({ id: 'AC-JL-2', where: t.id, msg: 'a teacher holds exactly one gate' });
    if (t.whole) failures.push({ id: 'AC-JL-2', where: t.id, msg: 'no teacher claims to teach the whole' });
    if (!t.signature) failures.push({ id: 'AC-JL-2', where: t.id, msg: 'gate has no name-free signature (concept gate)' });
    for (const n of t.handsTo || [])
      if (!ids.has(n)) failures.push({ id: 'AC-JL-2', where: t.id, msg: `hands off to unknown teacher "${n}"` });
    if (t.gate && !Array.isArray(t.gate)) {
      if (gateOwner.has(t.gate)) failures.push({ id: 'AC-JL-2', where: t.id, msg: `gate "${t.gate}" already taught by ${gateOwner.get(t.gate)}` });
      gateOwner.set(t.gate, t.id);
    }
  }
  const gaps = wantedGates.filter((g) => !gateOwner.has(g));
  return { failures, gaps };
}
