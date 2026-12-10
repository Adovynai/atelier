import { h, mount, formDialog, pageHeader, fmtDate, chooseDialog, swatchStyle, toast, askNumber, go } from '../ui.js';
import { db, uid } from '../db.js';
import { photoImg } from '../photos.js';
import {
  snapshotFor, ensureSnapshot, progressOf, readiness, READY, libraryContext, num, fmtLen, calibration,
  roleHistory, estimate, LEVELS, suggestBead, rememberColourChoice,
} from '../model.js';
import { editEntry, sortedEntries, mountedPhoto, entryHref, firstPhoto } from './journal.js';
import { inspirationList, renderInspiration, editInspiration } from './inspiration.js';
import { getSettings } from '../store.js';
import { afterProjectStart, tidyAfter, recheck } from '../shopping-core.js';
import { usedSection, freezeUsed } from '../used.js';

export const STATUS = { active: 'Pågår', done: 'Ferdig' };
const TABS = [['active', 'Pågår', ''], ['inspiration', 'Inspirasjon', 'inspirasjon'], ['done', 'Ferdige', 'ferdige']];
const tabHref = (tab) => { const t = TABS.find((x) => x[0] === tab); return `#/plan${t?.[2] ? '/' + t[2] : ''}`; };
export const projectHref = (p) => `#/plan/${p.id}`;
const NO_COLLECTION = 'Eigne oppskrifter';
const baseName = (name = '') => name.replace(/\s+×\s+\d+$/, '');

// ---------- Creating projects ----------

/** Create an active project from a recipe. Resolves to the new id, or null. */
export async function projectFromRecipe(r, extra = {}) {
  const isBouquet = !!r.parts?.length;
  const unit = isBouquet ? 'bukettar' : (r.yields || 'stk');
  const v = await formDialog({
    title: 'Byrj å lage',
    fields: [
      { name: 'qty', label: `Kor mange (${unit})`, type: 'number', min: 1, max: 99, value: '1', inputmode: 'numeric' },
      { name: 'name', label: 'Namn på prosjektet', value: r.name, placeholder: r.name },
    ],
    submitLabel: 'Byrj',
  });
  if (!v) return null;
  const qty = Math.max(1, Math.round(+v.qty || 1));
  const name = v.name || r.name;
  const id = uid();
  await db.put('projects', {
    id, name: qty > 1 && name === r.name ? `${name} × ${qty}` : name, status: 'active', notes: '',
    recipeId: r.id, qty, snapshot: await snapshotFor(r), counts: {}, assignments: {}, items: [], uses: [],
    createdAt: Date.now(), updatedAt: Date.now(), finishedAt: null, ...extra,
  });
  await afterProjectStart(id);
  return id;
}

/** Edit name/status/notes, or create a project from scratch. Resolves to id, 'deleted' or null. */
async function editMeta(p = { items: [], status: 'active' }) {
  const v = await formDialog({
    title: p.id ? 'Rediger prosjekt' : 'Prosjekt utan oppskrift',
    fields: [
      { name: 'name', label: 'Namn', value: p.name, placeholder: 't.d. Bukett til mamma' },
      { name: 'status', label: 'Status', type: 'select', options: STATUS, value: p.status === 'done' ? 'done' : 'active' },
      { name: 'notes', label: 'Notat', type: 'textarea', rows: 3, value: p.notes },
    ],
    onDelete: !!p.id,
  });
  if (!v) return null;
  if (v === 'delete') { await tidyAfter({ projectId: p.id, verb: 'sletta' }); await db.del('projects', p.id); return 'deleted'; }
  const id = p.id || uid();
  const finishedAt = v.status === 'done' ? p.finishedAt || Date.now() : null;
  const { _action, ...fields } = v;
  await db.put('projects', { counts: {}, assignments: {}, uses: [], ...p, ...fields, id, finishedAt, createdAt: p.createdAt || Date.now(), updatedAt: Date.now() });
  if (v.status === 'done' && p.status !== 'done') await freezeUsed(await db.get('projects', id));
  return id;
}
const newScratch = (defaults) => editMeta({ items: [], status: 'active', ...defaults }).then((r) => (r && r !== 'deleted' ? r : null));

/**
 * «Lag en kopi» / «Lag en til»: same recipe snapshot, bead choices and her own
 * steps; counters, journal links, bouquet use and collection start fresh.
 */
