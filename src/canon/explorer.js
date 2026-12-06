// Canon Explorer — Hector's reading room for the school DB.
// Every view is a live query on canon.json via ./query.js; numbers follow the filter.
import '@dawn-studio/astryx-svelte/themes/dawn.css';
import '../astryx-scope.css';
import './explorer.css';
import { FACETS, facetCounts, query, queryDocs, inventory, labelMix, growth, graph, toHash, fromHash } from './query.js';
import { render, inline } from './md.js';

const $ = (s, el = document) => el.querySelector(s);
const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const ICON = {
  shelf: '<path d="m16 6 4 14"/><path d="M12 6v14"/><path d="M8 8v12"/><path d="M4 4v16"/>',
  timeline: '<path d="M22 12h-4l-3 9L9 3l-3 9H2"/>',
  graph: '<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 13.5 6.8 4"/><path d="m15.4 6.5-6.8 4"/>',
  charts: '<path d="M3 3v18h18"/><path d="M18 17V9"/><path d="M13 17V5"/><path d="M8 17v-3"/>',
  table: '<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M3 9h18"/><path d="M3 15h18"/><path d="M12 3v18"/>',
  integrity: '<path d="M20 13c0 5-3.5 7.5-7.7 9a1 1 0 0 1-.6 0C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.2-2.7a1.2 1.2 0 0 1 1.6 0C14.5 3.8 17 5 19 5a1 1 0 0 1 1 1z"/><path d="M12 8v4"/><path d="M12 16h.01"/>',
  back: '<path d="m12 19-7-7 7-7"/><path d="M19 12H5"/>'
};
const icon = (k, label) => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${ICON[k]}</svg>${label ? `<span class="sr">${esc(label)}</span>` : ''}`;

const VIEWS = [['shelf', '書架 Shelf'], ['timeline', '時間線 Timeline'], ['graph', '連結圖 Link graph'], ['charts', '圖表 Charts'], ['table', '原始表 Table'], ['integrity', '核數 Integrity']];
const FACET_NAME = { hall: '館 Hall', label: '真理標籤 Label', jurisdiction: '司法管轄 Jurisdiction', stype: '來源類型 Source type', tag: '題目 Topic', origin: '出處 Origin', kind: '類別 Kind' };
const STATUS = {
  present: ['✓', '標籤齊 labels present'],
  'stripped-in-copy': ['⌀', '標籤喺呢份副本被刪 stripped in this copy'],
  'missing-in-copy': ['!', '應有標籤但副本冇 missing in this copy'],
  'none-marked': ['–', '冇標籤規則 none marked']
};
const statusChip = s => `<span class="chip st-${esc(s)}" title="${esc(STATUS[s]?.[1] || s)}"><b aria-hidden="true">${STATUS[s]?.[0] || '?'}</b> ${esc(STATUS[s]?.[1].split(' ')[0] || s)}</span>`;

let DB = null;
let state = fromHash(location.hash);

function go(view, filter = state.filter) { location.hash = toHash(view, filter); }
window.addEventListener('hashchange', () => { state = fromHash(location.hash); draw(); });

async function boot() {
  try {
    const res = await fetch('./canon.json', { cache: 'no-cache' });
    if (!res.ok) throw new Error(`canon.json HTTP ${res.status}`);
    DB = await res.json();
    if (!DB?.tables?.cards) throw new Error('canon.json has no cards table');
  } catch (e) {
    // No silent breakage: say the DB did not load, never show an empty canon.
    const main = $('#main'); main.removeAttribute('aria-busy');
    main.innerHTML = `<p class="err" role="alert">典藏資料庫未能載入 The canon DB did not load — ${esc(e.message)}</p>`;
    return;
  }
  $('#main').removeAttribute('aria-busy');
  draw();
}

function draw() {
  const f = state.filter;
  const cards = query(DB, f);
  const docs = queryDocs(DB, f);
  const t = DB.tables;
  $('#stats').innerHTML = [
    [cards.length, `/ ${t.cards.length} 張卡 cards`], [docs.length, `/ ${t.documents.length} 份文件 docs`],
    [t.links.length, '條連結 links'], [t.dangling.length, '條斷鏈 dangling'], [t.missing.length, '份未入庫 missing seeds']
  ].map(([n, l]) => `<div class="stat"><strong>${n}</strong><span>${esc(l)}</span></div>`).join('');
  $('#tabs').innerHTML = VIEWS.map(([k, l]) => `<button type="button" class="tab" aria-pressed="${state.view === k}" aria-label="${esc(l)}" title="${esc(l)}" data-view="${k}">${icon(k)}</button>`).join('');
  drawFacets(cards);
  const main = $('#main');
  const v = state.view;
  if (v === 'doc') main.innerHTML = docView(f.doc);
  else if (v === 'card') main.innerHTML = cardView(f.card);
  else main.innerHTML = `<h2 class="viewtitle">${esc(VIEWS.find(x => x[0] === v)?.[1] || '')}</h2>` + ({ shelf, timeline, graph: graphView, charts, table, integrity }[v] || shelf)(cards, docs);
  if (v === 'graph') layoutGraph(cards);
}

function drawFacets(cards) {
  const f = state.filter;
  const counts = facetCounts(DB, cards);
  const all = facetCounts(DB, DB.tables.cards);
  $('#q').value = f.q || '';
  $('#from').value = f.from || ''; $('#to').value = f.to || '';
  $('#sort').value = f.sort || 'hall';
  $('#minDegree').value = f.minDegree || '';
  $('#facets').innerHTML = FACETS.map(k => {
    const now = new Map(counts[k]);
    const sel = f[k] || [];
    return `<details class="facet" ${sel.length || ['hall', 'label'].includes(k) ? 'open' : ''}><summary>${esc(FACET_NAME[k])}${sel.length ? ` <span class="n">${sel.length}</span>` : ''}</summary>` +
      all[k].map(([val]) => `<label class="fv"><input type="checkbox" data-facet="${k}" value="${esc(val)}" ${sel.includes(val) ? 'checked' : ''}><span>${esc(val)}</span><em>${now.get(val) || 0}</em></label>`).join('') + '</details>';
  }).join('');
}

function cardTile(c) {
  return `<a class="card" href="${toHash('card', { ...state.filter, card: c.id })}">
    <div class="meta"><span class="hall">${esc(c.hall)}</span> <span>卡 ${esc(c.no)}</span>${c.degree ? ` <span title="links">⟷ ${c.degree}</span>` : ''}</div>
    <div class="ttl">${esc(c.title)}</div>
    <div class="chips">${statusChip(c.label_status)}${c.labels.map(l => `<span class="chip label">【${esc(l)}】</span>`).join('')}${c.label_terms.slice(0, 3).map(l => `<span class="chip term">${esc(l)}</span>`).join('')}${c.jurisdiction.slice(0, 2).map(j => `<span class="chip juris">${esc(j)}</span>`).join('')}</div>
  </a>`;
}

function shelf(cards, docs) {
  const byHall = new Map();
  for (const c of cards) byHall.set(c.hall, [...(byHall.get(c.hall) || []), c]);
  const cardless = docs.filter(d => !d.card_count);
  return [...byHall].map(([h, cs]) => `<section class="hallrow"><h3>${esc(h)} <span class="n">${cs.length}</span></h3><div class="grid">${cs.map(cardTile).join('')}</div></section>`).join('') +
    (cardless.length ? `<section class="hallrow"><h3>系統典籍 System canon &amp; founding <span class="n">${cardless.length}</span></h3><div class="grid">${cardless.map(d => `<a class="card doc" href="${toHash('doc', { ...state.filter, doc: d.id })}"><div class="meta"><span class="hall">${esc(d.hall)}</span> <span>${esc(d.kind)}</span></div><div class="ttl">${esc(d.title)}</div><div class="chips"><span class="chip">${d.lines} lines</span><span class="chip">${esc(d.created)}</span></div></a>`).join('')}</div></section>` : '') +
    `<section class="hallrow"><h3>文件 Documents</h3><ul class="doclist">${docs.map(d => `<li><a href="${toHash('doc', { ...state.filter, doc: d.id })}">${esc(d.title)}</a> <span class="muted">${esc(d.id)} · ${d.card_count} cards</span></li>`).join('')}</ul></section>` || '<p class="muted">冇結果 No match.</p>';
}

function bars(rows, { unit = '', max } = {}) {
  const m = max || Math.max(1, ...rows.map(r => r[1]));
  const h = rows.length * 30 + 8;
  return `<svg class="chart" viewBox="0 0 520 ${h}" role="img">${rows.map(([k, v], i) => `<g transform="translate(0 ${i * 30 + 4})"><text x="150" y="17" text-anchor="end" class="lbl">${esc(k)}</text><rect x="158" y="3" height="20" rx="4" width="${Math.max(2, (v / m) * 320)}" class="bar"/><text x="${164 + (v / m) * 320}" y="18" class="val">${v}${unit}</text></g>`).join('')}</svg>`;
}

function growthChart(g) {
  if (!g.length) return '';
  const W = 520, H = 200, P = 34, maxC = Math.max(1, ...g.map(x => x.totalCards));
  const x = i => P + (g.length === 1 ? (W - 2 * P) / 2 : i * (W - 2 * P) / (g.length - 1));
  const y = v => H - P - v / maxC * (H - 2 * P);
  const pts = g.map((e, i) => `${x(i)},${y(e.totalCards)}`).join(' ');
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img"><line x1="${P}" y1="${H - P}" x2="${W - P}" y2="${H - P}" class="axis"/><polyline points="${pts}" class="line"/>${g.map((e, i) => `<circle cx="${x(i)}" cy="${y(e.totalCards)}" r="4" class="pt"/><text x="${x(i)}" y="${H - 12}" text-anchor="middle" class="lbl">${esc(e.day.slice(5))}</text><text x="${x(i)}" y="${y(e.totalCards) - 9}" text-anchor="middle" class="val">${e.totalCards}</text>`).join('')}</svg>`;
}

