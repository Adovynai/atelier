// Prosjekt og strikkemodus in Britas strikkestove (projects with kind 'knit').
//   #/plan                      projects in progress (tabs: Pågår · Inspirasjon · Ferdige)
//   #/plan/<id>                 project: size, yarn and colours, needles, parts, counters, notes
//   #/arbeid/<id>               knitting mode: big row counter, extra counters, reminders, the part's text
import { h, mount, pageHeader, formDialog, chooseDialog, go, toast, askNumber, confirmDialog, showSaveError, formError } from '../ui.js';
import { wakeButton } from '../wake.js';
import { db, uid } from '../db.js';
import { photoImg } from '../photos.js';
import { attachmentFor, openPdf } from '../attachments.js';
import { getSettings } from '../store.js';
import { textSizeButton } from './recipes.js';
import { editEntry, sortedEntries, entryHref, firstPhoto } from './journal.js';
import { inspirationList, renderInspiration, editInspiration } from './inspiration.js';
import { afterProjectStart, tidyAfter, recheck } from '../shopping-core.js';
import { usedSection, freezeUsed } from '../used.js';
import {
  isKnit, fmt, snapshotOf, knitProgress, libraryContext, readiness, amountLabel, forSize, sizedText,
  measureText,
} from '../knit.js';

const TABS = [['active', 'Pågår', ''], ['inspiration', 'Inspirasjon', 'inspirasjon'], ['done', 'Ferdige', 'ferdige']];

export async function render(root, arg, rest = []) {
  if (arg === 'new') { history.replaceState(null, '', '#/plan'); await renderList(root, 'active'); const id = await newKnitProject(); if (id) go(`#/plan/${id}`); return; }
  if (arg === 'inspirasjon' && rest[0]) return renderInspiration(root, rest[0], { startProject: (r, extra) => startKnitProject(r, extra), newScratch: scratchProject });
  const tab = arg === 'inspirasjon' ? 'inspiration' : arg === 'ferdige' ? 'done' : !arg ? 'active' : null;
  if (tab) return renderList(root, tab);
  return renderProject(root, arg);
}

// ---------------------------------------------------------------- creating

/** Start a project from a pattern: name and size. Resolves to the new id or null. */
export async function startKnitProject(pattern, extra = {}) {
  if (!isKnit(pattern)) { toast('Dette er ikkje eit strikkemønster.'); return null; }
  const sizes = pattern.sizes || [];
  const sizeIndex = Math.min(extra.sizeIndex ?? pattern.sizePick ?? 0, Math.max(0, sizes.length - 1));
  const v = await formDialog({
    title: 'Byrj å strikke',
    fields: [
      { name: 'name', label: 'Namn på prosjektet', value: pattern.name, placeholder: 't.d. Lusekofte til Ingrid' },
      sizes.length ? { name: 'size', label: 'Storleik', type: 'select', options: Object.fromEntries(sizes.map((s, i) => [String(i), s])), value: String(sizeIndex) } : null,
    ].filter(Boolean),
    submitLabel: 'Byrj',
  });
  if (!v) return null;
  const si = sizes.length ? +v.size : 0;
  const { sizeIndex: _drop, ...rest } = extra;
  const id = uid();
  const snapshot = snapshotOf(pattern);
  await db.put('projects', {
    id, kind: 'knit', name: v.name || pattern.name, status: 'active', notes: '', recipeId: pattern.id,
    sizeIndex: si, sizeLabel: sizes[si] || '', snapshot, done: [], rows: {}, counters: [], reminders: [], colours: {},
    current: snapshot.sections[0]?.id || null, items: [], createdAt: Date.now(), updatedAt: Date.now(), finishedAt: null, ...rest,
  });
  await afterProjectStart(id);
  return id;
}

