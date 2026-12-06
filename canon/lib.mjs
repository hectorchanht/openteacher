// OpenSchool canon DB — the one school database (Hector 2026-11-21 08:04 CST).
// Every MD Muse generates for the school is ingested here; truth labels,
// sources and unverified markers are kept AS DATA (fields), never as styling.
// Pure functions only: ingest.mjs does the file I/O, test/canon.test.mjs
// proves each check fails on a broken fixture.

import { createHash } from 'node:crypto';

export const SCHEMA = 1;

// A card heading: "## 卡 1.1 — title", "### 卡 2.3 —title", "# 卡 1 — title".
export const CARD_RE = /^(#{1,4})\s*卡\s*([0-9]+(?:\.[0-9]+)?)\s*[—–-]\s*(.*)$/;
const HEADING_RE = /^(#{1,6})\s+(.*)$/;

// Explicit label chips, as the packs write them: 【已核實】, 【信仰宣稱】 …
export const CHIP_RE = /【([^】\n]{1,16})】/g;
// Empty bold "****" = a bold label whose text is gone (the chip was stripped
// from this copy). Counted, never guessed back.
const EMPTY_BOLD_RE = /\*\*\s*\*\*/g;

// The school's truth-label vocabulary (todo spec + the packs' own rules).
export const LABEL_TERMS = ['已核實', '市場示例', '未能核實', '信仰宣稱', '爭議中', '學界共識', '學術共識', '無定論', '經文描述', '口述', '神話', '創作', '行業講法'];

export const md5 = s => createHash('md5').update(s).digest('hex');

const HALLS = ['triad', 'paper', 'law', 'health', 'bible', 'insurance', 'teacher', 'secret', 'school', 'music', 'buddha', 'earth', 'canon', 'language'];
const HALL_RE = new RegExp(`Open(${HALLS.join('|')})`, 'gi');

const JURIS = [
  ['香港', /香港|Hong Kong|\bHK\b/], ['加拿大', /加拿大|Canada|Alberta|Ontario|British Columbia/], ['台灣', /台灣|Taiwan/],
  ['荷蘭', /荷蘭|阿姆斯特丹|Netherlands|Amsterdam/], ['日本', /日本|Japan|山口組/], ['意大利', /意大利|Italy|Mafia/i],
  ['美國', /美國|United States|\bUS\b|FBI/], ['中國', /清代|乾隆|康熙|福建|廣東|中國/]
];

export function sourceType(url) {
  let host = '';
  try { host = new URL(url).hostname.replace(/^www\./, ''); } catch { return 'other'; }
  if (/\.gov(\.[a-z]{2})?$|\.gov\.|gov\.hk$|\.gc\.ca$|judiciary|legislation|elegislation|ia\.org\.hk|who\.int|cdc\.gov|nhs\.uk|ha\.org\.hk|chp\.gov|canada\.ca|alberta\.ca|police|europa\.eu|\.mil$/.test(host)) return 'official';
  if (/doi\.org|arxiv|pubmed|ncbi|nature\.com|science\.org|\.edu$|\.edu\.|\.ac\.[a-z]{2}$|jstor|springer|wiley|sciencedirect|cambridge\.org|oup\.com|bibleodyssey|britannica|biorxiv|medrxiv|cell\.com|thelancet|nejm|bmj/.test(host)) return 'academic';
  if (/wikipedia|wikisource|wiki/.test(host)) return 'reference';
  if (/imdb|douban|hkmdb|fandom|mydramalist/.test(host)) return 'media';
  if (/bbc|nytimes|scmp|reuters|apnews|theguardian|rthk|hk01|mingpao|cnn|nos\.nl|volkskrant|parool|taipeitimes|udn|ltn|chinatimes|news/.test(host)) return 'media';
  return 'other';
}

const urlsIn = text => [...new Set((text.match(/https?:\/\/[^\s）)>\]｜|，、；]+/g) || []).map(u => u.replace(/[.。,;]+$/, '')))];

