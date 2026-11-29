// Knitting helpers shared by the pattern and project pages: sizes in pattern text,
// amounts per size, and what the library (yarn shelf, needles) has for a pattern.
import { h } from './ui.js';
import { db } from './db.js';

export const isKnit = (r) => r?.kind === 'knit';
export const n = (v) => { const x = parseFloat(String(v ?? '').replace(',', '.')); return Number.isFinite(x) ? x : 0; };
export const fmt = (x, d = 1) => (Number.isFinite(x) ? String(+(+x).toFixed(d)).replace('.', ',') : '');

export const CATEGORIES = {
  genser: 'Genser og jakke', barn: 'Barneklede', lue: 'Lue og hals', votter: 'Vottar og vantar', sokkar: 'Sokkar og tøflar',
  sjal: 'Sjal og skjerf', heim: 'Til heimen', anna: 'Anna',
};

/** «2 år, 4 år, 6 år» → ['2 år', '4 år', '6 år'] */
export const parseSizes = (s) => String(s || '').split(/[;,]\s*|\n/).map((x) => x.trim()).filter(Boolean).slice(0, 12);
/** «200-250-250 (300)» or «200, 250, 250, 300» → [200, 250, 250, 300] */
export const parseNumbers = (s) => (String(s || '').match(/\d+(?:[.,]\d+)?/g) || []).map(n);
/** Values per size as typed, e.g. measurements «56-60-64» → ['56', '60', '64'] */
export const parseValues = (s) => (String(s || '').match(/\d+(?:[.,]\d+)?/g) || []);

/** The amount for one size; a single number counts for every size. */
export const forSize = (list = [], i = 0) => (list.length === 1 ? list[0] : list[i]);

// ---------- Size sequences in pattern text ----------
// Norwegian patterns write all sizes in one go: «Legg opp 88 (96) 104 (112) m», «88-96-104-112 m» or «88/96/104/112».
const NUM = String.raw`\d+(?:,\d+)?`;
// One size's value inside a parenthesised run: a number, a half («2½»), or a list («3,2,1,1»), optionally ending in «.».
const VAL = String.raw`(?:\d+(?:,\d+)*½?|½)\.?`;
const DASHED = new RegExp(String.raw`${NUM}(?:\s?[-–/]\s?${NUM})+`, 'g');
// «88 (96) 104 (112)» and «(90) 96 (109) 115 (122)» – the run may start with a bracket.
const PARENS = new RegExp(String.raw`(?:\(\s*${VAL}\s*\)\s*)?${VAL}(?:\s*\(\s*${VAL}\s*\)(?:\s*${VAL}(?![\d,½]))?)+|\(\s*${VAL}\s*\)\s*${VAL}(?![\d,½])`, 'g');
const NUM_G = new RegExp(NUM, 'g');
const VAL_G = new RegExp(VAL, 'g');

/** Split a line into plain text and size sequences that have exactly `k` values. */
export function sizeRuns(line, k) {
  if (k < 2) return [{ text: line }];
  const hits = [];
  for (const rx of [PARENS, DASHED]) {
    rx.lastIndex = 0;
    let m;
    while ((m = rx.exec(line))) {
      const tokRx = rx === PARENS ? VAL_G : NUM_G;
      let nums = m[0].match(tokRx);
      const start = m.index;
      let end = m.index + m[0].length;
      // «88 (96) 104 (112) 4 cm»: a trailing number after the last size is not a size.
      if (rx === PARENS && nums.length > k) {
        tokRx.lastIndex = 0; let cut = 0, c = 0, mm;
        while ((mm = tokRx.exec(m[0])) && c < k) { cut = mm.index + mm[0].length; c++; }
        const close = /^\s*\)/.exec(m[0].slice(cut));
        nums = nums.slice(0, k); end = start + cut + (close ? close[0].length : 0);
      }
      nums = nums.map((x) => x.replace(/\.$/, ''));
      if (nums.length === k && !hits.some((x) => start < x.end && end > x.start)) hits.push({ start, end, nums });
    }
  }
  hits.sort((a, b) => a.start - b.start);
  const out = [];
  let pos = 0;
  for (const x of hits) {
    if (x.start > pos) out.push({ text: line.slice(pos, x.start) });
    out.push({ text: line.slice(x.start, x.end), nums: x.nums });
    pos = x.end;
  }
  if (pos < line.length) out.push({ text: line.slice(pos) });
  return out;
}