/** A project without a pattern (or from an inspiration entry without one). */
export async function scratchProject(defaults = {}) {
  const v = await formDialog({
    title: 'Prosjekt utan mønster',
    fields: [
      { name: 'name', label: 'Namn', value: defaults.name || '', placeholder: 't.d. Vottar til bestemor' },
      { name: 'sizeLabel', label: 'Storleik (valfritt)', placeholder: 't.d. Dame M' },
      { name: 'parts', label: 'Delar (valfritt, éin per linje)', type: 'textarea', rows: 3, placeholder: 'Vrangbord\nHandflate\nTommel' },
    ],
    submitLabel: 'Byrj',
  });
  if (!v) return null;
  const sections = v.parts.split('\n').map((s) => s.trim()).filter(Boolean).map((name) => ({ id: uid().slice(0, 8), name, text: '' }));
  const id = uid();
  await db.put('projects', {
    id, kind: 'knit', name: v.name || 'Utan namn', status: 'active', notes: defaults.notes || '', recipeId: null,
    sizeIndex: 0, sizeLabel: v.sizeLabel, snapshot: { recipeName: '', sizes: [], yarns: [], needles: [], measures: [], sections, gauge: '' },
    done: [], rows: {}, counters: [], reminders: [], colours: {}, current: sections[0]?.id || null, items: [],
    createdAt: Date.now(), updatedAt: Date.now(), finishedAt: null, inspirationId: defaults.inspirationId,
  });
  return id;
}

async function newKnitProject() {
  const patterns = (await db.all('recipes')).filter(isKnit).sort((a, b) => (a.name || '').localeCompare(b.name || '', 'nb'));
  const choice = await chooseDialog({
    title: 'Nytt prosjekt',
    options: [...patterns.map((p) => ({ value: p.id, label: p.name, hint: (p.sizes || []).join(' · ') })), { value: '', label: 'Utan mønster', hint: 'Berre namn og delar' }],
  });
  if (choice == null) return null;
  if (!choice) return scratchProject();
  return startKnitProject(patterns.find((p) => p.id === choice));
}

async function finishKnit(p) {
  const choice = await chooseDialog({
    title: 'Ferdig med prosjektet?',
    options: [
      { value: 'journal', label: 'Ferdig – skriv i strikkeboka', hint: 'Med bilete, eller berre nokre ord' },
      { value: 'later', label: 'Ferdig – ikkje no', hint: 'Du kan skrive om det seinare' },
    ],
    cancelLabel: 'Ikkje ferdig enno',
  });
  if (!choice) return false;
  await db.put('projects', { ...p, status: 'done', finishedAt: Date.now(), updatedAt: Date.now() });
  await freezeUsed(await db.get('projects', p.id));
  await tidyAfter({ projectId: p.id });
  if (choice === 'journal') {
    const r = await editEntry({ projectId: p.id, title: p.name, text: '' });
    if (r === 'saved') { const e = (await sortedEntries()).find((x) => x.projectId === p.id); if (e) { go(entryHref(e)); return true; } }
  }
  go(`#/plan/${p.id}`);
  return true;
}

// ---------------------------------------------------------------- list