function timeline(cards) {
  const g = growth(DB, cards);
  return `<p class="muted">按入典日期累計（來自 DB 嘅 created 欄）· Cumulative canon by created date — the DB's own field.</p>${growthChart(g)}` +
    g.map(e => `<section class="hallrow"><h3>${esc(e.day)} <span class="n">+${e.cards} cards · +${e.documents} docs</span></h3><div class="grid">${cards.filter(c => c.created === e.day).map(cardTile).join('')}</div></section>`).join('');
}

function charts(cards) {
  const inv = inventory(cards), mix = labelMix(cards).map(([k, v]) => [STATUS[k]?.[1].split(' ')[0] || k, v]);
  const st = facetCounts(DB, cards).stype, ju = facetCounts(DB, cards).jurisdiction.slice(0, 10);
  const deg = [...DB.tables.documents].map(d => [d.id.split('/')[1] === 'content-pack-v1' ? d.hall : d.id.split('/')[1], d.degree]).sort((a, b) => b[1] - a[1]).slice(0, 10);
  return `<div class="chartgrid">
    <figure><figcaption>館藏 Inventory — cards per hall</figcaption>${bars(inv)}</figure>
    <figure><figcaption>標籤狀態 Label mix</figcaption>${bars(mix)}</figure>
    <figure><figcaption>來源類型 Source types (cards citing)</figcaption>${bars(st)}</figure>
    <figure><figcaption>司法管轄 Jurisdiction</figcaption>${bars(ju)}</figure>
    <figure><figcaption>連結密度 Link density — most connected documents</figcaption>${bars(deg)}</figure>
    <figure><figcaption>增長 Growth</figcaption>${growthChart(growth(DB, cards))}</figure>
  </div><p class="muted">每個數都係由 canon.json 即時計 · Every number is computed live from canon.json (${esc(DB.generated_at)}).</p>`;
}

