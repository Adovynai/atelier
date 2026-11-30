// Shared domain logic: recipe materials and components, project snapshots,
// bead estimates, readiness and shopping suggestions.
import { db, slugRole } from './db.js';
import { knitProgress } from './knit.js';
import { getSettings, saveSettings } from './store.js';

export const LEVELS = { full: 'Full', half: 'Halv', low: 'Lite', empty: 'Tom', unknown: 'Ukjend' };
const LEVEL_FACTOR = { full: 1, half: 0.5, low: 0.15, empty: 0 };
export const num = (n, d = 1) => (Math.round(n * 10 ** d) / 10 ** d).toString().replace('.', ',');
export const fmtLen = (cm) => (cm >= 100 ? `${num(cm / 100)} m` : `${Math.round(cm)} cm`);

// ---------- Recipes ----------

/** Fallback for recipes with only free-text amounts: "kvit 5 g · grøn 2 g". */
export function parseBeads(text = '') {
  const acc = new Map();
  const re = /([A-Za-zÆØÅæøåÉé][A-Za-zÆØÅæøåÉé \-]*?)\s+(\d+(?:[.,]\d+)?)\s*g\b/g;
  let m;
  while ((m = re.exec(text))) {
    const color = m[1].trim().toLowerCase();
    if (!color || color === 'ca' || color === 'mm') continue;
    acc.set(color, (acc.get(color) || 0) + parseFloat(m[2].replace(',', '.')));
  }
  return [...acc].map(([color, grams]) => ({ color, grams }));
}

/** Material roles per unit: [{role, label, color, gramsPerUnit}]. */
export function materialsOf(r) {
  if (r?.materials?.length) return r.materials;
  const list = r?.beadList?.length ? r.beadList : parseBeads(r?.beads);
  return list.map((b) => ({ role: slugRole(b.color), label: b.color, color: b.color, gramsPerUnit: +b.grams || 0 }));
}