async function renderList(root, tab) {
  const [projects, entries, inspoCount] = await Promise.all([db.all('projects'), sortedEntries(), db.count('inspiration')]);
  const counts = { active: projects.filter((p) => p.status === 'active').length, inspiration: inspoCount, done: projects.filter((p) => p.status === 'done').length };
  const add = async () => {
    if (tab === 'inspiration') { const id = await editInspiration(); if (id) go(`#/plan/inspirasjon/${id}`); return; }
    const id = await newKnitProject(); if (id) go(`#/plan/${id}`);
  };
  const cover = (p) => { const e = entries.find((x) => x.projectId === p.id && firstPhoto(x)); return e ? firstPhoto(e) : null; };
  const card = (p) => {
    const pr = knitProgress(p);
    const pid = cover(p);
    return h('a', { class: 'card project-card', href: `#/plan/${p.id}` },
      pid ? photoImg(pid, { class: 'project-thumb' }) : h('span', { class: 'active-icon', 'aria-hidden': 'true' }, pr.count ? `${pr.finished}/${pr.count}` : '·'),
      h('span', { class: 'pc-main' },
        h('strong', {}, p.name || 'Utan namn'),
        h('span', { class: 'muted small' }, [p.sizeLabel, p.snapshot?.recipeName, p.status === 'done' && p.finishedAt ? `ferdig ${new Date(p.finishedAt).toLocaleDateString(['nn-NO', 'nb-NO'])}` : pr.next ? `neste: ${pr.next.name}` : ''].filter(Boolean).join(' · '))));
  };
  let body;
  if (tab === 'inspiration') body = await inspirationList();
  else {
    const list = projects.filter((p) => p.status === tab).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    body = list.length ? list.map(card)
      : h('p', { class: 'empty empty-art', 'data-empty-art': 'projects' }, tab === 'active' ? 'Ingen prosjekt på pinnane. Opne eit mønster og trykk «Byrj å strikke», eller «+ Nytt».' : 'Ferdige prosjekt hamnar her.');
  }
  mount(root,
    pageHeader('Prosjekt', h('button', { class: 'primary', onclick: add }, '+ Nytt')),
    h('nav', { class: 'segmented', 'aria-label': 'Prosjekt' },
      TABS.map(([key, label, path]) => h('a', { href: `#/plan${path ? '/' + path : ''}`, class: key === tab ? 'active' : '' }, `${label}${counts[key] ? ` (${counts[key]})` : ''}`))),
    body);
}

// ---------------------------------------------------------------- project

