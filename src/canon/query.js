// Canon Explorer queries — pure functions over the canon DB (public/canon/canon.json).
// Every view in the Explorer is one of these run live on the DB; nothing is a
// stored number. test/canon.test.mjs runs them under node.

export const FACETS = ['hall', 'label', 'jurisdiction', 'stype', 'tag', 'origin', 'kind'];

// The values a card carries for each facet.
export function cardFacet(c, facet, docs) {
  switch (facet) {
    case 'hall': return [c.hall];
    case 'label': return [...c.labels.map(l => `【${l}】`), ...c.label_terms, `status:${c.label_status}`];
    case 'jurisdiction': return c.jurisdiction.length ? c.jurisdiction : ['—'];
    case 'stype': return c.source_types.length ? c.source_types : ['none'];
    case 'tag': return c.tags;
    case 'origin': return [c.origin];
    case 'kind': return [docs?.get(c.doc)?.kind || 'content-pack'];
    default: return [];
  }
}

const docMap = db => new Map(db.tables.documents.map(d => [d.id, d]));

// Counts of every facet value over a card set (for the facet panel).
export function facetCounts(db, cards) {
  const docs = docMap(db);
  const out = Object.fromEntries(FACETS.map(f => [f, new Map()]));
  for (const c of cards) for (const f of FACETS) for (const v of new Set(cardFacet(c, f, docs))) out[f].set(v, (out[f].get(v) || 0) + 1);
  return Object.fromEntries(FACETS.map(f => [f, [...out[f]].sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0])))]));
}

export const norm = s => String(s || '').toLowerCase().normalize('NFKC');

// filter = { q, from, to, minDegree, sort, <facet>: [values] } — values within
// a facet are OR, facets are AND (all combinable).
export function query(db, filter = {}) {
  const docs = docMap(db);
  const terms = norm(filter.q).split(/\s+/).filter(Boolean);
  let rows = db.tables.cards.filter(c => {
    for (const f of FACETS) {
      const want = filter[f];
      if (want && want.length && !cardFacet(c, f, docs).some(v => want.includes(v))) return false;
    }
    if (filter.from && c.created < filter.from) return false;
    if (filter.to && c.created > filter.to) return false;
    if (filter.minDegree && c.degree < filter.minDegree) return false;
    if (terms.length) {
      const hay = norm(`${c.title}\n${c.body}\n${c.id}`);
      if (!terms.every(t => hay.includes(t))) return false;
    }
    return true;
  });
  const sorts = {
    degree: (a, b) => b.degree - a.degree || a.id.localeCompare(b.id),
    created: (a, b) => a.created.localeCompare(b.created) || a.id.localeCompare(b.id, undefined, { numeric: true }),
    hall: (a, b) => a.hall.localeCompare(b.hall) || a.id.localeCompare(b.id, undefined, { numeric: true }),
    title: (a, b) => a.title.localeCompare(b.title),
    sources: (a, b) => (b.urls.length + b.section_urls.length) - (a.urls.length + a.section_urls.length)
  };
  rows = rows.slice().sort(sorts[filter.sort] || sorts.hall);
  return rows;
}

// Documents matching the same text query (docs without cards are searchable too).
export function queryDocs(db, filter = {}) {
  const terms = norm(filter.q).split(/\s+/).filter(Boolean);
  return db.tables.documents.filter(d => {
    if (filter.hall?.length && !filter.hall.includes(d.hall)) return false;
    if (filter.kind?.length && !filter.kind.includes(d.kind)) return false;
    if (filter.from && d.created < filter.from) return false;
    if (filter.to && d.created > filter.to) return false;
    return !terms.length || terms.every(t => norm(`${d.title}\n${d.body}`).includes(t));
  });
}

// Charts — computed from the rows, never typed in.
export function inventory(cards) {
  const m = new Map();
  for (const c of cards) m.set(c.hall, (m.get(c.hall) || 0) + 1);
  return [...m].sort((a, b) => b[1] - a[1]);
}

export function labelMix(cards) {
  const m = new Map();
  for (const c of cards) m.set(c.label_status, (m.get(c.label_status) || 0) + 1);
  return [...m].sort((a, b) => b[1] - a[1]);
}

export function growth(db, cards) {
  const byDay = new Map();
  for (const d of db.tables.documents) {
    const e = byDay.get(d.created) || { day: d.created, documents: 0, cards: 0 };
    e.documents++; byDay.set(d.created, e);
  }
  for (const c of cards) { const e = byDay.get(c.created) || { day: c.created, documents: 0, cards: 0 }; e.cards++; byDay.set(c.created, e); }
  let docs = 0, n = 0;
  return [...byDay.values()].sort((a, b) => a.day.localeCompare(b.day)).map(e => ({ ...e, totalDocuments: (docs += e.documents), totalCards: (n += e.cards) }));
}

// Link graph over the filtered cards: hall → doc → card membership plus the
// cross-reference links; dangling targets are their own (hollow) nodes.
export function graph(db, cards) {
  const ids = new Set(cards.map(c => c.id));
  const docs = new Set(cards.map(c => c.doc));
  const nodes = new Map(), edges = [];
  const add = (id, type, label, extra = {}) => { if (!nodes.has(id)) nodes.set(id, { id, type, label, ...extra }); };
  for (const c of cards) {
    add(`hall:${c.hall}`, 'hall', c.hall);
    add(c.doc, 'doc', c.doc.split('/')[1]);
    add(c.id, 'card', c.no, { title: c.title, hall: c.hall, degree: c.degree });
  }
  for (const d of docs) edges.push({ from: `hall:${d.split('/')[0]}`, to: d, kind: 'member' });
  for (const c of cards) edges.push({ from: c.doc, to: c.id, kind: 'member' });
  for (const l of db.tables.links) {
    const inFrom = ids.has(l.from) || docs.has(l.from);
    if (!inFrom) continue;
    if (!nodes.has(l.to)) add(l.to, l.resolved ? (l.to.startsWith('hall:') ? 'hall' : 'ref') : 'dangling', l.to.replace(/^(hall|doc):/, ''));
    edges.push({ from: l.from, to: l.to, kind: l.resolved ? l.kind : 'dangling' });
  }
  return { nodes: [...nodes.values()], edges };
}

// URL state <-> filter, so every view is a shareable live query.
export function toHash(view, f) {
  const p = new URLSearchParams();
  p.set('v', view);
  for (const [k, v] of Object.entries(f)) if (Array.isArray(v) ? v.length : v) p.set(k, Array.isArray(v) ? v.join('|') : v);
  return '#' + p.toString();
}
export function fromHash(hash) {
  const p = new URLSearchParams(String(hash || '').replace(/^#/, ''));
  const f = {};
  for (const fc of FACETS) if (p.get(fc)) f[fc] = p.get(fc).split('|');
  for (const k of ['q', 'from', 'to', 'sort', 'doc', 'card']) if (p.get(k)) f[k] = p.get(k);
  if (p.get('minDegree')) f.minDegree = Number(p.get('minDegree'));
  return { view: p.get('v') || 'shelf', filter: f };
}
