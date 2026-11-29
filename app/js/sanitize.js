// Validation and clean-up of everything that comes in from files (backups,
// recipe bundles). Unknown fields are dropped; links, colours, ids and photos
// are checked. Nothing here touches the database.
import { safeUrl, safeColor } from './ui.js';
import { dataUrlToBlob, slugRole, ideaToInspiration, SCOPED } from './db.js';

const str = (v, max = 20000) => (v == null ? '' : String(v)).slice(0, max);
const opt = (v, max) => (v == null || v === '' ? undefined : str(v, max));
const idOk = (v) => typeof v === 'string' && /^[\w.:\-]{1,120}$/.test(v);
const id = (v) => (idOk(v) ? v : null);
const nr = (v, d = 0) => (Number.isFinite(+v) && v !== '' && v != null ? +v : d);
const bool = (v) => (typeof v === 'boolean' ? v : undefined);
const arr = (v) => (Array.isArray(v) ? v : []);
const oneOf = (v, list, d) => (list.includes(v) ? v : d);
/** Frozen «materials used» details: plain data only, strings capped, at most a few levels deep. */
const cleanUsed = (u) => {
  if (!u || typeof u !== 'object') return undefined;
  const walk = (v, depth) => {
    if (depth > 5) return undefined;
    if (typeof v === 'string') return v.slice(0, 4000);
    if (typeof v === 'number') return Number.isFinite(v) ? v : undefined;
    if (typeof v === 'boolean' || v === null) return v;
    if (Array.isArray(v)) return v.slice(0, 60).map((x) => walk(x, depth + 1));
    if (typeof v === 'object') return Object.fromEntries(Object.entries(v).slice(0, 40).filter(([k]) => /^[A-Za-z]{1,30}$/.test(k)).map(([k, x]) => [k, walk(x, depth + 1)]));
    return undefined;
  };
  return walk(u, 0);
};
const date = (v) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : '');
const ts = (v) => (Number.isFinite(+v) && +v > 0 ? +v : undefined);
const ids = (v) => arr(v).filter(idOk);
const strs = (v, max = 400) => arr(v).map((x) => str(x, max)).filter(Boolean);

const LEVELS = ['full', 'half', 'low', 'empty', 'unknown'];
const SUPPLY_CATS = ['wire', 'stem', 'thread', 'floss', 'tape', 'needle', 'findings', 'tool', 'other', 'marker', 'notion', 'blocking'];
const RECIPE_LEVELS = ['', 'beginner', 'intermediate', 'advanced'];
const STATUS = ['idea', 'active', 'done'];