/** Split steps text into sections on "## " headings. */
function sections(steps = '') {
  const out = [];
  let cur = null;
  for (const line of steps.split('\n')) {
    const m = line.trim().match(/^##\s+(.*)/);
    if (m) { cur = { name: m[1].trim(), body: [] }; out.push(cur); } else if (cur) cur.body.push(line); else if (line.trim()) {
      cur = { name: 'Framgangsmåte', body: [line] }; out.push(cur);
    }
  }
  return out.map((s) => ({ name: s.name, instructions: s.body.join('\n').trim() }));
}

/**
 * Components of one unit (one flower, one stem). Structured `components` if the
 * recipe has them, else derived from "##" sections (quantity 1 each). Bouquets:
 * one component per flower recipe.
 */
export function componentsOf(r) {
  if (!r) return [];
  if (r.parts?.length) {
    return r.parts.map((p) => ({ id: `f-${p.recipeId}`, name: p.name, qtyPerUnit: p.qty || 1, recipeId: p.recipeId, facts: [], roles: [], instructions: '' }));
  }
  if (r.components?.length) return r.components.map((c) => ({ qtyPerUnit: 1, facts: [], roles: [], ...c }));
  const seen = new Set();
  return sections(r.steps).map((s, i) => {
    let id = slugRole(s.name) || `del-${i + 1}`;
    while (seen.has(id)) id += '-2';
    seen.add(id);
    return { id, name: s.name, qtyPerUnit: 1, facts: [], roles: [], instructions: s.instructions, derived: true };
  });
}

export const supplyNeedsOf = (r) => r?.supplyNeeds || [];

/**
 * Everything a project needs to stay stable if the recipe changes later:
 * components, materials per unit (bouquets: summed from their flowers), supply needs.
 */
export async function snapshotFor(r) {
  let materials = materialsOf(r);
  let supplyNeeds = supplyNeedsOf(r);
  if (r.parts?.length) {
    const acc = new Map();
    for (const part of r.parts) {
      const sub = await db.get('recipes', part.recipeId);
      if (!sub) continue;
      for (const m of materialsOf(sub)) {
        const key = slugRole(m.color || m.label);
        const x = acc.get(key) || { role: key, label: m.color || m.label, color: m.color || m.label, gramsPerUnit: 0 };
        x.gramsPerUnit += (m.gramsPerUnit || 0) * (part.qty || 1);
        acc.set(key, x);
      }
      supplyNeeds = supplyNeeds.concat(supplyNeedsOf(sub));
    }
    materials = [...acc.values()];
  }
  const seen = new Set();
  supplyNeeds = supplyNeeds.filter((n) => { const k = `${n.category}|${n.spec}`; if (seen.has(k)) return false; seen.add(k); return true; });
  return {
    recipeName: r.name, yields: r.yields || '', revision: r.revision || 1,
    components: componentsOf(r), materials, supplyNeeds,
  };
}

/** Older projects have no snapshot: build one from the current recipe. */
export async function ensureSnapshot(p) {
  if (p.snapshot || !p.recipeId) return p;
  const r = await db.get('recipes', p.recipeId);
  if (!r) return p;
  p.snapshot = await snapshotFor(r);
  p.counts = p.counts || {};
  // Older projects had a checklist generated from the recipe sections ("Kronblad – 7 stk").
  // Turn those items into counts so they don't show up twice.
  const strip = (t) => t.replace(/\s+–\s+\d+\s+stk$/, '').replace(/^\d+\s+×\s+/, '').trim().toLowerCase();
  p.items = (p.items || []).filter((it) => {
    const c = p.snapshot.components.find((x) => x.name.toLowerCase() === strip(it.text));
    if (!c) return true;
    if (it.done) p.counts[c.id] = totalOf(c, p.qty);
    return false;
  });
  await db.put('projects', p);
  return p;
}

// ---------- Project progress ----------

export const totalOf = (c, qty) => (c.qtyPerUnit || 1) * (qty || 1);

/** Component progress for a project: [{...component, total, done, complete}], plus summary. */
export function progressOf(p) {
  if (p.kind === 'knit') return knitProgress(p);
  const comps = (p.snapshot?.components || []).map((c) => {
    const total = totalOf(c, p.qty);
    const done = Math.min(p.counts?.[c.id] || 0, total);
    return { ...c, total, done, complete: done >= total };
  });
  const extra = (p.items || []);
  return {
    comps,
    finished: comps.filter((c) => c.complete).length + extra.filter((i) => i.done).length,
    count: comps.length + extra.length,
    next: comps.find((c) => !c.complete) || null,
    nextItem: extra.find((i) => !i.done) || null,
    allDone: (comps.length + extra.length) > 0 && comps.every((c) => c.complete) && extra.every((i) => i.done),
  };
}

// ---------- Beads: estimates and status ----------

/** A full tube in the bead organiser holds 23 g of 11/0 (2 mm) beads. */
export const TUBE_GRAMS = 23;

/** Grams available: measured (weight still valid for the current level) or estimated from the tube size
 *  (only for beads that sit in a tube in the station). */
export function estimate(bead, settings) {
  if (!bead) return { grams: null, kind: null };
  const g = bead.grams === '' || bead.grams == null ? NaN : +bead.grams;
  if (Number.isFinite(g) && (!bead.gramsLevel || bead.gramsLevel === bead.level)) return { grams: g, kind: 'measured' };
  const cap = bead.location ? TUBE_GRAMS : 0;
  if (cap > 0 && bead.level in LEVEL_FACTOR) return { grams: cap * LEVEL_FACTOR[bead.level], kind: 'estimated' };
  return { grams: null, kind: null };
}

/** Bead for a role: the project's choice, else a guess by name. */
// ---------- Finding the bead for a colour ----------
// Recipes say «grøn», «lys rosa», «kvit»; her beads may be called «Grønn matt», «lyserosa», «Hvit AB» …
// Both Nynorsk and Bokmål forms count, compounds are split, and her own earlier choices win.
const COLOUR_WORDS = {
  grønn: 'grøn', grønt: 'grøn', grøne: 'grøn', grønne: 'grøn', hvit: 'kvit', hvitt: 'kvit', hvite: 'kvit', kvitt: 'kvit', kvite: 'kvit',
  sort: 'svart', svarte: 'svart', rød: 'raud', rødt: 'raud', røde: 'raud', raudt: 'raud', raude: 'raud',
  gul: 'gul', gult: 'gul', gule: 'gul', blått: 'blå', blåe: 'blå', brunt: 'brun', brune: 'brun',
  gullfarga: 'gull', gullfarget: 'gull', gullfarge: 'gull', gold: 'gull', sølvfarga: 'sølv', sølvfarget: 'sølv', silver: 'sølv',
  orange: 'oransje', fiolett: 'lilla', purpur: 'lilla', rosa: 'rosa', rosé: 'rosa', lyst: 'lys', lyse: 'lys', mørkt: 'mørk', mørke: 'mørk',
};
export function colourKey(s) {
  return String(s || '').toLowerCase().normalize('NFC').replace(/[-_/]+/g, ' ')
    .replace(/\b(lyse?|mørke?)(?=[a-zæøå]{3,})/g, '$1 ')   // «lysegrøn» → «lyse grøn»
    .split(/\s+/).filter(Boolean).map((w) => COLOUR_WORDS[w] || w).join(' ');
}

let colourChoices = {};
/** Her own choices (colour → bead), remembered from projects. Loaded with the library. */
export async function loadColourChoices() { colourChoices = (await getSettings()).colourChoices || {}; return colourChoices; }
export async function rememberColourChoice(label, beadId) {
  const key = colourKey(label);
  if (!key) return;
  const s = await getSettings();
  const map = { ...(s.colourChoices || {}) };
  if (beadId) map[key] = beadId; else delete map[key];
  colourChoices = map;
  await saveSettings({ colourChoices: map });
}

/**
 * Bead for a colour: her earlier choice, else the best name match (exact, then «grøn matt», then «matt grøn»).
 * Automatic matches only use beads of the size the recipe asks for (11/0 unless stated): a 15/0
 * with the right name is not the same bead. Her own choices are always respected.
 */
const sizeKey = (s) => String(s || '11/0').replace(/\s+/g, '').toLowerCase();
export function suggestBead(label, beads, size = '11/0') {
  const want = colourKey(label);
  if (!want) return null;
  const chosen = colourChoices[want] && beads.find((b) => b.id === colourChoices[want]);
  if (chosen) return chosen;
  beads = beads.filter((b) => sizeKey(b.size) === sizeKey(size));
  const wantWords = want.split(' ');
  const score = (b) => {
    const name = colourKey(b.name);
    if (!name) return 0;
    if (name === want) return 3;
    if (name.startsWith(want + ' ')) return 2;
    const words = new Set(name.split(' '));
    return wantWords.every((w) => words.has(w)) ? 1 : 0;
  };
  const stock = { full: 3, half: 2, low: 1, unknown: 1, empty: 0 };
  const hits = beads.map((b) => ({ b, s: score(b) })).filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s || (stock[b.b.level] ?? 1) - (stock[a.b.level] ?? 1));
  return hits[0]?.b || null;
}
export const beadFor = (p, m, beads) => {
  const id = p?.assignments?.[m.role];
  if (id) return beads.find((b) => b.id === id) || null;
  return suggestBead(m.color || m.label, beads, m.size);
};