async function renderProject(root, id) {
  const p = await db.get('projects', id);
  if (!p) { mount(root, h('a', { class: 'back', href: '#/plan' }, '‹ Prosjekt'), h('p', { class: 'empty' }, 'Fann ikkje prosjektet.')); return; }
  if (!isKnit(p)) { mount(root, h('a', { class: 'back', href: '#/plan' }, '‹ Prosjekt'), h('p', { class: 'empty' }, 'Dette prosjektet høyrer til perlerommet.')); return; }
  const snap = p.snapshot || { sizes: [], yarns: [], needles: [], measures: [], sections: [] };
  const [lib, pattern, entries] = await Promise.all([libraryContext(), p.recipeId ? db.get('recipes', p.recipeId) : null, sortedEntries()]);
  const rerender = () => renderProject(root, id);
  const save = async (patch) => { Object.assign(p, patch, { updatedAt: Date.now() }); await db.put('projects', p); rerender(); };
  const pr = knitProgress(p);
  const si = p.sizeIndex || 0;
  const rd = readiness(snap, si, lib, p.colours || {});
  const photos = entries.filter((e) => e.projectId === id);

  // Which colour on the shelf she uses for a yarn row.
  const colourPick = async (row, yarn) => {
    const stock = lib.stock.filter((k) => k.yarnId === yarn.id);
    if (!stock.length) { toast(`Ingen fargar av ${yarn.name} i garnhylla.`); return; }
    const c = await chooseDialog({ title: `Farge – ${row.label || yarn.name}`, options: [...stock.map((k) => ({ value: k.id, label: [k.colourName, k.colourCode && `(${k.colourCode})`].filter(Boolean).join(' '), hint: `${fmt(k.grams, 0)} g${k.lot ? ` · parti ${k.lot}` : ''}` })), { value: '-', label: 'Ingen bestemt farge' }] });
    if (!c) return;
    const colours = { ...(p.colours || {}) };
    if (c === '-') delete colours[row.id]; else colours[row.id] = c;
    save({ colours });
  };

  const yarnRows = rd.yarns.map((x) => h('div', { class: `need ${x.ok === false ? 'short' : ''}` },
    h('div', { class: 'need-main' },
      x.picked?.color ? h('span', { class: 'swatch', style: `--c:${x.picked.color}` }) : null,
      h('strong', {}, x.row.label || 'Garn'),
      h('span', { class: 'need-status' }, [x.row.yarnName, amountLabel(x.row, si)].filter(Boolean).join(' – '),
        x.yarn && x.need != null ? ` · har ${fmt(x.have, 0)} g${x.ok ? ' ✓' : ''}` : !x.yarn && x.row.yarnName ? ' · ikkje i garnhylla' : '')),
    x.yarn ? h('button', { class: 'link small', onclick: () => colourPick(x.row, x.yarn) }, x.picked ? `${x.picked.colourName || 'Farge'}${x.picked.colourCode ? ` (${x.picked.colourCode})` : ''} – byt` : 'Vel farge frå garnhylla') : null));

  const partRow = (s) => {
    const done = (p.done || []).includes(s.id);
    return h('label', { class: 'check-field part-check' },
      h('input', { type: 'checkbox', checked: done, onchange: (e) => save({ done: e.target.checked ? [...new Set([...(p.done || []), s.id])] : (p.done || []).filter((x) => x !== s.id) }) }),
      h('span', {}, s.name, p.rows?.[s.id] ? h('span', { class: 'muted small' }, ` · ${p.rows[s.id]} p`) : null));
  };

  const editMeta = async () => {
    const sizes = snap.sizes || [];
    const v = await formDialog({
      title: 'Rediger prosjekt', onDelete: true,
      fields: [
        { name: 'name', label: 'Namn', value: p.name },
        sizes.length ? { name: 'size', label: 'Storleik', type: 'select', options: Object.fromEntries(sizes.map((s, i) => [String(i), s])), value: String(si) }
          : { name: 'sizeLabel', label: 'Storleik', value: p.sizeLabel },
        { name: 'status', label: 'Status', type: 'select', options: { active: 'Pågår', done: 'Ferdig' }, value: p.status },
      ],
    });
    if (!v) return;
    if (v === 'delete') { await tidyAfter({ projectId: id, verb: 'sletta' }); await db.del('projects', id); go('#/plan'); return; }
    const patch = { name: v.name || p.name, status: v.status };
    if (sizes.length) { patch.sizeIndex = +v.size; patch.sizeLabel = sizes[+v.size]; } else patch.sizeLabel = v.sizeLabel;
    if (v.status === 'done' && p.status !== 'done') { patch.finishedAt = Date.now(); Object.assign(p, patch); patch.used = await freezeUsed({ ...p, status: 'done' }); }
    if (v.status === 'active') patch.finishedAt = null;
    save(patch);
  };

  const notesBox = h('textarea', { rows: 3, placeholder: 'Kva du endra, kor mange omgangar, kven det er til …' }, p.notes || '');
  mount(root,
    h('div', { class: 'title-row' }, h('a', { class: 'back', href: p.status === 'done' ? '#/plan/ferdige' : '#/plan' }, '‹ Prosjekt'), h('button', { class: 'link', onclick: editMeta }, 'Rediger')),
    h('p', { class: 'eyebrow' }, [p.status === 'done' ? 'Ferdig' : 'Pågår', p.sizeLabel].filter(Boolean).join(' · ')),
    h('h1', {}, p.name || 'Utan namn'),
    pattern ? h('a', { class: 'recipe-link small', href: `#/recipes/${pattern.id}` }, `Mønster: ${pattern.name} ›`) : snap.recipeName ? h('p', { class: 'small muted' }, `Mønster: ${snap.recipeName}`) : null,
    p.status === 'active' ? h('div', { class: 'recipe-actions main' },
      h('a', { class: 'button primary', href: `#/arbeid/${id}` }, hasProgress(p) ? 'Hald fram å strikke' : 'Byrj å strikke'),
      h('button', { onclick: () => finishKnit(p) }, 'Merk som ferdig')) : null,
    pr.count ? h('section', { class: 'card' }, h('h2', {}, `Delar · ${pr.finished} av ${pr.count}`), snap.sections.map(partRow)) : null,
    yarnRows.length || rd.needles.length ? h('section', { class: 'card' }, h('h2', {}, 'Garn og pinnar'),
      yarnRows,
      rd.needles.map((x) => h('div', { class: `need ${x.ok ? '' : 'short'}` }, h('div', { class: 'need-main' }, h('strong', {}, x.row.label || 'Pinne'),
        h('span', { class: 'need-status' }, `${fmt(x.row.mm, 2)} mm${x.row.cm ? ` · ${fmt(x.row.cm, 0)} cm` : ''} – ${x.ok ? `har: ${x.matches.map((m) => m.text).join(', ')}` : 'ikkje i biblioteket'}`)))),
      p.status === 'active' && rd.state !== 'ok' ? h('button', { onclick: async () => { await recheck({ projectId: id }); } }, 'Til handlelista') : null) : null,
    p.status === 'done' ? await usedSection(p, { open: true }) : null,
    (snap.measures || []).length ? h('section', { class: 'card' }, h('h2', {}, p.sizeLabel ? `Mål · ${p.sizeLabel}` : 'Mål'),
      h('dl', { class: 'facts' }, snap.measures.map((m) => h('div', { class: 'fact' }, h('dt', {}, m.label), h('dd', {}, forSize(m.values, si) ? measureText(forSize(m.values, si)) : '–'))))) : null,
    h('section', { class: 'card my-notes' }, h('h2', {}, 'Notat'), notesBox, h('button', { onclick: async () => { p.notes = notesBox.value; p.updatedAt = Date.now(); await db.put('projects', p); toast('Lagra.'); } }, 'Lagre notat')),
    h('section', { class: 'card' },
      h('div', { class: 'title-row' }, h('h2', {}, 'Frå dagboka'), h('button', { class: 'link', onclick: async () => { if (await editEntry({ projectId: id, title: p.name, text: '' })) rerender(); } }, '+ Skriv')),
      photos.length ? h('div', { class: 'knit-thumbs' }, photos.map((e) => h('a', { href: entryHref(e), class: 'knit-thumb' }, firstPhoto(e) ? photoImg(firstPhoto(e)) : h('span', { class: 'small' }, e.title || 'Innlegg'))))
        : h('p', { class: 'muted small' }, 'Ingenting enno. Bilete undervegs er fine å ha seinare.')));
}