export const clean = {
  bead: (b) => ({
    id: id(b.id), name: str(b.name, 200), color: safeColor(b.color) || '', size: str(b.size || '11/0', 40),
    finish: str(b.finish, 200), maker: str(b.maker, 200), code: str(b.code, 100), shop: str(b.shop, 200),
    level: oneOf(b.level, LEVELS, 'unknown'), grams: b.grams === '' || b.grams == null ? '' : nr(b.grams),
    gramsLevel: oneOf(b.gramsLevel, LEVELS, undefined),
    location: typeof b.location === 'string' && /^[A-Z]\d{1,2}$/.test(b.location) ? b.location : '',
    notes: str(b.notes, 4000), updatedAt: ts(b.updatedAt),
  }),
  supply: (s) => ({
    id: id(s.id), category: oneOf(s.category, SUPPLY_CATS, 'other'), name: str(s.name, 200), spec: str(s.spec, 200),
    colorName: str(s.colorName, 100), color: safeColor(s.color) || undefined, amount: opt(s.amount, 200),
    level: oneOf(s.level, LEVELS, undefined), have: bool(s.have), location: str(s.location, 200),
    notes: str(s.notes, 4000), updatedAt: ts(s.updatedAt),
  }),
  entry: (j) => ({
    id: id(j.id), date: date(j.date), title: str(j.title, 300), text: str(j.text, 20000),
    photoIds: ids(j.photoIds), projectId: id(j.projectId), updatedAt: ts(j.updatedAt),
  }),
  component: (c) => ({
    id: id(c.id) || slugRole(str(c.name, 80)) || 'del', name: str(c.name, 200), qtyPerUnit: Math.max(1, Math.round(nr(c.qtyPerUnit, 1))),
    facts: strs(c.facts), roles: ids(c.roles), instructions: str(c.instructions, 20000),
    pages: str(c.pages, 60), warning: str(c.warning, 1000), recipeId: id(c.recipeId) || undefined,
    techniques: ids(c.techniques).slice(0, 6),
  }),
  material: (m) => ({
    role: id(m.role) || slugRole(str(m.label || m.color, 80)), label: str(m.label || m.color, 200),
    color: str(m.color || m.label, 100), gramsPerUnit: Math.max(0, nr(m.gramsPerUnit)),
  }),
  supplyNeed: (n) => ({ category: oneOf(n.category, SUPPLY_CATS, 'other'), spec: str(n.spec, 60), label: str(n.label, 200) }),
  recipe: (r) => ({
    id: id(r.id), name: str(r.name, 200), collection: str(r.collection, 200), level: oneOf(r.level || '', RECIPE_LEVELS, ''),
    yields: str(r.yields, 60), beads: str(r.beads, 2000), tubes: str(r.tubes, 400),
    materials: arr(r.materials).map(clean.material), components: arr(r.components).map(clean.component),
    beadList: arr(r.beadList).map((b) => ({ color: str(b.color, 100), grams: nr(b.grams) })),
    parts: arr(r.parts).map((p) => ({ recipeId: id(p.recipeId), name: str(p.name, 200), qty: Math.max(1, Math.round(nr(p.qty, 1))) })).filter((p) => p.recipeId),
    supplyNeeds: arr(r.supplyNeeds).map(clean.supplyNeed),
    materialsText: str(r.materials && typeof r.materials === 'string' ? r.materials : r.materialsText, 2000),
    technique: str(r.technique, 400), steps: str(r.steps, 50000), video: safeUrl(r.video) || '',
    source: str(r.source, 400), warnings: strs(r.warnings, 1000), photoId: id(r.photoId) || undefined,
    revision: Math.max(1, Math.round(nr(r.revision, 1))),
    origin: r.origin && id(r.origin.bundleId) ? { bundleId: r.origin.bundleId, revision: Math.max(1, Math.round(nr(r.origin.revision, 1))) } : undefined,
    editedByUser: bool(r.editedByUser), reference: bool(r.reference), updatedAt: ts(r.updatedAt),
    kind: r.kind === 'technique' ? 'technique' : undefined, placeholder: bool(r.placeholder),
    sourceFile: opt(r.sourceFile, 300),
  }),
  // Knitting patterns and projects (kind 'knit') have their own shape.
  knitYarn: (y) => ({ id: id(y.id) || 'y', label: str(y.label, 120), yarnName: str(y.yarnName, 200), yarnId: id(y.yarnId) || null,
    unit: y.unit === 'nøste' ? 'nøste' : 'g', amounts: arr(y.amounts).map((x) => Math.max(0, nr(x))).slice(0, 12) }),
  knitNeedle: (x) => ({ id: id(x.id) || 'n', label: str(x.label, 120), mm: nr(x.mm) || undefined, cm: nr(x.cm) || undefined }),
  knitMeasure: (m) => ({ id: id(m.id) || 'm', label: str(m.label, 120), values: strs(m.values, 20).slice(0, 12) }),
  knitSection: (x) => ({ id: id(x.id) || `s-${Math.random().toString(36).slice(2, 8)}`, name: str(x.name, 200), text: str(x.text, 30000) }),
  knitBody: (p) => ({
    sizes: strs(p.sizes, 40).slice(0, 12), gauge: str(p.gauge, 200),
    yarns: arr(p.yarns).map(clean.knitYarn), needles: arr(p.needles).map(clean.knitNeedle),
    measures: arr(p.measures).map(clean.knitMeasure), sections: arr(p.sections).map(clean.knitSection),
  }),
  knitPattern: (r) => ({
    id: id(r.id), kind: 'knit', name: str(r.name, 200), designer: str(r.designer, 200), category: str(r.category, 40), source: str(r.source, 400),
    url: safeUrl(r.url) || '', photoId: id(r.photoId) || undefined, notes: str(r.notes, 10000),
    sizePick: Math.max(0, Math.round(nr(r.sizePick))), updatedAt: ts(r.updatedAt), ...clean.knitBody(r),
  }),
  knitProject: (p) => ({
    id: id(p.id), kind: 'knit', name: str(p.name, 200), status: oneOf(p.status, STATUS, 'active'), notes: str(p.notes, 10000),
    recipeId: id(p.recipeId) || null, sizeIndex: Math.max(0, Math.round(nr(p.sizeIndex))), sizeLabel: str(p.sizeLabel, 60),
    snapshot: p.snapshot ? { recipeName: str(p.snapshot.recipeName, 200), ...clean.knitBody(p.snapshot) } : undefined,
    done: ids(p.done), current: id(p.current) || null,
    rows: Object.fromEntries(Object.entries(p.rows && typeof p.rows === 'object' ? p.rows : {}).filter(([k]) => idOk(k)).map(([k, v]) => [k, Math.max(0, Math.round(nr(v)))])),
    counters: arr(p.counters).map((c) => ({ id: id(c.id) || 'c', name: str(c.name, 120), max: Math.max(0, Math.round(nr(c.max))), follow: !!c.follow, value: Math.max(0, Math.round(nr(c.value))) })).slice(0, 20),
    reminders: arr(p.reminders).map((r) => ({ id: id(r.id) || 'r', sectionId: id(r.sectionId) || '_', text: str(r.text, 300), every: Math.max(1, Math.round(nr(r.every, 1))), from: Math.max(0, Math.round(nr(r.from))) })).slice(0, 40),
    colours: Object.fromEntries(Object.entries(p.colours && typeof p.colours === 'object' ? p.colours : {}).filter(([k, v]) => idOk(k) && idOk(v))),
    items: [], inspirationId: id(p.inspirationId) || undefined, used: cleanUsed(p.used),
    createdAt: ts(p.createdAt), finishedAt: ts(p.finishedAt) || null, updatedAt: ts(p.updatedAt),
  }),
  note: (n) => ({ id: id(n.id), recipeId: id(n.recipeId), componentId: id(n.componentId) || '', text: str(n.text, 10000), updatedAt: ts(n.updatedAt) }),
  project: (p) => ({
    id: id(p.id), name: str(p.name, 200), status: oneOf(p.status, STATUS, 'active'), notes: str(p.notes, 10000),
    items: arr(p.items).map((i) => ({ id: id(i.id) || `i-${Math.random().toString(36).slice(2)}`, text: str(i.text, 400), done: !!i.done, recipeId: id(i.recipeId) || undefined })),
    recipeId: id(p.recipeId) || undefined, qty: Math.max(1, Math.round(nr(p.qty, 1))), used: cleanUsed(p.used),
    assignments: Object.fromEntries(Object.entries(p.assignments || {}).filter(([k, v]) => idOk(k) && idOk(v))),
    counts: Object.fromEntries(Object.entries(p.counts || {}).filter(([k]) => idOk(k)).map(([k, v]) => [k, Math.max(0, Math.round(nr(v)))])),
    snapshot: p.snapshot ? {
      recipeName: str(p.snapshot.recipeName, 200), yields: str(p.snapshot.yields, 60), revision: nr(p.snapshot.revision, 1),
      components: arr(p.snapshot.components).map(clean.component), materials: arr(p.snapshot.materials).map(clean.material),
      supplyNeeds: arr(p.snapshot.supplyNeeds).map(clean.supplyNeed),
    } : undefined,
    createdAt: ts(p.createdAt), finishedAt: ts(p.finishedAt) || null, updatedAt: ts(p.updatedAt),
    workIndex: Math.max(0, Math.round(nr(p.workIndex))), workComp: id(p.workComp) || undefined,
    inspirationId: id(p.inspirationId) || undefined,
    collection: p.collection && typeof p.collection === 'object' ? { tracked: !!p.collection.tracked, given: Math.max(0, Math.round(nr(p.collection.given))) } : undefined,
    uses: arr(p.uses).map((u) => ({ projectId: id(u.projectId), componentId: id(u.componentId), n: Math.max(1, Math.round(nr(u.n, 1))) })).filter((u) => u.projectId && u.componentId),
  }),
  // Knitting room (Britas strikkestugu). Everything but the name is optional.
  yarn: (y) => ({
    id: id(y.id), brand: str(y.brand, 120), name: str(y.name, 200), fibre: str(y.fibre, 200), weightClass: str(y.weightClass, 60),
    ballGrams: nr(y.ballGrams) || undefined, ballMetres: nr(y.ballMetres) || undefined, needleMm: str(y.needleMm, 40), gauge: str(y.gauge, 120),
    care: str(y.care, 400), url: safeUrl(y.url) || '', photoId: id(y.photoId) || null, notes: str(y.notes, 4000), updatedAt: ts(y.updatedAt),
  }),
  yarnStock: (k) => ({
    id: id(k.id), yarnId: id(k.yarnId) || null, colourCode: str(k.colourCode, 60), colourName: str(k.colourName, 120), color: safeColor(k.color) || '',
    lot: str(k.lot, 60), shop: str(k.shop, 200), grams: Math.max(0, nr(k.grams)), photoId: id(k.photoId) || null, purchased: str(k.purchased, 20), notes: str(k.notes, 4000), updatedAt: ts(k.updatedAt),
  }),
  needle: (n) => ({
    id: id(n.id), kind: oneOf(n.kind, ['circular', 'dpn', 'set', 'straight', 'crochet', 'other'], 'other'), mm: nr(n.mm) || undefined, cm: nr(n.cm) || undefined,
    material: str(n.material, 80), brand: str(n.brand, 80), count: Math.max(0, Math.round(nr(n.count, 1))), system: str(n.system, 120),
    tipsMm: arr(n.tipsMm).map((x) => nr(x)).filter((x) => x > 0).slice(0, 40), cablesCm: arr(n.cablesCm).map((x) => nr(x)).filter((x) => x > 0).slice(0, 40),
    name: str(n.name, 200), notes: str(n.notes, 2000), updatedAt: ts(n.updatedAt),
  }),
  inspiration: (i) => ({
    id: id(i.id), title: str(i.title, 200), note: str(i.note, 4000), url: safeUrl(i.url) || '',
    photoId: id(i.photoId) || null, recipeId: id(i.recipeId) || null, createdAt: ts(i.createdAt), updatedAt: ts(i.updatedAt),
  }),
  /** Attachment metadata (the PDF itself travels as a separate file in the backup ZIP). */
  attachment: (a) => ({
    id: id(a.id), name: str(a.name, 300) || 'mønster.pdf', size: Math.max(0, Math.round(nr(a.size))),
    type: 'application/pdf', recipeIds: ids(a.recipeIds), createdAt: ts(a.createdAt),
  }),
  shopping: (s) => ({
    id: id(s.id), text: str(s.text, 400), done: !!s.done, createdAt: ts(s.createdAt), doneAt: ts(s.doneAt) || undefined,
    projectId: id(s.projectId) || null, inspirationId: id(s.inspirationId) || null,
    kind: oneOf(s.kind, ['yarn', 'needle', 'bead', 'supply', 'other'], 'other'), key: str(s.key, 300) || undefined,
    data: s.data && typeof s.data === 'object' ? JSON.parse(JSON.stringify(s.data, (k, v) => (typeof v === 'string' ? v.slice(0, 300) : v))) : undefined,
  }),
  settings: (s) => ({
    id: 'app', rows: Math.min(26, Math.max(1, Math.round(nr(s.rows, 6)))), cols: Math.min(30, Math.max(1, Math.round(nr(s.cols, 10)))),
    lastExport: ts(s.lastExport) || null, firstUse: ts(s.firstUse) || null, lastChangeAt: ts(s.lastChangeAt) || null,
    cmPerGram: nr(s.cmPerGram, 13) || 13, beadsPerCm: nr(s.beadsPerCm, 8) || 8, tubeCapacity: s.tubeCapacity === '' ? '' : nr(s.tubeCapacity, '') || '',
    favorites: ids(s.favorites).slice(0, 500), recent: ids(s.recent).slice(0, 6),
    readPos: Object.fromEntries(Object.entries(s.readPos && typeof s.readPos === 'object' ? s.readPos : {}).filter(([k, v]) => idOk(k) && idOk(v)).slice(-60)),
    textSize: oneOf(s.textSize, ['normal', 'stor', 'ekstra'], 'normal'), seasonal: s.seasonal !== false,
    techniquesSeeded: !!s.techniquesSeeded, backupPdfs: !!s.backupPdfs,
    lastAtelier: s.lastAtelier === 'strikk' ? 'strikk' : 'perler', showBoth: s.showBoth === true,
    dismissed: (Array.isArray(s.dismissed) ? s.dismissed : []).filter((x) => ['start-perler', 'start-strikk', 'install'].includes(x)),
    colourChoices: Object.fromEntries(Object.entries(s.colourChoices && typeof s.colourChoices === 'object' ? s.colourChoices : {}).filter(([k, v]) => typeof k === 'string' && k.length <= 80 && idOk(v)).slice(0, 300)),
  }),
};