/**
 * Status of one bead need. cls: ok | check | short.
 * Wording separates real shortages from missing information.
 */
export function beadStatus(grams, bead, settings) {
  // Not registered is not the same as missing: she may have it without having entered it.
  if (!bead) return { cls: 'check', status: 'Ikkje registrert' };
  if (bead.level === 'empty') return { cls: 'short', status: 'Manglar (tomt)', missing: grams };
  const est = estimate(bead, settings);
  if (est.grams != null) {
    const pre = est.kind === 'estimated' ? 'rekna ' : '';
    if (est.grams >= grams) return { cls: 'ok', status: `Truleg nok (${pre}≈${num(est.grams)} g)`, have: est.grams };
    return { cls: 'short', status: `Truleg for lite (${pre}≈${num(est.grams)} av ${num(grams)} g)`, have: est.grams, missing: grams - est.grams };
  }
  if (bead.level === 'low') return { cls: 'check', status: 'Bør sjekkast – lite att' };
  return { cls: 'check', status: 'Finst – mengde ukjend' };
}

// ---------- Supplies ----------

const normSpec = (s = '') => s.toLowerCase().replace(/,/g, '.').replace(/\s+/g, '');
export function toolHas(s) {
  if (typeof s.have === 'boolean') return s.have;
  if (!s.level || s.level === 'unknown') return undefined;
  return s.level !== 'empty';
}
/** Does the supplies list cover this need? "2 mm" never matches "1,2 mm". */
export function supplyStatus(need, supplies) {
  const esc = normSpec(need.spec).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`(?<![\\d.])${esc}`);
  const cands = supplies.filter((s) => s.category === need.category && (!need.spec || re.test(normSpec(s.spec))));
  if (!cands.length) return { ...need, cls: 'check', status: 'Ikkje registrert' };
  if (need.category === 'tool') {
    if (cands.some((s) => toolHas(s) === true)) return { ...need, cls: 'ok', status: 'Har' };
    if (cands.every((s) => toolHas(s) === false)) return { ...need, cls: 'short', status: 'Manglar' };
    return { ...need, cls: 'check', status: 'Ikkje sjekka' };
  }
  const rank = { full: 0, half: 0, low: 1, unknown: 2, empty: 3 };
  const best = cands.slice().sort((a, b) => (rank[a.level] ?? 2) - (rank[b.level] ?? 2))[0];
  const map = { full: ['ok', 'Har'], half: ['ok', 'Har'], low: ['check', 'Lite att'], unknown: ['check', 'Ikkje sjekka'], empty: ['short', 'Tomt'] };
  const [cls, status] = map[best.level] || ['check', 'Ikkje sjekka'];
  return { ...need, cls, status, item: best };
}