function table(cards) {
  const cols = [['id', 'ID'], ['hall', 'hall'], ['no', '卡'], ['title', 'title'], ['label_status', 'label'], ['labels', 'chips'], ['label_terms', 'terms'], ['jurisdiction', 'juris'], ['source_types', 'stype'], ['degree', 'links'], ['created', 'created'], ['origin', 'origin']];
  const s = state.filter.sort || 'hall';
  return `<div class="tablewrap"><table class="raw"><thead><tr>${cols.map(([k, l]) => `<th><button type="button" data-sort="${k}" aria-pressed="${s === k}">${esc(l)}</button></th>`).join('')}</tr></thead><tbody>${cards.map(c => `<tr>${cols.map(([k]) => `<td>${k === 'title' ? `<a href="${toHash('card', { ...state.filter, card: c.id })}">${esc(c.title)}</a>` : esc(Array.isArray(c[k]) ? c[k].join(', ') : c[k])}</td>`).join('')}</tr>`).join('')}</tbody></table></div><p class="muted">${cards.length} rows · <a href="./canon.json" download>canon.json</a></p>`;
}

function integrity() {
  const t = DB.tables;
  const dmg = t.documents.filter(d => d.label_status !== 'present' && d.label_rule);
  return `<h3>斷鏈報告 Dangling links <span class="n">${t.dangling.length}</span></h3><p class="muted">引用咗但目標未入庫 · referenced, target not in the DB yet.</p>
    <ul class="doclist">${t.dangling.map(l => `<li><code>${esc(l.from)}</code> → <code>${esc(l.to)}</code> <span class="muted">${esc(l.kind)}</span></li>`).join('')}</ul>
    <h3>未入庫種子 Known-missing seeds <span class="n">${t.missing.length}</span></h3><p class="muted">喺 Muse VM，未鏡像到呢度 · on the Muse VM, not yet mirrored here.</p>
    <ul class="doclist">${t.missing.map(m => `<li><code>${esc(m.vm_path)}</code> <span class="chip">${esc(m.hall)}</span> <span class="muted">${esc(m.why)}</span></li>`).join('')}</ul>
    <h3>標籤受損 Label damage <span class="n">${dmg.length}</span></h3><p class="muted">文件有標籤規則，但呢份副本冇標籤 · the document has a label rule but this copy carries no chips — re-ingest from the VM original.</p>
    <ul class="doclist">${dmg.map(d => `<li><a href="${toHash('doc', { doc: d.id })}">${esc(d.id)}</a> ${statusChip(d.label_status)} <span class="muted">${d.label_damage} empty markers · ${esc(d.copy_note || '')}</span></li>`).join('')}</ul>
    <h3>入庫紀錄 Ingest runs</h3><ul class="doclist">${t.runs.map(r => `<li>${esc(r.at)} — ${r.documents} docs, ${r.cards} cards${r.changed.length ? `, changed: ${esc(r.changed.join(', '))}` : ''}</li>`).join('')}</ul>`;
}