const STORE_CLEANERS = {
  beads: clean.bead, supplies: clean.supply, journal: clean.entry, recipes: (r) => (r.kind === 'knit' ? clean.knitPattern(r) : clean.recipe(r)),
  notes: clean.note, projects: (p) => (p.kind === 'knit' ? clean.knitProject(p) : clean.project(p)), shopping: clean.shopping, settings: clean.settings,
  inspiration: clean.inspiration, attachments: clean.attachment,
  yarns: clean.yarn, yarnStock: clean.yarnStock, needles: clean.needle,
};

/** Clean every record of every known store; records without a valid id are dropped. */
export function cleanStores(data) {
  const out = {};
  const dropped = [];
  for (const [store, fn] of Object.entries(STORE_CLEANERS)) {
    out[store] = [];
    for (const rec of arr(data?.[store])) {
      if (!rec || typeof rec !== 'object') continue;
      const c = fn(rec);
      if (rec.atelier === 'strikk' && SCOPED.has(store)) c.atelier = 'strikk'; // the room a shared record belongs to
      if (c.id) out[store].push(c); else dropped.push(store);
    }
  }
  // Backups from before v5 may hold «idé» projects: they become inspiration entries.
  for (const p of out.projects.filter((x) => x.status === 'idea')) out.inspiration.push(clean.inspiration(ideaToInspiration(p)));
  out.projects = out.projects.filter((x) => x.status !== 'idea');
  return { data: out, dropped: dropped.length };
}