// ---------- Readiness and shopping ----------

export async function libraryContext() {
  const [beads, supplies, settings] = await Promise.all([db.all('beads'), db.all('supplies'), getSettings()]);
  colourChoices = settings.colourChoices || {};
  return { beads, supplies, settings };
}

/**
 * Material check for a project (snapshot × quantity).
 * state: ok («Ingen kjente mangler») | check («Bør sjekkes») | short («Mangler noe») | none.
 */
export function readiness(p, ctx) {
  const snap = p.snapshot;
  if (!snap || (!snap.materials.length && !snap.supplyNeeds.length)) return { state: 'none', materials: [], supplies: [] };
  // An empty bead library means she hasn't started registering yet: every colour would read
  // as missing, which is noise, not information. Same rule as for thread and tools below.
  const materials = !ctx.beads.length ? [] : snap.materials.map((m) => {
    const grams = (m.gramsPerUnit || 0) * (p.qty || 1);
    const bead = beadFor(p, m, ctx.beads);
    return { ...m, grams, bead, ...beadStatus(grams, bead, ctx.settings) };
  });
  // Until she has registered any thread or tools, checking them would only be noise.
  const supplies = ctx.supplies.length ? snap.supplyNeeds.map((n) => supplyStatus(n, ctx.supplies)) : [];
  const all = [...materials, ...supplies];
  if (!all.length) return { state: 'none', materials, supplies };
  const state = all.some((x) => x.cls === 'short') ? 'short' : all.some((x) => x.cls === 'check') ? 'check' : 'ok';
  return { state, materials, supplies };
}
/**
 * Beads she has chosen for this colour role in earlier projects, newest first.
 * This is the only "substitution memory": it is derived from project assignments.
 */
export function roleHistory(role, projects, beads) {
  const seen = new Set();
  const out = [];
  for (const p of projects.slice().sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))) {
    const bid = p.assignments?.[role];
    if (!bid || seen.has(bid)) continue;
    seen.add(bid);
    const b = beads.find((x) => x.id === bid);
    if (b) out.push(b);
  }
  return out;
}

/**
 * Readiness of one piece of a recipe, using the bead choices from the latest
 * project made from it. Unregistered colours get a hint when she has used a bead
 * for that colour before; the hint never counts as covered.
 */