/** Pattern text with the chosen size picked out. «## » = heading, «• » = bullet. */
export function sizedText(text = '', sizes = [], pick = 0) {
  const k = sizes.length;
  const line = (s) => sizeRuns(s, k).map((r) => (r.nums
    ? h('span', { class: 'size-run', title: r.text }, h('mark', { class: 'size-pick' }, r.nums[pick] ?? r.text),
        h('span', { class: 'size-all' }, ` (${r.nums.map((x, i) => (i === pick ? `[${x}]` : x)).join(' · ')})`))
    : r.text));
  const out = [];
  let list = null;
  for (const raw of String(text).split('\n')) {
    const s = raw.trimEnd();
    if (/^##\s/.test(s)) { list = null; out.push(h('h3', {}, line(s.replace(/^##\s+/, '')))); continue; }
    if (/^[•\-*]\s/.test(s)) { if (!list) { list = h('ul', {}); out.push(list); } list.append(h('li', {}, line(s.replace(/^[•\-*]\s+/, '')))); continue; }
    list = null;
    if (s.trim()) out.push(h('p', {}, line(s)));
  }
  return h('div', { class: 'knit-text' }, out);
}

// ---------- Library ----------

/** mm → what she has in that size, from interchangeable sets and fixed needles. */
export function needleSizes(needles) {
  const KIND_ONE = { circular: 'rundpinne', dpn: 'strømpepinnar', straight: 'rette pinnar', crochet: 'heklenål' };
  const sizes = new Map();
  const add = (mm, text, item) => { if (!mm) return; const k = +(+mm).toFixed(2); if (!sizes.has(k)) sizes.set(k, []); sizes.get(k).push({ text, item }); };
  for (const x of needles) {
    if (x.kind === 'set') for (const t of x.tipsMm || []) add(t, `tuppar i ${x.name || 'settet'}`, x);
    else if (x.count !== 0 && KIND_ONE[x.kind]) add(x.mm, `${KIND_ONE[x.kind]}${x.cm ? ` ${fmt(x.cm, 0)} cm` : ''}`, x);
  }
  return sizes;
}

export async function libraryContext() {
  const [yarns, stock, needles] = await Promise.all([db.all('yarns'), db.all('yarnStock'), db.all('needles')]);
  return { yarns, stock, needles, sizes: needleSizes(needles) };
}

const fold = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').trim();

/** The yarn on the shelf a pattern's yarn row means: linked, else the same name. */
export function shelfYarn(row, lib) {
  if (row.yarnId) { const y = lib.yarns.find((x) => x.id === row.yarnId); if (y) return y; }
  const want = fold(row.yarnName);
  if (!want) return null;
  return lib.yarns.find((y) => fold(y.name) === want || fold(`${y.brand} ${y.name}`) === want)
    || lib.yarns.find((y) => want.includes(fold(y.name)) && fold(y.name).length > 3) || null;
}

/** Grams needed of a yarn row in a size (balls converted with the shelf yarn's ball weight). */
export function gramsNeeded(row, sizeIndex, yarn) {
  const v = forSize(row.amounts, sizeIndex);
  if (!v) return null;
  if (row.unit === 'nøste') return yarn?.ballGrams ? v * yarn.ballGrams : null;
  return v;
}

export function amountLabel(row, sizeIndex) {
  const v = forSize(row.amounts, sizeIndex);
  if (!v) return '';
  return row.unit === 'nøste' ? `${fmt(v)} nøste` : `${fmt(v, 0)} g`;
}

/**
 * What she has for a pattern in a size.
 * yarns: [{row, yarn, need, have, ok}] – ok true/false, or null when it can't be told.
 * needles: [{row, matches, ok}]
 */
export function readiness(pattern, sizeIndex, lib, chosenStock = {}) {
  // Nothing registered yet (no yarn, or no needles) means nothing to compare against:
  // skip that half rather than report everything as missing.
  const yarns = !lib.yarns.length ? [] : (pattern.yarns || []).map((row) => {
    const yarn = shelfYarn(row, lib);
    const need = gramsNeeded(row, sizeIndex, yarn);
    const picked = chosenStock[row.id] ? lib.stock.find((k) => k.id === chosenStock[row.id]) : null;
    const have = picked ? picked.grams || 0 : yarn ? lib.stock.filter((k) => k.yarnId === yarn.id).reduce((a, k) => a + (k.grams || 0), 0) : 0;
    const ok = !yarn ? false : need == null ? null : have >= need;
    return { row, yarn, need, have, picked, ok };
  });
  const needles = !lib.needles.length ? [] : (pattern.needles || []).filter((x) => x.mm).map((row) => {
    const matches = lib.sizes.get(+(+row.mm).toFixed(2)) || [];
    return { row, matches, ok: matches.length > 0 };
  });
  const all = [...yarns, ...needles];
  const state = !all.length ? 'none' : all.every((x) => x.ok === true) ? 'ok' : all.some((x) => x.ok === false) ? 'short' : 'check';
  return { yarns, needles, state };
}

export const READY_TEXT = { ok: ['Du har det du treng', 'ready-ok'], check: ['Bør sjekkast', 'ready-check'], short: ['Manglar noko', 'ready-short'], none: ['', ''] };

/** Readiness as a small card. */
export function readinessCard(rd, { sizeLabel = '' } = {}) {
  if (rd.state === 'none') return null;
  const [title, cls] = READY_TEXT[rd.state];
  const yarnLine = (x) => {
    const name = x.row.label ? `${x.row.label}: ` : '';
    const what = x.picked ? `${x.yarn?.name || x.row.yarnName} ${x.picked.colourName || ''}`.trim() : x.yarn ? x.yarn.name : x.row.yarnName || 'garn';
    if (!x.yarn) return `${name}${what} – ikkje i garnhylla`;
    if (x.need == null) return `${name}${what} – har ${fmt(x.have, 0)} g${x.row.unit === 'nøste' ? ' (oppgje gram per nøste i garnhylla for å samanlikne)' : ''}`;
    return `${name}${what} – treng ${fmt(x.need, 0)} g, har ${fmt(x.have, 0)} g${x.ok ? ' ✓' : ''}`;
  };
  const needleLine = (x) => `${x.row.label || 'Pinne'} ${fmt(x.row.mm, 2)} mm${x.row.cm ? ` (${fmt(x.row.cm, 0)} cm)` : ''} – ${x.ok ? `har: ${x.matches.map((m) => m.text).join(', ')}` : 'manglar'}`;
  return h('section', { class: `readiness ${cls}` },
    h('p', { class: 'readiness-title' }, title + (sizeLabel ? ` (${sizeLabel})` : '')),
    rd.yarns.length ? h('ul', { class: 'plain small' }, rd.yarns.map((x) => h('li', { class: x.ok === false ? 'short' : '' }, yarnLine(x)))) : null,
    rd.needles.length ? h('ul', { class: 'plain small' }, rd.needles.map((x) => h('li', { class: x.ok ? '' : 'short' }, needleLine(x)))) : null,
    h('p', { class: 'small muted' }, 'Ut frå garnhylla og pinnane i biblioteket. Berre eit råd.'));
}

/** Copy of the pattern kept in the project, so later edits to the pattern don't move her counters. */
export function snapshotOf(p) {
  return {
    recipeName: p.name, sizes: [...(p.sizes || [])], gauge: p.gauge || '',
    yarns: (p.yarns || []).map((x) => ({ ...x, amounts: [...(x.amounts || [])] })),
    needles: (p.needles || []).map((x) => ({ ...x })),
    measures: (p.measures || []).map((x) => ({ ...x, values: [...(x.values || [])] })),
    sections: (p.sections || []).map((x) => ({ ...x })),
  };
}

/** Progress of a knitting project: sections done. */
export function knitProgress(p) {
  const secs = p.snapshot?.sections || [];
  const done = new Set(p.done || []);
  const comps = secs.map((s) => ({ ...s, total: 1, done: done.has(s.id) ? 1 : 0, complete: done.has(s.id) }));
  return {
    comps, finished: comps.filter((c) => c.complete).length, count: comps.length,
    next: comps.find((c) => !c.complete) || null, nextItem: null,
    allDone: comps.length > 0 && comps.every((c) => c.complete),
  };
}