// ---- link graph: a small force layout, SVG, no library ----
function graphView() {
  return `<p class="muted">館 → 文件 → 卡；橙線 = 交叉引用，虛線 = 斷鏈 · hall → document → card; accent = cross-reference, dashed = dangling.</p><svg id="g" class="graph" viewBox="0 0 900 640" role="img" aria-label="link graph"></svg>`;
}
function layoutGraph(cards) {
  const { nodes, edges } = graph(DB, cards);
  const svg = $('#g'); if (!svg) return;
  const W = 900, H = 640, idx = new Map(nodes.map((n, i) => [n.id, i]));
  nodes.forEach((n, i) => { const a = i * 2.399; const r = 40 + 7 * Math.sqrt(i); n.x = W / 2 + r * Math.cos(a); n.y = H / 2 + r * Math.sin(a); n.vx = n.vy = 0; });
  const E = edges.filter(e => idx.has(e.from) && idx.has(e.to)).map(e => ({ ...e, a: nodes[idx.get(e.from)], b: nodes[idx.get(e.to)] }));
  for (let it = 0; it < 260; it++) {
    const k = 1 - it / 260;
    for (let i = 0; i < nodes.length; i++) for (let j = i + 1; j < nodes.length; j++) {
      const a = nodes[i], b = nodes[j]; let dx = a.x - b.x, dy = a.y - b.y; const d2 = dx * dx + dy * dy + 0.01;
      if (d2 > 40000) continue; const f = 260 / d2; a.vx += dx * f; a.vy += dy * f; b.vx -= dx * f; b.vy -= dy * f;
    }
    for (const e of E) { const dx = e.b.x - e.a.x, dy = e.b.y - e.a.y, d = Math.hypot(dx, dy) || 1, want = e.kind === 'member' ? (e.a.type === 'hall' ? 70 : 34) : 120, f = (d - want) * 0.02; e.a.vx += dx / d * f; e.a.vy += dy / d * f; e.b.vx -= dx / d * f; e.b.vy -= dy / d * f; }
    for (const n of nodes) { n.vx += (W / 2 - n.x) * 0.002; n.vy += (H / 2 - n.y) * 0.002; n.x = Math.max(12, Math.min(W - 12, n.x + n.vx * k)); n.y = Math.max(12, Math.min(H - 12, n.y + n.vy * k)); n.vx *= 0.5; n.vy *= 0.5; }
  }
  const R = n => n.type === 'hall' ? 13 : n.type === 'doc' ? 8 : n.type === 'card' ? 3 + Math.min(5, n.degree || 0) : 6;
  svg.innerHTML = E.map(e => `<line x1="${e.a.x.toFixed(1)}" y1="${e.a.y.toFixed(1)}" x2="${e.b.x.toFixed(1)}" y2="${e.b.y.toFixed(1)}" class="e ${e.kind}"/>`).join('') +
    nodes.map(n => `<g class="n ${n.type}" ${n.type === 'card' ? `data-card="${esc(n.id)}"` : n.type === 'doc' ? `data-doc="${esc(n.id)}"` : ''}><circle cx="${n.x.toFixed(1)}" cy="${n.y.toFixed(1)}" r="${R(n)}"><title>${esc(n.title || n.id)}</title></circle>${n.type !== 'card' ? `<text x="${(n.x + R(n) + 3).toFixed(1)}" y="${(n.y + 4).toFixed(1)}">${esc(n.label)}</text>` : ''}</g>`).join('');
}

