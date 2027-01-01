// The teach-back path: lessons another Dawn product owns, read live from its machine-readable file.
// Pure functions and strings, no Svelte. The page and the contract test use this same reader.
//
// Contract (hectorchanht/opendefi GRILLING.md, "Q4a format fit"):
//  - The file is read when the path opens. No lesson title, label or source is ever stored here.
//  - Only the fields readLessons() checks are needed; any other field is ignored. A changed or
//    missing one of these is a new format, and the path then says it cannot read the lessons.
//  - Optional, checked when present: group { en, zh } (a heading above the lessons that share it), labels
//    [{ en, zh }] (every kind of claim in the lesson, shown instead of the one label), sources[].title_zh.
//  - A lesson id is permanent: progress is saved under it, never by position.
//  - A claim is the learner's own word. It does not award ladder rung 2 (ladder.js), which needs a judge.
export const PATHS = {
  opendefi: {
    name: 'OpenDeFi',
    home: 'https://opendefi.dawnstudio.app/',
    url: 'https://opendefi.dawnstudio.app/lessons.json',
    format: 'opendefi.lessons/v1',
  },
  openmetaphysics: {
    name: 'OpenMetaphysics',
    home: 'https://openmetaphysics.dawnstudio.app/',
    url: 'https://openmetaphysics.dawnstudio.app/lessons.json',
    format: 'openmetaphysics.lessons/v1',
  },
};

export const KEY = 'openteacher-v1-teachback';
export const WORDS_MAX = 4000;
const ID = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
const text = (x) => typeof x === 'string' && x.trim() !== '';
const pair = (x) => text(x?.en) && text(x?.zh);