export async function duplicateProject(p) {
  const v = await formDialog({
    title: p.status === 'done' ? 'Lag ein til' : 'Lag ein kopi',
    intro: 'Same oppskrift, perleval og eigne steg. Teljarar, dagbok og samling startar på nytt.',
    fields: [
      { name: 'qty', label: 'Kor mange', type: 'number', min: 1, max: 99, value: String(p.qty || 1), inputmode: 'numeric' },
      { name: 'name', label: 'Namn', value: baseName(p.name) },
    ],
    submitLabel: 'Lag',
  });
  if (!v) return null;
  const qty = Math.max(1, Math.round(+v.qty || 1));
  const name = v.name || baseName(p.name) || 'Utan namn';
  const { collection, uses, workComp, workIndex, inspirationId, ...keep } = p;
  const id = uid();
  await db.put('projects', {
    ...keep, id, qty, name: qty > 1 ? `${name} × ${qty}` : name, status: 'active', counts: {}, uses: [],
    items: (p.items || []).map((i) => ({ ...i, id: uid(), done: false })),
    createdAt: Date.now(), updatedAt: Date.now(), finishedAt: null,
  });
  return id;
}

/** Recipe picker sheet. Resolves to a recipe, 'scratch' or null. */
function pickRecipe(recipes, favIds, recentIds) {
  return new Promise((resolve) => {
    let settled = false, q = '';
    const dlg = h('dialog', { class: 'sheet picker' });
    const done = (v) => { if (settled) return; settled = true; dlg.close(); dlg.remove(); resolve(v); };
    const list = h('div', { class: 'picker-list' });
    const item = (r) => h('button', { type: 'button', class: 'picker-item', onclick: () => done(r) },
      r.photoId ? photoImg(r.photoId) : h('span', { class: 'nophoto thumb-sm' }),
      h('span', {}, h('strong', {}, r.name || 'Utan namn'), h('span', { class: 'muted small' }, r.collection || NO_COLLECTION)));
    const byId = (ids) => ids.map((id) => recipes.find((r) => r.id === id)).filter(Boolean);
    const draw = () => {
      const match = (r) => !q || [r.name, r.collection, r.technique].join(' ').toLowerCase().includes(q);
      const favs = q ? [] : byId(favIds);
      const recent = q ? [] : byId(recentIds).filter((r) => !favIds.includes(r.id)).slice(0, 3);
      const groups = new Map();
      for (const r of recipes.filter(match)) {
        const c = r.collection || NO_COLLECTION;
        if (!groups.has(c)) groups.set(c, []);
        groups.get(c).push(r);
      }
      const sorted = [...groups].sort(([a], [b]) => (a === NO_COLLECTION) - (b === NO_COLLECTION) || a.localeCompare(b, 'nb'));
      mount(list,
        favs.length ? [h('h3', {}, '★ Favoritter'), favs.map(item)] : null,
        recent.length ? [h('h3', {}, 'Nyleg'), recent.map(item)] : null,
        sorted.map(([c, rs]) => [h('h3', {}, c), rs.map(item)]),
        !groups.size ? h('p', { class: 'muted' }, recipes.length ? 'Ingen treff.' : 'Ingen oppskrifter enno.') : null);
    };
    dlg.append(h('div', { class: 'form' },
      h('h2', {}, 'Nytt prosjekt'),
      h('p', { class: 'muted small' }, 'Vel oppskrifta du vil lage.'),
      recipes.length > 6 ? h('input', { type: 'search', placeholder: 'Søk oppskrift …', 'aria-label': 'Søk etter oppskrift', oninput: (e) => { q = e.target.value.trim().toLowerCase(); draw(); } }) : null,
      list,
      h('div', { class: 'actions' },
        h('button', { type: 'button', onclick: () => done('scratch') }, 'Start utan oppskrift'),
        h('span', { class: 'spacer' }),
        h('button', { type: 'button', onclick: () => done(null) }, 'Avbryt'))));
    dlg.addEventListener('cancel', (e) => { e.preventDefault(); done(null); });
    draw();
    document.body.append(dlg);
    dlg.showModal();
    document.activeElement?.blur?.(); // don't pop up the phone keyboard on the search field
  });
}

/** «Nytt prosjekt»: choose a recipe (default) or start from scratch. Resolves to id or null. */
export async function newProject() {
  const [all, projects, settings] = await Promise.all([db.all('recipes'), db.all('projects'), getSettings()]);
  const recipes = all.filter((r) => r.kind !== 'technique' && !r.reference).sort((a, b) => (a.name || '').localeCompare(b.name || '', 'nb'));
  const usedRecent = projects.filter((p) => p.recipeId).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)).map((p) => p.recipeId);
  const recent = [...new Set([...settings.recent, ...usedRecent])];
  const choice = await pickRecipe(recipes, settings.favorites, recent);
  if (!choice) return null;
  if (choice === 'scratch') return newScratch();
  return projectFromRecipe(choice);
}