// ---- official record views ----
function docView(id) {
  const d = DB.tables.documents.find(x => x.id === id);
  if (!d) return '<p>Not found.</p>';
  const cs = DB.tables.cards.filter(c => c.doc === id);
  const sec = new Map(); cs.forEach(c => sec.set(c.section || '—', (sec.get(c.section || '—') || 0) + 1));
  return `<article class="record">
    <a class="back" href="${toHash('shelf', { ...state.filter, doc: undefined })}">${icon('back', 'back')}</a>
    <header class="mast"><div class="seal">OpenSchool · Canon<br><small>官方典藏紀錄 Official record</small></div><h1>${esc(d.title)}</h1>
      <div class="chips">${statusChip(d.label_status)}<span class="chip">${esc(d.hall)}</span><span class="chip">${esc(d.kind)}</span>${d.labels.map(l => `<span class="chip label">【${esc(l)}】</span>`).join('')}</div></header>
    <dl class="facts">${[['ID', d.id], ['入典 Created', d.created], ['出處 Origin', d.origin], ['原件 VM original', d.vm_path || '—'], ['副本 Copy', d.path], ['MD5', d.md5], ['卡 Cards', d.card_count + (d.expect_cards != null ? ` (declared ${d.expect_cards})` : '')], ['連結 Link degree', d.degree], ['首次入庫 First ingested', d.first_ingested], ['備註 Note', d.copy_note || '—']].map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>
    ${cs.length ? `<figure><figcaption>本文件卡數（按章）Cards per section — from the DB</figcaption>${bars([...sec])}</figure>` : ''}
    <div class="body">${render(d.body)}</div></article>`;
}