/** Accept only real image data for photos. */
export function photoBlobFromDataUrl(url) {
  if (typeof url !== 'string' || !/^data:image\/(jpeg|png|webp);base64,/.test(url)) return null;
  try { return dataUrlToBlob(url); } catch { return null; }
}

/**
 * Old JSON backups (v1–v3): tubes keyed by position, photos inline.
 * Returns { data, photos: [{id, blob}] } in v4 shape (not yet cleaned).
 */
export function upgradeLegacyBackup(json) {
  const d = json.data || {};
  const photos = [];
  const beads = arr(d.tubes).map((t) => ({
    id: `b-${t.id}`, name: t.name, color: t.color, size: t.size, finish: t.finish, level: t.level || 'unknown',
    grams: t.grams ?? '', gramsLevel: t.grams ? t.level : undefined, location: t.id, notes: t.notes, updatedAt: t.updatedAt,
  }));
  const journal = arr(d.journal).map((j) => {
    const blob = photoBlobFromDataUrl(j.photo);
    if (blob) photos.push({ id: `ph-${j.id}`, blob });
    return { ...j, photoIds: blob ? [`ph-${j.id}`] : [] };
  });
  const recipes = arr(d.recipes).map((r) => {
    const blob = photoBlobFromDataUrl(r.photo);
    if (blob) photos.push({ id: `rp-${r.id}`, blob });
    return { ...r, photoId: blob ? `rp-${r.id}` : undefined, materialsText: typeof r.materials === 'string' ? r.materials : undefined, materials: undefined };
  });
  const projects = arr(d.projects).map((p) => ({
    ...p,
    assignments: p.beadMap ? Object.fromEntries(Object.entries(p.beadMap).filter(([, v]) => v).map(([k, v]) => [slugRole(k), `b-${v}`])) : p.assignments,
  }));
  return { data: { ...d, beads, journal, recipes, projects }, photos };
}