// { lessons } or { error, detail }. The file is taken whole or refused whole.
export function readLessons(file, path) {
  const no = (detail) => ({ error: 'format', detail });
  if (!isObj(file) || file.format !== path.format) return no(`format is not ${path.format}`);
  if (!Array.isArray(file.lessons) || !file.lessons.length) return no('no lessons');
  const seen = new Set();
  const lessons = [];
  for (const l of file.lessons) {
    const at = isObj(l) && text(l.id) ? l.id : `lesson ${lessons.length + 1}`;
    if (!isObj(l) || !text(l.id) || !ID.test(l.id)) return no(`${at}: bad id`);
    if (seen.has(l.id)) return no(`${at}: id used twice`);
    if (!text(l.url) || !l.url.startsWith(path.home)) return no(`${at}: url is not on ${path.home}`);
    if (!pair(l.title)) return no(`${at}: title.en or title.zh missing`);
    if (!text(l.label)) return no(`${at}: label missing`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(l.checked)) return no(`${at}: checked is not a date`);
    if (!Array.isArray(l.sources) || !l.sources.length) return no(`${at}: no sources`);
    if (!l.sources.every((s) => text(s?.title) && /^https:\/\//.test(s?.url))) return no(`${at}: a source has no title or https url`);
    if (l.group !== undefined && !pair(l.group)) return no(`${at}: group.en or group.zh missing`);
    if (l.labels !== undefined && !(Array.isArray(l.labels) && l.labels.length && l.labels.every(pair))) return no(`${at}: a label has no name in both languages`);
    seen.add(l.id);
    lessons.push({
      id: l.id, url: l.url, title: { en: l.title.en, zh: l.title.zh }, label: l.label, checked: l.checked,
      sources: l.sources.map((s) => ({ url: s.url, title: { en: s.title, zh: text(s.title_zh) ? s.title_zh : s.title } })),
      group: l.group ? { en: l.group.en, zh: l.group.zh } : null,
      labels: l.labels?.map((x) => ({ en: x.en, zh: x.zh })) ?? null,
    });
  }
  return { lessons };
}

// Lessons in file order, in runs that share a heading. A file without groups is one run with no heading.
export function groupLessons(lessons) {
  const runs = [];
  for (const l of lessons) {
    if (!runs.length || runs.at(-1).group?.en !== l.group?.en) runs.push({ group: l.group, lessons: [] });
    runs.at(-1).lessons.push(l);
  }
  return runs;
}

export async function loadLessons(path, fetchImpl = fetch) {
  let r;
  try {
    r = await fetchImpl(path.url, { cache: 'no-cache', signal: AbortSignal.timeout(12000) });
  } catch (e) { return { error: 'unreachable', detail: String(e?.message || e) }; }
  if (!r.ok) return { error: 'unreachable', detail: `HTTP ${r.status}` };
  let file;
  try { file = await r.json(); } catch (e) { return { error: 'format', detail: 'not JSON' }; }
  return readLessons(file, path);
}

// Deep link: #path=<path>&lesson=<id>. Any other hash (#top) is not ours: null.
export function parseHash(hash) {
  const q = new URLSearchParams(String(hash || '').replace(/^#/, ''));
  const path = q.get('path');
  if (!path || !Object.hasOwn(PATHS, path)) return null;
  return { path, lesson: q.get('lesson') || null };
}
export const hashFor = (path, lesson) => `#path=${path}${lesson ? `&lesson=${lesson}` : ''}`;

// Saved progress: { v: 1, paths: { <path>: { <lesson id>: { claimed, words } } } }.
// Entries for lessons that are no longer published stay. Unreadable saved data is never overwritten.
export function parseSaved(raw) {
  if (raw == null || raw === '') return { v: 1, paths: {} };
  let s;
  try { s = JSON.parse(raw); } catch (e) { return null; }
  if (!isObj(s) || s.v !== 1 || !isObj(s.paths)) return null;
  for (const p of Object.values(s.paths)) if (!isObj(p) || !Object.values(p).every(isObj)) return null;
  return s;
}
export function openProgress(ls) {
  const stored = () => { try { return parseSaved(ls.getItem(KEY)); } catch (e) { return null; /* storage blocked */ } };
  let state = stored();
  const keeps = state !== null;
  state ??= { v: 1, paths: {} };
  // Each path on the page, and each tab, has its own copy: take what the others saved before changing anything.
  const refresh = () => { if (keeps) state = stored() ?? state; };
  function save() {
    if (!keeps) return false;
    try { ls.setItem(KEY, JSON.stringify(state)); return true; } catch (e) { return false; }
  }
  return {
    keeps, // false: storage is blocked or its data cannot be read, so nothing is saved
    entry(path, id) {
      const e = state.paths[path]?.[id];
      return { claimed: e?.claimed === true, words: typeof e?.words === 'string' ? e.words : '' };
    },
    set(path, id, change) {
      refresh();
      const all = (state.paths[path] ??= {});
      all[id] = { ...all[id], ...change };
      return save();
    },
    // "Reset my progress": the claims go, the learner's own words stay.
    dropClaims() {
      refresh();
      const all = Object.values(state.paths).flatMap((p) => Object.values(p));
      if (!all.length) return keeps;
      for (const e of all) e.claimed = false;
      return save();
    },
  };
}

// An unknown label is shown as the file wrote it, never hidden.
const LABELS = {
  primary: { en: 'Primary source', zh: '一手來源' },
  secondary: { en: 'Secondary source', zh: '二手來源' },
  unverified: { en: 'Unverified', zh: '未經核實' },
};
export const labelText = (label, lang) => (Object.hasOwn(LABELS, label) ? LABELS[label][lang] : label);
export const lessonLabels = (lesson, lang) => lesson.labels?.map((l) => l[lang]).join(lang === 'zh' ? '、' : ', ') ?? labelText(lesson.label, lang);

export const UI = {
  en: {
    title: (name) => `Teach it back: ${name}`,
    sub: (name) => `Read a lesson on ${name}, close it, then explain it in your own words. The lesson list comes straight from ${name}, so a new lesson there appears here.`,
    open: (name) => `Open the ${name} path`,
    loading: 'Fetching the lessons',
    unreachable: (name) => `The lessons could not be fetched from ${name}. Check your connection and try again, or read them there.`,
    format: (name) => `${name} changed its lesson file and OpenTeacher cannot read it yet. You can still read the lessons there.`,
    retry: 'Try again',
    visit: (name) => `Go to ${name}`,
    missing: (id) => `There is no lesson called “${id}”. It may have been renamed or taken down. Here is everything that is published.`,
    count: (n, all) => `You say you can teach ${n} of ${all}.`,
    checked: (d) => `checked ${d}`,
    read: (name) => `Read the lesson on ${name}`,
    task: 'Now close the lesson. Explain it as if to a friend who has never heard of it.',
    wordsLabel: 'Your explanation',
    wordsPh: 'Write it here, or say it out loud',
    kept: 'What you write stays in this browser. It is not sent anywhere.',
    notKept: 'This browser is not keeping your progress. What you write here is lost when you close the tab.',
    claim: 'I explained it without looking',
    claimed: 'You say you can teach this.',
    claimNote: 'This is your own word. Nobody has checked it, so it does not count as a passed test.',
    undo: 'Take it back',
    sources: 'Sources',
  },
  zh: {
    title: (name) => `反過來教：${name}`,
    sub: (name) => `先到 ${name} 讀一課，合上，再用自己的話講一次。課程清單直接來自 ${name}，那邊有新課，這裡便會出現。`,
    open: (name) => `打開 ${name} 之路`,
    loading: '正在取得課程',
    unreachable: (name) => `未能從 ${name} 取得課程。請檢查網絡後再試，或直接到該站閱讀。`,
    format: (name) => `${name} 的課程檔案格式已改，OpenTeacher 暫時讀不到。你仍可到該站閱讀。`,
    retry: '再試一次',
    visit: (name) => `前往 ${name}`,
    missing: (id) => `找不到名為「${id}」的課，可能已改名或下架。以下是所有已發佈的課。`,
    count: (n, all) => `你說自己教得到 ${n} / ${all} 課。`,
    checked: (d) => `${d} 查核`,
    read: (name) => `到 ${name} 讀這一課`,
    task: '現在合上課文，當作講給一位從未聽過的朋友。',
    wordsLabel: '你的講解',
    wordsPh: '寫在這裡，或者大聲講出來',
    kept: '你寫的內容只留在此瀏覽器，不會傳送到任何地方。',
    notKept: '此瀏覽器沒有保存你的進度。你在這裡寫的內容，關閉分頁後便會消失。',
    claim: '我沒有看課文，講完了',
    claimed: '你說自己教得到這課。',
    claimNote: '這是你自己說的，未有人核對，所以不算通過測試。',
    undo: '收回',
    sources: '來源',
  },
};