function cardView(id) {
  const c = DB.tables.cards.find(x => x.id === id);
  if (!c) return '<p>Not found.</p>';
  const out = DB.tables.links.filter(l => l.from === id), inn = DB.tables.links.filter(l => l.to === id);
  const link = x => DB.tables.cards.some(k => k.id === x) ? `<a href="${toHash('card', { ...state.filter, card: x })}">${esc(x)}</a>` : `<code>${esc(x)}</code>`;
  return `<article class="record">
    <a class="back" href="${toHash('shelf', { ...state.filter, card: undefined })}">${icon('back', 'back')}</a>
    <header class="mast"><div class="seal">OpenSchool · Canon<br><small>${esc(c.hall)} · 卡 ${esc(c.no)}</small></div><h1>${esc(c.title)}</h1></header>
    <dl class="facts">
      <dt>標籤狀態 Label status</dt><dd>${statusChip(c.label_status)}</dd>
      <dt>標籤 Labels</dt><dd>${c.labels.length ? c.labels.map(l => `<span class="chip label">【${esc(l)}】</span>`).join('') : '—'}</dd>
      <dt>標籤用語 Label terms in text</dt><dd>${c.label_terms.map(l => `<span class="chip term">${esc(l)}</span>`).join('') || '—'}</dd>
      <dt>司法管轄 Jurisdiction</dt><dd>${esc(c.jurisdiction.join(', ') || '—')} <span class="muted">(${esc(c.jurisdiction_from)})</span></dd>
      <dt>來源 Sources</dt><dd>${[...c.urls.map(u => [u, '']), ...c.section_urls.map(u => [u, ' (section)'])].map(([u, s]) => `<div><a href="${esc(u)}" target="_blank" rel="noopener">${esc(u)}</a><span class="muted">${s}</span></div>`).join('') || '—'}</dd>
      <dt>文件 Document</dt><dd><a href="${toHash('doc', { doc: c.doc })}">${esc(c.doc)}</a> · lines ${c.lines[0]}–${c.lines[1]}</dd>
      <dt>連出 Links out</dt><dd>${out.map(l => link(l.to) + (l.resolved ? '' : ' <span class="chip st-missing-in-copy">斷 dangling</span>')).join('<br>') || '—'}</dd>
      <dt>連入 Links in</dt><dd>${inn.map(l => link(l.from)).join('<br>') || '—'}</dd>
    </dl>
    <div class="body">${render(c.body)}</div></article>`;
}

// ---- controls ----
document.addEventListener('click', e => {
  const tab = e.target.closest('[data-view]');
  if (tab) { go(tab.dataset.view, { ...state.filter, doc: undefined, card: undefined }); return; }
  const s = e.target.closest('[data-sort]');
  if (s) { go(state.view, { ...state.filter, sort: s.dataset.sort === 'degree' ? 'degree' : ['created', 'title', 'hall'].includes(s.dataset.sort) ? s.dataset.sort : 'hall' }); return; }
  const n = e.target.closest('[data-card],[data-doc]');
  if (n && n.closest('#g')) go(n.dataset.card ? 'card' : 'doc', { ...state.filter, ...(n.dataset.card ? { card: n.dataset.card } : { doc: n.dataset.doc }) });
});
document.addEventListener('change', e => {
  const cb = e.target.closest('[data-facet]');
  if (cb) {
    const k = cb.dataset.facet, cur = new Set(state.filter[k] || []);
    cb.checked ? cur.add(cb.value) : cur.delete(cb.value);
    go(['doc', 'card'].includes(state.view) ? 'shelf' : state.view, { ...state.filter, [k]: [...cur] });
  }
  if (['from', 'to', 'sort', 'minDegree'].includes(e.target.id)) go(state.view, { ...state.filter, [e.target.id]: e.target.value || undefined });
});
let timer;
$('#q').addEventListener('input', e => { clearTimeout(timer); timer = setTimeout(() => go(['doc', 'card'].includes(state.view) ? 'shelf' : state.view, { ...state.filter, q: e.target.value }), 200); });
$('#reset').addEventListener('click', () => go(state.view === 'doc' || state.view === 'card' ? 'shelf' : state.view, {}));

boot().catch(err => { $('#main').innerHTML = `<p class="err">DB 讀唔到 · could not load canon.json: ${esc(err.message)}</p>`; });
export { inline };