/**
 * Finishing is separate from documenting: she may photograph later, photograph a
 * whole bouquet, or not document it at all.
 */
export async function finishProject(p) {
  const choice = await chooseDialog({
    title: 'Ferdig med prosjektet?',
    options: [
      { value: 'journal', label: 'Ferdig – legg i dagboka', hint: 'Med bilete, eller berre nokre ord' },
      { value: 'later', label: 'Ferdig – ikkje no', hint: 'Du kan legge til bilete frå prosjektet seinare' },
    ],
    cancelLabel: 'Ikkje ferdig enno',
  });
  if (!choice) return false;
  Object.assign(p, { status: 'done', finishedAt: Date.now(), updatedAt: Date.now() });
  await db.put('projects', p);
  p.used = await freezeUsed(p);
  await tidyAfter({ projectId: p.id });
  if (choice === 'journal') {
    const r = await editEntry({ projectId: p.id, title: p.name, text: '' });
    if (r === 'saved') {
      const latest = (await sortedEntries()).find((e) => e.projectId === p.id);
      if (latest) { go(entryHref(latest)); return true; }
    }
  }
  go(projectHref(p));
  return true;
}

// ---------- Finished flowers («Blomstersamlingen») ----------

/**
 * Derived per finished project: how many are in bouquets (from the bouquet
 * projects' `uses`), given away (her count) and still free. Only projects she
 * has chosen to track are counted; finishing a project says nothing about where
 * the flowers are now.
 */
export function collectionStats(projects) {
  const inBouquet = new Map();
  for (const b of projects) for (const u of b.uses || []) inBouquet.set(u.projectId, (inBouquet.get(u.projectId) || 0) + u.n);
  const out = new Map();
  for (const p of projects) {
    if (p.status !== 'done') continue;
    const tracked = !!p.collection?.tracked;
    const qty = p.qty || 1;
    const bq = inBouquet.get(p.id) || 0;
    const given = tracked ? Math.min(p.collection.given || 0, qty) : 0;
    out.set(p.id, { tracked, qty, given, inBouquet: bq, available: tracked ? Math.max(0, qty - given - bq) : 0 });
  }
  return out;
}

async function addFlowers() {
  const recipes = (await db.all('recipes')).filter((r) => r.kind !== 'technique' && !r.reference && !r.parts?.length)
    .sort((a, b) => (a.name || '').localeCompare(b.name || '', 'nb'));
  const options = { '': 'Ingen' };
  for (const r of recipes) options[r.id] = r.name;
  const v = await formDialog({
    title: 'Legg til blomar',
    intro: 'For blomar laga utan prosjekt i appen. Blir eit ferdig prosjekt som blir talt i samlinga.',
    fields: [
      { name: 'name', label: 'Blome', placeholder: 't.d. Rosa roser' },
      { name: 'recipeId', label: 'Oppskrift (valfritt)', type: 'select', options, value: '' },
      { name: 'qty', label: 'Antal', type: 'number', min: 1, max: 999, value: '1', inputmode: 'numeric' },
    ],
  });
  if (!v) return null;
  const r = recipes.find((x) => x.id === v.recipeId);
  const id = uid();
  await db.put('projects', {
    id, name: v.name || r?.name || 'Blomar', status: 'done', qty: Math.max(1, Math.round(+v.qty || 1)), recipeId: r?.id,
    snapshot: r ? await snapshotFor(r) : undefined, counts: {}, assignments: {}, items: [], uses: [], notes: '',
    collection: { tracked: true, given: 0 }, createdAt: Date.now(), updatedAt: Date.now(), finishedAt: Date.now(),
  });
  return id;
}