// ---------------------------------------------------------------- knitting mode


/**
 * Where a reminder stands at row count R: due (this is one of its rounds), the last round it came
 * up (or null) and the next one. Rounds: «from» and every «every» after it; without «from»,
 * every «every» from the start. Same rule as before this was written, just spelled out.
 */
export function reminderAt(r, R) {
  const first = r.from > 0 ? r.from : r.every;
  if (R < first) return { due: false, last: null, next: first };
  const last = first + Math.floor((R - first) / r.every) * r.every;
  return { due: last === R, last: last === R ? null : last, next: last + r.every };
}

/** Any round counted, counter moved or section finished: the button says «Hald fram». */
const hasProgress = (p) => (p.done || []).length > 0 || Object.values(p.rows || {}).some((n) => n > 0) || (p.counters || []).some((c) => c.value > 0);

export async function renderWork(root, id) {
  const p = await db.get('projects', id);
  if (!p || !isKnit(p)) { mount(root, h('a', { class: 'back', href: '#/plan' }, '‹ Prosjekt'), h('p', { class: 'empty' }, 'Fann ikkje prosjektet.')); return; }
  const snap = p.snapshot || { sizes: [], yarns: [], needles: [], measures: [], sections: [] };
  const secs = snap.sections || [];
  const [att, settings] = await Promise.all([p.recipeId ? attachmentFor(p.recipeId) : null, getSettings()]);
  let cur = secs.find((s) => s.id === p.current) || secs.find((s) => !(p.done || []).includes(s.id)) || secs[0] || null;
  const key = cur?.id || '_';
  p.rows = p.rows || {}; p.counters = p.counters || []; p.reminders = p.reminders || [];
  // Taps stay instant; saves run one after another. If one fails, it says so on the
  // counter card and the next tap (or «Prøv att») saves everything again.
  const saveState = h('p', { class: 'save-state', role: 'status' });
  let queue = Promise.resolve();
  const persist = () => {
    p.updatedAt = Date.now();
    queue = queue.then(() => db.put('projects', p)).then(
      () => { if (saveState.textContent) mount(saveState); return true; },
      (err) => {
        console.error(err);
        mount(saveState, 'Siste endring er ikkje lagra. ', h('button', { class: 'link small', onclick: () => persist() }, 'Prøv att'));
        showSaveError(err);
        return false; // callers that must know (the reminder form) check this
      });
    return queue;
  };
  const rerender = () => renderWork(root, id);

  const rowsNow = () => p.rows[key] || 0;
  const big = h('div', { class: 'row-count', 'aria-live': 'polite' });
  const reminderBox = h('div', {});
  const drawCount = () => {
    big.textContent = rowsNow();
    // Worked out from the row count alone (nothing to tick off or sync): highlighted on the round
    // itself, then a quiet line with the last and next round, so a round counted past isn't lost.
    const R = rowsNow();
    mount(reminderBox, p.reminders.filter((r) => r.every > 0 && r.sectionId === key).map((r) => {
      const { due, last, next } = reminderAt(r, R);
      const what = r.text || 'Påminning';
      if (due) return h('div', { class: 'notice reminder' }, h('strong', {}, `${what} – omgang ${R}`), h('span', { class: 'small' }, ` Neste: omgang ${next}.`));
      return h('p', { class: 'reminder-quiet small' }, last ? `${what} – sist omgang ${last}, neste omgang ${next}` : `${what} – første gong på omgang ${next}`);
    }));
  };
  // Counters that follow the rows move by the change actually made (never below 0, so a
  // «−» at 0 moves nothing).
  const setRows = (value, { follow = true } = {}) => {
    const before = rowsNow();
    p.rows[key] = Math.max(0, Math.round(value));
    const delta = p.rows[key] - before;
    if (follow && delta) for (const c of p.counters) if (c.follow) c.value = Math.max(0, (c.value || 0) + delta);
    drawCount(); drawCounters();
    return delta;
  };
  const step = async (d) => {
    const moved = setRows(rowsNow() + d);
    if (!moved) return;
    await persist();
    if (d > 0 && navigator.vibrate) navigator.vibrate(15);
  };
  const resetRows = async () => {
    if (!(await confirmDialog('Setje omgangsteljaren for denne delen til 0?', { ok: 'Set til 0', cancel: 'Avbryt' }))) return;
    const followers = p.counters.filter((c) => c.follow && c.value);
    const alsoThem = followers.length && await confirmDialog(`Skal ${followers.length === 1 ? `«${followers[0].name || 'teljaren'}»` : `dei ${followers.length} teljarane`} som følgjer omgangane, òg setjast til 0?`, { ok: 'Ja, òg dei', cancel: 'Nei, berre omgangane' });
    setRows(0, { follow: false });
    if (alsoThem) { for (const c of followers) c.value = 0; drawCounters(); }
    await persist();
  };

  const countersBox = h('div', { class: 'extra-counters' });
  const drawCounters = () => mount(countersBox, p.counters.map((c) => {
    const v = c.value || 0;
    const shown = c.max ? `${v ? ((v - 1) % c.max) + 1 : 0} av ${c.max}` : String(v);
    const reps = c.max ? Math.floor(v / c.max) : null;
    return h('div', { class: 'counter-line' },
      h('button', { class: 'link counter-name', onclick: () => editCounter(c) }, c.name || 'Teljar'),
      h('span', { class: 'counter-val' }, shown, reps != null ? h('span', { class: 'muted small' }, ` · ${reps} rapport${reps === 1 ? '' : 'ar'}`) : null),
      c.follow ? h('span', { class: 'muted small' }, 'følgjer omgangane') : h('span', { class: 'stepper' },
        h('button', { 'aria-label': `${c.name} minus`, onclick: async () => { c.value = Math.max(0, (c.value || 0) - 1); drawCounters(); await persist(); } }, '−'),
        h('button', { 'aria-label': `${c.name} pluss`, onclick: async () => { c.value = (c.value || 0) + 1; drawCounters(); await persist(); } }, '+')));
  }));
  const editCounter = async (c) => {
    const v = await formDialog({
      title: c ? 'Rediger teljar' : 'Ny teljar', onDelete: !!c,
      intro: c ? null : 'T.d. «Mønsterrapport» med 8 omgangar, eller ein teljar for aukingar.',
      fields: [
        { name: 'name', label: 'Namn', value: c?.name || '', placeholder: 't.d. Mønsterrapport' },
        { name: 'max', label: 'Omgangar i rapporten (valfritt)', inputmode: 'numeric', value: c?.max || '', placeholder: 't.d. 8' },
        { name: 'follow', label: 'Tel med når omgangsteljaren går', type: 'checkbox', value: c ? !!c.follow : true },
        { name: 'value', label: 'Står no på', inputmode: 'numeric', value: c?.value || 0 },
      ],
    });
    if (!v) return;
    if (v === 'delete') p.counters = p.counters.filter((x) => x !== c);
    else {
      const rec = { id: c?.id || uid().slice(0, 8), name: v.name || 'Teljar', max: Math.max(0, Math.round(+v.max || 0)), follow: v.follow, value: Math.max(0, Math.round(+v.value || 0)) };
      if (c) Object.assign(c, rec); else p.counters.push(rec);
    }
    await persist(); drawCounters();
  };
  const addReminder = async () => {
    const whole = (t) => /^\d+$/.test(String(t).trim());
    const v = await formDialog({
      title: 'Påminning',
      intro: 'Appen minner deg på det når omgangsteljaren for denne delen kjem dit.',
      fields: [
        { name: 'text', label: 'Kva skal du hugse?', placeholder: 't.d. Auk 2 m under ermet' },
        { name: 'every', label: 'Kor ofte? (tal på omgangar)', inputmode: 'numeric', placeholder: 't.d. 6' },
        { name: 'from', label: 'Første påminning ved omgang', inputmode: 'numeric', placeholder: 'valfritt',
          hint: 'Lat feltet stå tomt dersom den første påminninga skal kome etter det vanlege intervallet.' },
      ],
      // Checked before the sheet closes, so what she typed stays.
      onSave: async (v) => {
        if (!whole(v.every) || +v.every < 1) throw formError('Skriv inn kor mange omgangar det skal vere mellom kvar påminning.');
        if (v.from !== '' && !whole(v.from)) throw formError('Skriv eit heilt tal for første omgang, eller lat feltet stå tomt.');
        p.reminders.push({ id: uid().slice(0, 8), sectionId: key, text: v.text, every: +v.every, from: v.from === '' ? 0 : +v.from });
        if (await persist() === false) { p.reminders.pop(); throw formError('Påminninga vart ikkje lagra. Prøv att.'); }
      },
    });
    if (v) rerender();
  };

  const goSection = async (s) => { p.current = s.id; await persist(); rerender(); };
  const idx = cur ? secs.indexOf(cur) : -1;
  const doneHere = cur && (p.done || []).includes(cur.id);
  const markDone = async () => {
    p.done = [...new Set([...(p.done || []), cur.id])];
    const next = secs.find((s) => !p.done.includes(s.id));
    if (next) { p.current = next.id; await persist(); toast(`«${cur.name}» er ferdig.`); rerender(); return; }
    await persist();
    await finishKnit(p);
  };

  mount(root,
    h('div', { class: 'work-top' }, h('a', { class: 'back', href: `#/plan/${id}` }, '‹ Prosjektet'), wakeButton(), textSizeButton(settings.textSize)),
    h('p', { class: 'eyebrow' }, [p.name, p.sizeLabel].filter(Boolean).join(' · ')),
    secs.length > 1 ? h('nav', { class: 'chips section-chips', 'aria-label': 'Delar' }, secs.map((s) => h('button', {
      class: 'chip-toggle', 'aria-pressed': String(s === cur), onclick: () => goSection(s),
    }, `${(p.done || []).includes(s.id) ? '✓ ' : ''}${s.name}`))) : null,
    h('h1', {}, cur ? cur.name : p.name),
    h('section', { class: 'card counter-card' },
      h('p', { class: 'muted small' }, 'Omgang / pinne'),
      big,
      h('div', { class: 'counter-buttons' },
        h('button', { class: 'minus', 'aria-label': 'Ein mindre', onclick: () => step(-1) }, '−'),
        h('button', { class: 'plus primary', 'aria-label': 'Ein til', onclick: () => step(1) }, '+')),
      h('div', { class: 'row counter-tools' },
        h('button', { class: 'link small', onclick: async () => { const v = await askNumber({ title: 'Omgangsteljar', label: 'Står no på', value: rowsNow(), max: 9999 }); if (v != null && setRows(v)) await persist(); } }, 'Skriv inn tal'),
        h('button', { class: 'link small', onclick: resetRows }, 'Nullstill')),
      saveState),
    reminderBox,
    countersBox,
    h('div', { class: 'row work-actions' },
      h('button', { class: 'link', onclick: () => editCounter(null) }, '+ Ekstra teljar'),
      cur ? h('button', { class: 'link', onclick: addReminder }, '+ Påminning') : null,
      // A diary entry without leaving work mode; counters and the screen setting stay as they are.
      h('button', { class: 'link write-diary', onclick: async () => { if (await editEntry({ projectId: p.id, title: p.name, text: '' }) === 'saved') toast('Lagt i dagboka.'); } }, 'Skriv i dagboka')),
    p.reminders.filter((r) => r.sectionId === key).length ? h('ul', { class: 'plain small muted reminders' }, p.reminders.filter((r) => r.sectionId === key).map((r) => h('li', {},
      `${r.text || 'Påminning'}: kvar ${r.every}. omgang${r.from ? `, første gong på omgang ${r.from}` : ''} `,
      h('button', { class: 'link small', onclick: async () => { p.reminders = p.reminders.filter((x) => x !== r); await persist(); rerender(); } }, 'Fjern')))) : null,
    cur?.text ? h('section', { class: 'card part-text' }, sizedText(cur.text, snap.sizes || [], p.sizeIndex || 0)) : null,
    att?.blob ? h('button', { onclick: () => openPdf(att) }, 'Opne mønster-PDF') : null,
    h('div', { class: 'work-nav' },
      idx > 0 ? h('button', { onclick: () => goSection(secs[idx - 1]) }, '‹ Førre del') : h('span', {}),
      cur && !doneHere ? h('button', { class: 'primary', onclick: markDone }, idx === secs.length - 1 ? 'Ferdig – siste del' : 'Delen er ferdig') : null,
      idx >= 0 && idx < secs.length - 1 ? h('button', { onclick: () => goSection(secs[idx + 1]) }, 'Neste del ›') : h('span', {})),
    h('a', { class: 'button wide back-to', href: `#/plan/${id}` }, `Til prosjektsida – ${p.name}`));
  drawCount(); drawCounters();
}