function headings(lines) {
  const out = [];
  let fence = false;
  lines.forEach((l, i) => {
    if (/^```/.test(l)) fence = !fence;
    if (fence) return;
    const m = HEADING_RE.exec(l);
    if (m) out.push({ line: i, level: m[1].length, text: m[2].trim() });
  });
  return out;
}

// Cards of one document. A card runs from its heading to the next heading
// at level <= max(own level, 2), so in-card ### subsections stay inside and
// an appendix "##" closes a "#"-level card.
export function parseCards(text) {
  const lines = text.split('\n');
  const hs = headings(lines);
  const cards = [];
  let section = '', sectionUrls = [];
  hs.forEach((h, k) => {
    const m = CARD_RE.exec(lines[h.line]);
    if (!m) {
      if (h.level <= 2 && !/^卡/.test(h.text)) {
        section = h.text;
        const next = hs.slice(k + 1)[0];
        sectionUrls = urlsIn(lines.slice(h.line, next ? next.line : lines.length).join('\n'));
      }
      return;
    }
    const level = h.level, stop = Math.max(level, 2);
    let end = lines.length;
    for (const n of hs.slice(k + 1)) if (n.level <= stop) { end = n.line; break; }
    const raw = lines.slice(h.line, end).join('\n').replace(/\n-{3,}\s*$/m, '').trimEnd();
    cards.push({ no: m[2], title: m[3].trim(), section, sectionUrls, startLine: h.line + 1, endLine: end, raw });
  });
  return cards;
}

// A document that declares a label rule in its preamble ("每張卡必有標籤",
// "真理標籤", "來源級別", "一律標") promises a label on every card; a card with
// none in this copy is missing its label, not unlabelled by design.
const LABEL_RULE_RE = /標籤|來源級別|一律標|誠實標記|truth label/i;
export const declaresLabels = text => LABEL_RULE_RE.test(text.split('\n').slice(0, Math.max(1, text.split('\n').findIndex(l => CARD_RE.test(l)))).join('\n'));

export function cardFields(raw, { labelRule = false } = {}) {
  const chips = [...raw.matchAll(CHIP_RE)].map(m => m[1].trim());
  const emptyBold = (raw.match(EMPTY_BOLD_RE) || []).length;
  const terms = LABEL_TERMS.filter(t => raw.includes(t));
  // "**【已核實】** 香港｜來源：…" — the jurisdiction token sits before "｜來源".
  const jm = /^[^\n]*?\*\*\s*([^｜|\n*]{1,24}?)\s*[｜|]\s*來源/m.exec(raw);
  const declared = jm && jm[1].replace(/【[^】]*】/g, '').trim();
  const jurisdiction = declared ? [declared] : JURIS.filter(([, re]) => re.test(raw)).map(([n]) => n);
  const urls = urlsIn(raw);
  return {
    labels: [...new Set(chips)],
    label_status: chips.length ? 'present' : emptyBold ? 'stripped-in-copy' : labelRule ? 'missing-in-copy' : 'none-marked',
    label_damage: emptyBold,
    label_terms: terms,
    jurisdiction: [...new Set(jurisdiction)],
    jurisdiction_from: declared ? 'declared' : 'derived',
    urls,
    source_types: [...new Set(urls.map(sourceType))]
  };
}

function refsIn(text) {
  const card = [...text.matchAll(/(?<![#\d.])卡\s*([0-9]+(?:\.[0-9]+)?)/g)].map(m => m[1]);
  const hall = [...text.matchAll(HALL_RE)].map(m => 'open' + m[1].toLowerCase());
  const doc = [...text.matchAll(/([A-Za-z0-9][\w-]*-v\d+\.md|open[a-z]+-idea-[0-9-]+\.md|[A-Za-z][\w-]*-playbook-v\d+\.md)/g)].map(m => m[1]);
  return { card: [...new Set(card)], hall: [...new Set(hall)], doc: [...new Set(doc)] };
}

const titleOf = (text, fallback) => (/^#\s+(.+)$/m.exec(text) || [])[1]?.trim() || fallback;

// Build the whole DB from [{ entry (manifest row), text }]. `prev` (the last
// DB) keeps first_ingested stable so re-ingest accretes, never resets history.
export function buildDb(inputs, { now = new Date().toISOString(), prev = null, missing = [], queue = [] } = {}) {
  const prevDocs = new Map((prev?.tables?.documents || []).map(d => [d.id, d]));
  const documents = [], cards = [], links = [];
  for (const { entry, text } of inputs) {
    const id = entry.id || `${entry.hall}/${entry.path.split('/').pop().replace(/\.md$/, '')}`;
    const parsed = parseCards(text);
    const old = prevDocs.get(id);
    const docDamage = (text.match(EMPTY_BOLD_RE) || []).length;
    const docChips = [...text.matchAll(CHIP_RE)].map(m => m[1].trim());
    const labelRule = declaresLabels(text);
    const doc = {
      id, hall: entry.hall, kind: entry.kind, title: titleOf(text, id), path: entry.path,
      vm_path: entry.vm_path || null, origin: entry.origin, created: entry.created,
      md5: md5(text), bytes: Buffer.byteLength(text), lines: text.split('\n').length,
      first_ingested: old?.first_ingested || now, ingested: now,
      changed: old ? old.md5 !== md5(text) : true,
      card_count: parsed.length, expect_cards: entry.expect_cards ?? null,
      labels: [...new Set(docChips)], label_damage: docDamage,
      label_rule: labelRule,
      label_status: docChips.length ? 'present' : docDamage ? 'stripped-in-copy' : labelRule && parsed.length ? 'missing-in-copy' : 'none-marked',
      copy_note: entry.copy_note || null,
      body: text
    };
    documents.push(doc);
    const r = refsIn(text);
    r.hall.filter(h => h !== entry.hall).forEach(h => links.push({ from: id, to: `hall:${h}`, kind: 'hall-ref' }));
    r.doc.filter(d => !entry.path.endsWith(d)).forEach(d => links.push({ from: id, to: `doc:${d}`, kind: 'doc-ref' }));
    for (const c of parsed) {
      const cid = `${id}#${c.no}`;
      const f = cardFields(c.raw, { labelRule });
      const tags = [entry.hall, c.section && c.section.replace(/^[一二三四五六七八九十]+、\s*/, '').split(/\s*[—–-]\s*/)[0]].filter(Boolean);
      cards.push({ id: cid, doc: id, hall: entry.hall, no: c.no, title: c.title, section: c.section || null,
        created: entry.created, origin: entry.origin, lines: [c.startLine, c.endLine], ...f,
        section_urls: c.sectionUrls, source_types: [...new Set([...f.urls, ...c.sectionUrls].map(sourceType))], tags, body: c.raw });
      for (const n of refsIn(c.raw.split('\n').slice(1).join('\n')).card) if (n !== c.no) links.push({ from: cid, to: `${id}#${n}`, kind: 'card-ref' });
    }
  }
  // Resolve links; anything unresolved goes to the one dangling report.
  const cardIds = new Set(cards.map(c => c.id));
  const halls = new Set(documents.map(d => d.hall));
  const docNames = new Set(documents.map(d => d.path.split('/').pop()));
  const seen = new Set();
  const uniq = links.filter(l => { const k = `${l.from}>${l.to}`; if (seen.has(k)) return false; seen.add(k); return true; });
  for (const l of uniq) {
    l.resolved = l.kind === 'card-ref' ? cardIds.has(l.to) : l.kind === 'hall-ref' ? halls.has(l.to.slice(5)) : docNames.has(l.to.slice(4));
  }
  const degree = new Map();
  for (const l of uniq) { degree.set(l.from, (degree.get(l.from) || 0) + 1); degree.set(l.to, (degree.get(l.to) || 0) + 1); }
  for (const c of cards) c.degree = degree.get(c.id) || 0;
  for (const d of documents) d.degree = (degree.get(d.id) || 0) + cards.filter(c => c.doc === d.id).reduce((s, c) => s + c.degree, 0);
  const sources = new Map();
  for (const c of cards) for (const u of new Set([...c.urls, ...c.section_urls])) {
    const s = sources.get(u) || { url: u, host: (() => { try { return new URL(u).hostname; } catch { return ''; } })(), type: sourceType(u), cards: [] };
    s.cards.push(c.id); sources.set(u, s);
  }
  const runs = [...(prev?.tables?.runs || [])];
  runs.push({ at: now, documents: documents.length, cards: cards.length, changed: documents.filter(d => d.changed).map(d => d.id) });
  return {
    schema: SCHEMA, name: 'OpenSchool canon DB', generated_at: now,
    tables: { documents, cards, links: uniq, sources: [...sources.values()], dangling: uniq.filter(l => !l.resolved), missing, queue, runs }
  };
}

// Independent re-read of each source against the DB. Returns problems [] when
// the ingest is faithful: counts match the source and the declared count,
// every chip in a card's source text is in that card's labels, every card's
// source URL survived, and nothing in the DB lacks a source file.
export function verify(db, inputs) {
  const problems = [];
  const byDoc = new Map();
  for (const c of db.tables.cards) byDoc.set(c.doc, [...(byDoc.get(c.doc) || []), c]);
  for (const { entry, text } of inputs) {
    const id = entry.id || `${entry.hall}/${entry.path.split('/').pop().replace(/\.md$/, '')}`;
    const doc = db.tables.documents.find(d => d.id === id);
    if (!doc) { problems.push(`${id}: not in DB`); continue; }
    if (doc.md5 !== md5(text)) problems.push(`${id}: DB md5 ${doc.md5} != source ${md5(text)}`);
    const srcCount = text.split('\n').filter(l => CARD_RE.test(l)).length;
    const dbCards = byDoc.get(id) || [];
    if (dbCards.length !== srcCount) problems.push(`${id}: ${dbCards.length} cards in DB, ${srcCount} card headings in source`);
    if (entry.expect_cards != null && dbCards.length !== entry.expect_cards) problems.push(`${id}: ${dbCards.length} cards in DB, ${entry.expect_cards} declared`);
    const lines = text.split('\n');
    for (const c of dbCards) {
      const raw = lines.slice(c.lines[0] - 1, c.lines[1]).join('\n');
      for (const m of raw.matchAll(CHIP_RE)) if (!c.labels.includes(m[1].trim())) problems.push(`${c.id}: label 【${m[1]}】 lost`);
      for (const u of (raw.match(/https?:\/\/\S+/g) || [])) if (!c.urls.some(x => u.startsWith(x))) problems.push(`${c.id}: source ${u.slice(0, 60)} lost`);
      const dmg = (raw.match(EMPTY_BOLD_RE) || []).length;
      if (dmg !== c.label_damage) problems.push(`${c.id}: label damage ${c.label_damage} in DB, ${dmg} in source`);
    }
  }
  const ids = new Set(inputs.map(({ entry }) => entry.id || `${entry.hall}/${entry.path.split('/').pop().replace(/\.md$/, '')}`));
  for (const d of db.tables.documents) if (!ids.has(d.id)) problems.push(`${d.id}: in DB with no source file`);
  return problems;
}

// FUTURE RULE seam: an MD under canon/sources that no manifest/queue row
// lists is a loose file — generated but not in the DB. Returns those paths.
export const looseFiles = (listed, onDisk) => { const l = new Set(listed); return onDisk.filter(f => !l.has(f)).sort(); };