export async function recipeReadiness(r, ctx, projects) {
  const last = projects.filter((p) => p.recipeId === r.id && p.assignments && Object.keys(p.assignments).length)
    .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))[0];
  const rd = readiness({ snapshot: await snapshotFor(r), qty: 1, assignments: last?.assignments || {} }, ctx);
  for (const m of rd.materials) if (!m.bead) m.hint = roleHistory(m.role, projects, ctx.beads)[0] || null;
  return rd;
}

/** Short lists for display: what is short, what should be checked. */
export function readinessLists(rd) {
  const all = [...rd.materials, ...rd.supplies];
  return { short: all.filter((x) => x.cls === 'short'), check: all.filter((x) => x.cls === 'check') };
}

export const READY = {
  ok: ['Ingen kjente manglar', 'ok'],
  check: ['Bør sjekkast', 'check'],
  short: ['Manglar noko', 'short'],
  none: ['Ingenting å sjekke', 'none'],
};

/**
 * Shopping suggestions from projects in progress. Needs are summed per bead
 * before comparing with stock, so two projects can't both "use" the same grams.
 */
export function shoppingSuggestions(projects, ctx) {
  const active = projects.filter((p) => p.status === 'active' && p.snapshot);
  const perBead = new Map();   // beadId -> {bead, grams, projects}
  const unassigned = new Map(); // label -> {grams, projects}
  const supplies = new Map();   // label -> {status, projects}
  for (const p of active) {
    for (const m of p.snapshot.materials) {
      const grams = (m.gramsPerUnit || 0) * (p.qty || 1);
      if (!grams) continue;
      const bead = beadFor(p, m, ctx.beads);
      const map = bead ? perBead : unassigned;
      const key = bead ? bead.id : (m.color || m.label);
      const x = map.get(key) || { bead, label: bead?.name || m.color || m.label, grams: 0, projects: new Set() };
      x.grams += grams; x.projects.add(p.name); map.set(key, x);
    }
    for (const n of p.snapshot.supplyNeeds) {
      const s = supplyStatus(n, ctx.supplies);
      if (s.cls === 'ok') continue;
      const x = supplies.get(n.label) || { label: n.label, cls: s.cls, status: s.status, projects: new Set() };
      x.projects.add(p.name); supplies.set(n.label, x);
    }
  }
  const beads = [], check = [];
  for (const x of perBead.values()) {
    const st = beadStatus(x.grams, x.bead, ctx.settings);
    (st.cls === 'short' ? beads : st.cls === 'check' ? check : []).push({ ...x, ...st });
  }
  for (const x of unassigned.values()) check.push({ ...x, cls: 'check', status: 'Ikkje registrert' });
  const lowSupplies = ctx.supplies.filter((s) => s.category !== 'tool' && (s.level === 'low' || s.level === 'empty'));
  const missingTools = ctx.supplies.filter((s) => s.category === 'tool' && toolHas(s) === false);
  return { beads, check, supplies: [...supplies.values()], lowSupplies, missingTools };
}

// ---------- Conversion ----------

export async function calibration() {
  const s = await getSettings();
  return { cmPerGram: +s.cmPerGram || 13, beadsPerCm: +s.beadsPerCm || 8 };
}

/** "Ca. 55 cm perler" -> "≈ 4,2 g · ≈ 440 perler". Only for lengths of beads (cm/m). */
export function convertFact(text, cal) {
  if (/tråd|stilk|hale|løkker? à|mellom|spiss|runde|kjede/i.test(text) && !/perler/i.test(text)) return null;
  const all = [...text.matchAll(/(\d+(?:[.,]\d+)?)\s*(cm|m)\b/gi)];
  if (!all.length) return null;
  // Several lengths: only add them up when they are joined with «+» (e.g. 1 cm hvit + 1 cm rosa); otherwise ambiguous.
  if (all.length > 1 && !/\+/.test(text)) return null;
  const cm = all.reduce((sum, m) => sum + parseFloat(m[1].replace(',', '.')) * (m[2].toLowerCase() === 'm' ? 100 : 1), 0);
  if (!(cm > 0)) return null;
  return `≈ ${num(cm / cal.cmPerGram)} g · ≈ ${Math.round(cm * cal.beadsPerCm)} perler`;
}