function collectionView(projects) {
  const stats = collectionStats(projects);
  const groups = new Map();
  let untracked = 0;
  for (const p of projects.filter((x) => x.status === 'done')) {
    const s = stats.get(p.id);
    if (!s.tracked) { untracked++; continue; }
    const key = p.recipeId || baseName(p.name).toLowerCase();
    const g = groups.get(key) || { name: p.snapshot?.recipeName || baseName(p.name), available: 0, inBouquet: 0, given: 0, projects: [] };
    g.available += s.available; g.inBouquet += s.inBouquet; g.given += s.given; g.projects.push(p);
    groups.set(key, g);
  }
  const rows = [...groups.values()].sort((a, b) => a.name.localeCompare(b.name, 'nb'));
  return [
    h('p', { class: 'muted small intro' }, 'Valfritt: kvar blomane er no. «I bukett» blir rekna ut frå bukettprosjekta, så ingenting blir talt to gonger.'),
    rows.length ? h('ul', { class: 'collection-list' }, rows.map((g) => h('li', {},
      h('a', { href: projectHref(g.projects[0]) }, h('strong', {}, g.name)),
      h('span', { class: 'small' }, [g.available ? `${g.available} ledige` : null, g.inBouquet ? `${g.inBouquet} i bukett` : null, g.given ? `${g.given} gitt bort` : null].filter(Boolean).join(' · ') || 'ingen ledige'))))
      : h('p', { class: 'empty empty-art', 'data-empty-art': 'inspiration' }, 'Ingen blomar registrert enno. Opne eit ferdig prosjekt og vel «Hald oversikt».'),
    untracked ? h('p', { class: 'muted small' }, `${untracked} ferdige prosjekt er ikkje med i oversikten.`) : null,
    h('button', { class: 'wide', onclick: async () => { const id = await addFlowers(); if (id) location.hash = `#/plan/${id}`; } }, '+ Legg til blomar'),
  ];
}

// ---------- Substitution picker ----------

/**
 * Choose which bead to use for a colour role. Beads used for this role before
 * come first, then the same size, then the rest. Colours are never ranked:
 * that is her decision, and swatches on a screen are only approximate.
 * Resolves to a bead id, '' (let the app guess by name) or null (cancelled).
 */
function pickBead({ m, current, beads, projects, settings }) {
  return new Promise((resolve) => {
    let settled = false;
    const dlg = h('dialog', { class: 'sheet picker' });
    const done = (v) => { if (settled) return; settled = true; dlg.close(); dlg.remove(); resolve(v); };
    const size = current?.size || suggestBead(m.color || m.label, beads)?.size || '11/0';
    const byPos = (a, b) => ((a.level === 'empty') - (b.level === 'empty')) || (a.location || 'ZZ').localeCompare(b.location || 'ZZ', undefined, { numeric: true });
    const history = roleHistory(m.role, projects, beads);
    const seen = new Set(history.map((b) => b.id));
    const same = beads.filter((b) => !seen.has(b.id) && (b.size || '11/0') === size).sort(byPos);
    same.forEach((b) => seen.add(b.id));
    const rest = beads.filter((b) => !seen.has(b.id)).sort(byPos);
    const row = (b) => {
      const est = estimate(b, settings);
      return h('button', { type: 'button', class: `picker-item bead-option ${b.id === current?.id ? 'current' : ''}`, onclick: () => done(b.id) },
        h('span', { class: 'swatch big', style: swatchStyle(b.color) }),
        h('span', {},
          h('strong', {}, `${b.location || '–'} ${b.name || 'utan namn'}`),
          h('span', { class: 'muted small' }, [b.size, b.finish, LEVELS[b.level], est.grams != null ? `≈ ${num(est.grams)} g` : null].filter(Boolean).join(' · '))));
    };
    dlg.append(h('div', { class: 'form' },
      h('h2', {}, `Perler til «${m.label}»`),
      h('p', { class: 'muted small' }, 'Vel sjølv – fargane på skjermen er berre omtrentlege.'),
      h('div', { class: 'picker-list' },
        history.length ? [h('h3', {}, `Brukt til «${m.label}» før`), history.map(row)] : null,
        same.length ? [h('h3', {}, `Same storleik (${size})`), same.map(row)] : null,
        rest.length ? [h('h3', {}, 'Andre perler'), rest.map(row)] : null,
        !beads.length ? h('p', { class: 'muted' }, 'Ingen perler registrert i biblioteket enno.') : null),
      h('div', { class: 'actions' },
        h('button', { type: 'button', onclick: () => done('') }, 'Ingen vald'),
        h('span', { class: 'spacer' }),
        h('button', { type: 'button', onclick: () => done(null) }, 'Avbryt'))));
    dlg.addEventListener('cancel', (e) => { e.preventDefault(); done(null); });
    document.body.append(dlg);
    dlg.showModal();
  });
}

// ---------- Shared bits ----------

const linkedEntries = (entries, p) => entries.filter((e) => e.projectId === p.id);
const coverOf = (entries, p) => linkedEntries(entries, p).find((e) => firstPhoto(e));
const deler = (pr) => (pr.count ? `${pr.finished} av ${pr.count} delar ferdige` : 'Ingen delar');

// ---------- List page with tabs ----------

export async function render(root, arg, rest = []) {
  if (arg === 'new') {
    history.replaceState(null, '', '#/plan');
    await renderList(root, 'active');
    const id = await newProject();
    if (id) location.hash = `#/plan/${id}`;
    return;
  }
  if ((arg === 'inspirasjon' || arg === 'ideer') && rest[0]) return renderInspiration(root, rest[0], { startProject: projectFromRecipe, newScratch });
  const tab = arg === 'inspirasjon' || arg === 'ideer' ? 'inspiration' : arg === 'ferdige' ? 'done' : !arg ? 'active' : null;
  if (tab) return renderList(root, tab, rest[0]);
  return renderProject(root, arg);
}

async function renderList(root, tab, sub) {
  const [projectsRaw, entries, inspoCount] = await Promise.all([db.all('projects'), sortedEntries(), db.count('inspiration')]);
  const projects = [];
  for (const p of projectsRaw) projects.push(await ensureSnapshot(p));
  const counts = { active: projects.filter((p) => p.status === 'active').length, inspiration: inspoCount, done: projects.filter((p) => p.status === 'done').length };
  const create = async () => {
    if (tab === 'inspiration') { const id = await editInspiration(); if (id) location.hash = `#/plan/inspirasjon/${id}`; return; }
    const id = await newProject(); if (id) location.hash = `#/plan/${id}`;
  };

  let body;
  if (tab === 'inspiration') {
    body = await inspirationList();
  } else if (tab === 'active') {
    const shown = projects.filter((p) => p.status === 'active').sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    body = shown.length ? shown.map((p) => {
      const pr = progressOf(p);
      const cover = coverOf(entries, p);
      return h('a', { class: 'card project-card', href: projectHref(p) },
        cover ? photoImg(firstPhoto(cover), { class: 'project-thumb' }) : null,
        h('span', { class: 'project-card-main' },
          h('strong', {}, p.name || 'Utan namn'),
          pr.next ? h('span', { class: 'small' }, `Neste: ${pr.next.name} (${pr.next.done}/${pr.next.total})`)
            : pr.nextItem ? h('span', { class: 'small' }, `Neste: ${pr.nextItem.text}`) : null,
          h('span', { class: 'small muted' }, deler(pr))));
    }) : h('p', { class: 'empty empty-art', 'data-empty-art': 'projects' }, 'Ingen prosjekt pågår. Opne ei oppskrift og trykk «Byrj å lage».');
  } else {
    const shown = projects.filter((p) => p.status === 'done').sort((a, b) => (b.finishedAt || b.updatedAt || 0) - (a.finishedAt || a.updatedAt || 0));
    body = [
      h('nav', { class: 'subtabs', 'aria-label': 'Vising' },
        h('a', { href: '#/plan/ferdige', class: sub !== 'samling' ? 'active' : '' }, 'Plansjer'),
        h('a', { href: '#/plan/ferdige/samling', class: sub === 'samling' ? 'active' : '' }, 'Samlinga')),
      sub === 'samling' ? collectionView(projects)
        : shown.length ? h('div', { class: 'done-grid' }, shown.map((p) => {
            const cover = coverOf(entries, p);
            return h('a', { class: 'thumb done-plate', href: projectHref(p) },
              cover ? mountedPhoto(cover, false) : h('div', { class: 'plate-photo' }, h('div', { class: 'nophoto' }, h('span', {}, p.name || ''))),
              h('span', { class: 'caption' }, h('strong', {}, p.name || 'Utan namn'), h('br'), p.finishedAt ? new Date(p.finishedAt).toLocaleDateString(['nn-NO', 'nb-NO']) : ''));
          }))
          : h('p', { class: 'empty empty-art', 'data-empty-art': 'projects' }, 'Ferdige prosjekt hamnar her, med biletet frå dagboka.'),
    ];
  }

  mount(root,
    pageHeader('Prosjekt', h('button', { class: 'primary', onclick: create }, '+ Ny')),
    h('nav', { class: 'segmented', 'aria-label': 'Prosjekt' },
      TABS.map(([s, label]) => h('a', { href: tabHref(s), class: s === tab ? 'active' : '' }, `${label} (${counts[s]})`))),
    body,
  );
}

// ---------- Project page: content depends on status ----------

async function renderProject(root, id) {
  let p = await db.get('projects', id);
  if (!p) { mount(root, pageHeader('Fann ikkje prosjektet', null, { href: '#/plan', label: 'Prosjekt' })); return; }
  p = await ensureSnapshot(p);
  if (p.status === 'idea') p.status = 'active'; // safety net; ideas are migrated to inspiration
  const [entries, ctx, cal, allProjects] = await Promise.all([sortedEntries(), libraryContext(), calibration(), db.all('projects')]);
  const rd = readiness(p, ctx);
  const pr = progressOf(p);
  const linked = linkedEntries(entries, p);
  const here = location.hash;
  const rerender = () => { if (location.hash === here) renderProject(root, id); };
  const save = async (patch) => { Object.assign(p, patch, { updatedAt: Date.now() }); await db.put('projects', p); };
  const stats = collectionStats(allProjects);

  // Counters: +/- for ordinary use, tap the number to enter it, «Angre» right after a change.
  async function setCount(c, value, undoable = true) {
    const prev = p.counts?.[c.id] || 0;
    const next = Math.max(0, Math.min(c.total, value));
    if (next === prev) return;
    const wasDone = progressOf(p).allDone;
    await save({ counts: { ...(p.counts || {}), [c.id]: next } });
    if (p.status === 'active' && !wasDone && progressOf(p).allDone) { if (await finishProject(p)) return; }
    rerender();
    if (undoable) toast(`${c.name}: ${next}/${c.total}`, 'Angre', async () => {
      const cur = await db.get('projects', p.id);
      if (!cur || cur.status !== 'active') return;
      await db.put('projects', { ...cur, counts: { ...(cur.counts || {}), [c.id]: prev }, updatedAt: Date.now() });
      rerender();
    }, 4500);
  }
  const doneNow = (c) => Math.min(c.total, Math.max(0, (p.counts || {})[c.id] || 0));
  const typeCount = async (c) => {
    const n = await askNumber({ title: c.name, label: 'Ferdige', value: c.done, max: c.total });
    if (n != null) setCount(c, n);
  };

  // Bouquets: flowers that already exist can be taken from the collection.
  const sourcesFor = (c) => (c.recipeId ? allProjects.filter((x) => x.id !== p.id && x.status === 'done' && x.recipeId === c.recipeId && (stats.get(x.id)?.available || 0) > 0) : []);
  async function useExisting(c) {
    const srcs = sourcesFor(c);
    let src = srcs[0];
    if (srcs.length > 1) {
      const pick = await chooseDialog({ title: `Ferdige ${c.name.toLowerCase()}`, options: srcs.map((x) => ({ value: x.id, label: x.name, hint: `${stats.get(x.id).available} ledige` })) });
      if (!pick) return;
      src = srcs.find((x) => x.id === pick);
    }
    const max = Math.min(stats.get(src.id).available, c.total - c.done);
    const n = await askNumber({ title: `Bruk ferdige ${c.name.toLowerCase()}`, label: 'Antal', value: max, min: 1, max, intro: `Frå «${src.name}». Dei blir talt som ferdige her og som «i bukett» i samlinga.` });
    if (!n) return;
    await save({ uses: [...(p.uses || []), { projectId: src.id, componentId: c.id, n }], counts: { ...(p.counts || {}), [c.id]: Math.min(c.total, c.done + n) } });
    rerender();
  }
  async function removeUse(u) {
    await save({ uses: (p.uses || []).filter((x) => x !== u), counts: { ...(p.counts || {}), [u.componentId]: Math.max(0, (p.counts?.[u.componentId] || 0) - u.n) } });
    rerender();
  }

  const counterList = () => (pr.comps.length ? h('ul', { class: 'counter-list' }, pr.comps.map((c) => {
    const srcs = p.status === 'active' ? sourcesFor(c) : [];
    const myUses = (p.uses || []).filter((u) => u.componentId === c.id);
    return h('li', { class: c.complete ? 'complete' : '' },
      h('span', { class: 'counter-name' }, c.name,
        myUses.map((u) => h('span', { class: 'small muted use-line' }, ` ${u.n} frå samlinga`, p.status === 'active' ? h('button', { class: 'link', 'aria-label': 'Angre bruk frå samlinga', onclick: () => removeUse(u) }, '×') : null)),
        srcs.length && !c.complete ? h('button', { class: 'link small', onclick: () => useExisting(c) }, `Bruk ferdige (${srcs.reduce((a, x) => a + stats.get(x.id).available, 0)})`) : null),
      h('span', { class: 'counter' },
        // From the saved count at the moment of the tap, so a fast second tap isn't lost.
        h('button', { class: 'step', 'aria-label': `Éin mindre ${c.name}`, onclick: () => setCount(c, doneNow(c) - 1, false), disabled: c.done <= 0 }, '−'),
        h('button', { class: 'count', 'aria-label': `${c.done} av ${c.total} – trykk for å skrive inn`, onclick: () => typeCount(c) }, `${c.done}/${c.total}`),
        h('button', { class: 'step', 'aria-label': `Éin til ${c.name}`, onclick: () => setCount(c, doneNow(c) + 1, doneNow(c) + 1 >= c.total), disabled: c.complete }, '+')));
  })) : null);

  // Her own extra steps (and the whole checklist for projects without a recipe).
  const checklist = () => {
    const input = h('input', { type: 'text', placeholder: 'Legg til eit steg …', enterkeyhint: 'done' });
    const add = async () => {
      const text = input.value.trim();
      if (text) { await save({ items: [...(p.items || []), { id: uid(), text, done: false }] }); rerender(); }
    };
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } });
    return [
      (p.items || []).length ? h('ul', { class: 'checklist' }, p.items.map((it) => h('li', { class: it.done ? 'done' : '' },
        h('label', {},
          h('input', {
            type: 'checkbox', checked: it.done,
            onchange: async (e) => {
              const wasDone = progressOf(p).allDone;
              await save({ items: p.items.map((x) => (x.id === it.id ? { ...x, done: e.target.checked } : x)) });
              if (p.status === 'active' && !wasDone && progressOf(p).allDone) { if (await finishProject(p)) return; }
              rerender();
            },
          }),
          h('span', {}, it.text)),
        it.recipeId ? h('a', { class: 'link small', href: `#/recipes/${it.recipeId}` }, 'Oppskrift') : null,
        h('button', { class: 'link', 'aria-label': `Fjern ${it.text}`, onclick: async () => { await save({ items: p.items.filter((x) => x.id !== it.id) }); rerender(); } }, '×')))) : null,
      h('div', { class: 'row' }, input, h('button', { onclick: add }, 'Legg til')),
    ];
  };

  // Materials: each recipe role can be pointed at any registered bead (substitutions).
  const choose = async (m) => {
    const v = await pickBead({ m, current: m.bead, beads: ctx.beads, projects: allProjects.filter((x) => x.id !== p.id), settings: ctx.settings });
    if (v == null) return;
    const assignments = { ...(p.assignments || {}) };
    if (v) assignments[m.role] = v; else delete assignments[m.role];
    await rememberColourChoice(m.color || m.label, v || null); // next recipe with this colour gets the same bead
    await save({ assignments });
    rerender();
  };
  const matRow = (m) => h('div', { class: `need ${m.cls}` },
    h('div', { class: 'need-main' },
      h('strong', {}, m.label),
      h('span', { class: 'muted small' }, m.grams ? ` ${num(m.grams)} g · ≈ ${fmtLen(m.grams * cal.cmPerGram)}` : '')),
    h('div', { class: 'need-sub' },
      h('button', { class: 'bead-choice', onclick: () => choose(m), 'aria-label': `Vel perler for ${m.label}` },
        h('span', { class: 'swatch', style: swatchStyle(m.bead?.color) }),
        m.bead ? `${m.bead.location || '–'} ${m.bead.name || 'utan namn'}` : 'Vel perler', h('span', { class: 'muted' }, ' ›')),
      h('span', { class: 'need-status' }, m.status)));
  const supplyRow = (s) => h('div', { class: `need ${s.cls}` }, h('div', { class: 'need-main' }, h('strong', {}, s.label), h('span', { class: 'need-status' }, s.status)));
  const needsBlock = () => (rd.state === 'none' ? null : h('section', { class: 'needs' },
    rd.materials.length ? [h('p', { class: 'muted small' }, 'Perler – trykk for å velje eller bytte perler til kvar farge.'), rd.materials.map(matRow)] : null,
    rd.supplies.length ? [h('p', { class: 'muted small needs-sub' }, 'Tråd og utstyr'), rd.supplies.map(supplyRow)] : null,
    h('div', { class: 'row' },
      rd.materials.length ? h('a', { class: 'button', href: `#/beads/finn/p-${p.id}` }, 'Finn perlene') : null,
      rd.state !== 'ok' ? h('button', { onclick: () => recheck({ projectId: p.id }) }, 'Til handlelista') : null)));

  const photos = () => h('section', { class: 'project-photos' },
    h('div', { class: 'title-row' },
      h('h3', {}, 'Bilete i dagboka'),
      h('button', { class: 'link', onclick: async () => { if (await editEntry({ projectId: p.id })) rerender(); } }, '+ Bilete')),
    linked.length
      ? h('div', { class: 'thumbs' }, linked.slice(0, 6).map((e) => h('a', { class: 'thumb', href: entryHref(e) },
          mountedPhoto(e, false), h('span', { class: 'caption' }, fmtDate(e.date)))))
      : h('p', { class: 'muted small' }, 'Ingen bilete enno.'));

  // Where the finished flowers are now (optional).
  const whereabouts = () => {
    const s = stats.get(p.id);
    if (!s) return null;
    if (!s.tracked) {
      return h('section', { class: 'whereabouts' },
        h('h3', {}, 'Kvar er blomane no?'),
        h('p', { class: 'muted small' }, 'Valfritt. Hald oversikt viss du vil kunne bruke dei i ein bukett seinare.'),
        h('button', { onclick: async () => { await save({ collection: { tracked: true, given: 0 } }); rerender(); } }, 'Hald oversikt'));
    }
    const users = allProjects.filter((b) => (b.uses || []).some((u) => u.projectId === p.id));
    return h('section', { class: 'whereabouts' },
      h('h3', {}, 'Kvar er blomane no?'),
      h('p', {}, `${s.available} ledige · ${s.inBouquet} i bukett · ${s.given} gitt bort`),
      users.length ? h('p', { class: 'small' }, 'I: ', users.map((b, k) => [k ? ', ' : '', h('a', { href: projectHref(b) }, b.name)])) : null,
      h('div', { class: 'row' },
        h('button', {
          onclick: async () => {
            const n = await askNumber({ title: 'Gitt bort', label: 'Antal gitt bort i alt', value: s.given, max: Math.max(0, s.qty - s.inBouquet) });
            if (n != null) { await save({ collection: { tracked: true, given: n } }); rerender(); }
          },
        }, 'Gitt bort …'),
        h('button', { class: 'link', onclick: async () => { await save({ collection: undefined }); rerender(); } }, 'Slutt å telje')));
  };

  const inspo = p.inspirationId ? await db.get('inspiration', p.inspirationId) : null;
  const header = [
    h('a', { class: 'back', href: p.status === 'done' ? '#/plan/ferdige' : '#/plan' }, '‹ Prosjekt'),
    h('p', { class: 'eyebrow' }, STATUS[p.status] + (p.qty > 1 ? ` · ${p.qty} stk` : '')),
    h('h1', {}, p.name || 'Utan namn'),
    p.recipeId ? h('a', { class: 'recipe-link small', href: `#/recipes/${p.recipeId}` }, `Oppskrift: ${p.snapshot?.recipeName || 'opne'} ›`) : null,
    inspo ? h('a', { class: 'recipe-link small', href: `#/plan/inspirasjon/${inspo.id}` }, `Frå inspirasjon: ${inspo.title} ›`) : null,
    p.notes ? h('p', { class: 'pre muted' }, p.notes) : null,
  ];
  const editBtn = h('button', { class: 'link', onclick: async () => { const r = await editMeta(p); if (r === 'deleted') location.replace('#/plan'); else if (r) rerender(); } }, 'Rediger prosjekt');
  const copyBtn = (label) => h('button', { onclick: async () => { const nid = await duplicateProject(p); if (nid) location.hash = `#/plan/${nid}`; } }, label);
  const workBtn = pr.comps.length ? h('a', { class: 'button primary wide', href: `#/arbeid/${p.id}` }, p.status === 'active' ? 'Hald fram i arbeidsmodus' : 'Arbeidsmodus') : null;

  let body;
  if (p.status === 'active') {
    body = [
      workBtn,
      h('p', { class: 'muted small' }, deler(pr)),
      counterList(),
      h('h3', { class: 'own-steps' }, pr.comps.length ? 'Eigne steg' : 'Steg'),
      checklist(),
      photos(),
      rd.state !== 'none'
        ? h('details', { class: 'needs-details' }, h('summary', {}, `Perler og utstyr – ${READY[rd.state][0].toLowerCase()}`), needsBlock())
        : null,
      h('div', { class: 'row' }, h('button', { onclick: () => finishProject(p) }, 'Merk som ferdig'), copyBtn('Lag ein kopi'), editBtn),
    ];
  } else {
    const cover = linked.find((e) => firstPhoto(e));
    body = [
      cover ? h('a', { class: 'plate post-mount', href: entryHref(cover) }, mountedPhoto(cover, true, 'post-photo')) : null,
      h('p', { class: 'muted small' }, `Ferdig ${p.finishedAt ? new Date(p.finishedAt).toLocaleDateString(['nn-NO', 'nb-NO']) : ''}`),
      photos(),
      whereabouts(),
      (p.uses || []).length ? h('p', { class: 'small muted' }, `Buketten brukte ${p.uses.reduce((a, u) => a + u.n, 0)} blomar frå samlinga.`) : null,
      rd.materials.length ? await usedSection(p) : null,
      h('div', { class: 'row' },
        copyBtn('Lag ein til'),
        h('button', { onclick: async () => { await save({ status: 'active', finishedAt: null }); rerender(); } }, 'Opne att'),
        editBtn),
      h('p', { class: 'muted small' }, '«Lag ein til» brukar same oppskrift, dei same perlene og dine eigne steg.'),
    ];
  }

  mount(root, header, body);
}
