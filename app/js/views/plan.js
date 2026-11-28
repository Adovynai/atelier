import { h, mount, formDialog, pageHeader, fmtDate, chooseDialog, swatchStyle } from '../ui.js';
import { db, uid } from '../db.js';
import { photoImg } from '../photos.js';
import {
  snapshotFor, ensureSnapshot, progressOf, readiness, READY, libraryContext, num, fmtLen, calibration,
} from '../model.js';
import { editEntry, sortedEntries, mountedPhoto, entryHref, firstPhoto } from './journal.js';

export const STATUS = { idea: 'Idé', active: 'Pågår', done: 'Ferdig' };
const TABS = [['active', 'Pågår', ''], ['idea', 'Idéer', 'ideer'], ['done', 'Ferdige', 'ferdige']];
const tabHref = (status) => { const t = TABS.find((x) => x[0] === status); return `#/plan${t?.[2] ? '/' + t[2] : ''}`; };
export const projectHref = (p) => `#/plan/${p.id}`;
const NO_COLLECTION = 'Egne oppskrifter';

// ---------- Creating projects ----------

/** Create a project from a recipe with the given status. Resolves to the new id, or null. */
export async function projectFromRecipe(r, status = 'active') {
  const isBouquet = !!r.parts?.length;
  const unit = isBouquet ? 'buketter' : (r.yields || 'stk');
  const v = await formDialog({
    title: status === 'active' ? 'Begynn å lage' : 'Lagre som idé',
    fields: [
      { name: 'qty', label: `Hvor mange (${unit})`, type: 'number', min: 1, max: 99, value: '1', inputmode: 'numeric' },
      { name: 'name', label: 'Navn på prosjektet', value: r.name, placeholder: r.name },
    ],
    submitLabel: status === 'active' ? 'Begynn' : 'Lagre idé',
  });
  if (!v) return null;
  const qty = Math.max(1, Math.round(+v.qty || 1));
  const name = v.name || r.name;
  const id = uid();
  await db.put('projects', {
    id, name: qty > 1 && name === r.name ? `${name} × ${qty}` : name, status, notes: '',
    recipeId: r.id, qty, snapshot: await snapshotFor(r), counts: {}, assignments: {}, items: [],
    createdAt: Date.now(), updatedAt: Date.now(), finishedAt: null,
  });
  return id;
}

/** Edit name/status/notes, or create a project from scratch. Resolves to id, 'deleted' or null. */
async function editMeta(p = { items: [], status: 'active' }) {
  const v = await formDialog({
    title: p.id ? 'Rediger prosjekt' : 'Prosjekt uten oppskrift',
    fields: [
      { name: 'name', label: 'Navn', value: p.name, placeholder: 'f.eks. Bukett til mamma' },
      { name: 'status', label: 'Status', type: 'select', options: STATUS, value: p.status },
      { name: 'notes', label: 'Notater', type: 'textarea', rows: 3, value: p.notes },
    ],
    onDelete: !!p.id,
  });
  if (!v) return null;
  if (v === 'delete') { await db.del('projects', p.id); return 'deleted'; }
  const id = p.id || uid();
  const finishedAt = v.status === 'done' ? p.finishedAt || Date.now() : null;
  const { _action, ...fields } = v;
  await db.put('projects', { counts: {}, assignments: {}, ...p, ...fields, id, finishedAt, createdAt: p.createdAt || Date.now(), updatedAt: Date.now() });
  return id;
}

/** Recipe picker sheet. Resolves to a recipe, 'scratch' or null. */
function pickRecipe(recipes, recentIds) {
  return new Promise((resolve) => {
    let settled = false, q = '';
    const dlg = h('dialog', { class: 'sheet picker' });
    const done = (v) => { if (settled) return; settled = true; dlg.close(); dlg.remove(); resolve(v); };
    const list = h('div', { class: 'picker-list' });
    const item = (r) => h('button', { type: 'button', class: 'picker-item', onclick: () => done(r) },
      r.photoId ? photoImg(r.photoId) : h('span', { class: 'nophoto thumb-sm' }),
      h('span', {}, h('strong', {}, r.name || 'Uten navn'), h('span', { class: 'muted small' }, r.collection || NO_COLLECTION)));
    const draw = () => {
      const match = (r) => !q || [r.name, r.collection, r.technique].join(' ').toLowerCase().includes(q);
      const recent = q ? [] : recentIds.map((id) => recipes.find((r) => r.id === id)).filter(Boolean);
      const groups = new Map();
      for (const r of recipes.filter(match)) {
        const c = r.collection || NO_COLLECTION;
        if (!groups.has(c)) groups.set(c, []);
        groups.get(c).push(r);
      }
      const sorted = [...groups].sort(([a], [b]) => (a === NO_COLLECTION) - (b === NO_COLLECTION) || a.localeCompare(b, 'nb'));
      mount(list,
        recent.length ? [h('h3', {}, 'Nylig brukt'), recent.map(item)] : null,
        sorted.map(([c, rs]) => [h('h3', {}, c), rs.map(item)]),
        !groups.size ? h('p', { class: 'muted' }, recipes.length ? 'Ingen treff.' : 'Ingen oppskrifter ennå.') : null);
    };
    dlg.append(h('div', { class: 'form' },
      h('h2', {}, 'Nytt prosjekt'),
      h('p', { class: 'muted small' }, 'Velg oppskriften du vil lage.'),
      recipes.length > 6 ? h('input', { type: 'search', placeholder: 'Søk oppskrift …', oninput: (e) => { q = e.target.value.trim().toLowerCase(); draw(); } }) : null,
      list,
      h('div', { class: 'actions' },
        h('button', { type: 'button', onclick: () => done('scratch') }, 'Start uten oppskrift'),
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
  const [recipes, projects] = await Promise.all([db.all('recipes'), db.all('projects')]);
  recipes.sort((a, b) => (a.name || '').localeCompare(b.name || '', 'nb'));
  const recent = [...new Set(projects.filter((p) => p.recipeId)
    .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)).map((p) => p.recipeId))].slice(0, 3);
  const choice = await pickRecipe(recipes, recent);
  if (!choice) return null;
  if (choice === 'scratch') { const id = await editMeta(); return id && id !== 'deleted' ? id : null; }
  return projectFromRecipe(choice, 'active');
}

/**
 * Finishing is separate from documenting: she may photograph later, photograph a
 * whole bouquet, or not document it at all.
 */
export async function finishProject(p) {
  const choice = await chooseDialog({
    title: 'Ferdig med prosjektet?',
    options: [
      { value: 'journal', label: 'Ferdig – legg i dagboken', hint: 'Med bilde, eller bare noen ord' },
      { value: 'later', label: 'Ferdig – ikke nå', hint: 'Du kan legge til bilde fra prosjektet senere' },
    ],
  });
  if (!choice) return false;
  Object.assign(p, { status: 'done', finishedAt: Date.now(), updatedAt: Date.now() });
  await db.put('projects', p);
  if (choice === 'journal') {
    const r = await editEntry({ projectId: p.id, title: p.name, text: '' });
    if (r === 'saved') {
      const latest = (await sortedEntries()).find((e) => e.projectId === p.id);
      if (latest) { location.hash = entryHref(latest); return true; }
    }
  }
  location.hash = projectHref(p);
  return true;
}

// ---------- Shared bits ----------

const linkedEntries = (entries, p) => entries.filter((e) => e.projectId === p.id);
const coverOf = (entries, p) => linkedEntries(entries, p).find((e) => firstPhoto(e));
const deler = (pr) => (pr.count ? `${pr.finished} av ${pr.count} deler ferdige` : 'Ingen deler');

// ---------- List page with tabs ----------

export async function render(root, arg) {
  if (arg === 'new') {
    history.replaceState(null, '', '#/plan');
    await renderList(root, 'active');
    const id = await newProject();
    if (id) location.hash = `#/plan/${id}`;
    return;
  }
  const tab = arg === 'ideer' ? 'idea' : arg === 'ferdige' ? 'done' : !arg ? 'active' : null;
  if (tab) return renderList(root, tab);
  return renderProject(root, arg);
}

async function renderList(root, tab) {
  const [projectsRaw, entries] = await Promise.all([db.all('projects'), sortedEntries()]);
  const projects = [];
  for (const p of projectsRaw) projects.push(await ensureSnapshot(p));
  const counts = Object.fromEntries(TABS.map(([s]) => [s, projects.filter((p) => p.status === s).length]));
  const shown = projects.filter((p) => p.status === tab)
    .sort((a, b) => tab === 'done' ? (b.finishedAt || b.updatedAt || 0) - (a.finishedAt || a.updatedAt || 0) : (b.updatedAt || 0) - (a.updatedAt || 0));
  const create = async () => { const id = await newProject(); if (id) location.hash = `#/plan/${id}`; };

  let body;
  if (!shown.length) {
    body = h('p', { class: 'empty' }, {
      active: 'Ingen prosjekter pågår. Åpne en oppskrift og trykk «Begynn å lage».',
      idea: 'Ingen idéer ennå. «Lagre som idé» på en oppskrift legger den her.',
      done: 'Ferdige prosjekter havner her, med bildet fra dagboken.',
    }[tab]);
  } else if (tab === 'active') {
    body = shown.map((p) => {
      const pr = progressOf(p);
      const cover = coverOf(entries, p);
      return h('a', { class: 'card project-card', href: projectHref(p) },
        cover ? photoImg(firstPhoto(cover), { class: 'project-thumb' }) : null,
        h('span', { class: 'project-card-main' },
          h('strong', {}, p.name || 'Uten navn'),
          pr.next ? h('span', { class: 'small' }, `Neste: ${pr.next.name} (${pr.next.done}/${pr.next.total})`)
            : pr.nextItem ? h('span', { class: 'small' }, `Neste: ${pr.nextItem.text}`) : null,
          h('span', { class: 'small muted' }, deler(pr))));
    });
  } else if (tab === 'idea') {
    const ctx = await libraryContext();
    body = shown.map((p) => {
      const rd = readiness(p, ctx);
      const [label, cls] = READY[rd.state];
      const short = [...rd.materials, ...rd.supplies].filter((x) => x.cls === 'short');
      return h('a', { class: `card project-card idea ${cls}`, href: projectHref(p) },
        h('span', { class: 'project-card-main' },
          h('strong', {}, p.name || 'Uten navn'),
          h('span', { class: `ready-badge ${cls}` }, label),
          short.length ? h('span', { class: 'small' }, `Mangler: ${short.slice(0, 3).map((x) => x.label).join(', ')}${short.length > 3 ? ` og ${short.length - 3} til` : ''}`) : null));
    });
  } else {
    body = h('div', { class: 'done-grid' }, shown.map((p) => {
      const cover = coverOf(entries, p);
      return h('a', { class: 'thumb done-plate', href: projectHref(p) },
        cover ? mountedPhoto(cover, false) : h('div', { class: 'plate-photo' }, h('div', { class: 'nophoto' }, h('span', {}, p.name || ''))),
        h('span', { class: 'caption' }, h('strong', {}, p.name || 'Uten navn'), h('br'), p.finishedAt ? new Date(p.finishedAt).toLocaleDateString('nb-NO') : ''));
    }));
  }

  mount(root,
    pageHeader('Prosjekter', h('button', { class: 'primary', onclick: create }, '+ Nytt')),
    h('nav', { class: 'segmented', 'aria-label': 'Prosjektstatus' },
      TABS.map(([s, label]) => h('a', { href: tabHref(s), class: s === tab ? 'active' : '' }, `${label} (${counts[s]})`))),
    body,
  );
}

// ---------- Project page: content depends on status ----------

async function renderProject(root, id) {
  let p = await db.get('projects', id);
  if (!p) { mount(root, pageHeader('Fant ikke prosjektet', null, { href: '#/plan', label: 'Prosjekter' })); return; }
  p = await ensureSnapshot(p);
  const [entries, ctx, cal] = await Promise.all([sortedEntries(), libraryContext(), calibration()]);
  const rd = readiness(p, ctx);
  const pr = progressOf(p);
  const linked = linkedEntries(entries, p);
  const rerender = () => renderProject(root, id);
  const save = async (patch) => { Object.assign(p, patch, { updatedAt: Date.now() }); await db.put('projects', p); };

  // Counters (also usable here without opening the work view).
  async function bump(c, delta) {
    const wasDone = progressOf(p).allDone;
    const next = Math.max(0, Math.min(c.total, (p.counts?.[c.id] || 0) + delta));
    await save({ counts: { ...(p.counts || {}), [c.id]: next } });
    if (p.status === 'active' && !wasDone && progressOf(p).allDone) { if (await finishProject(p)) return; }
    rerender();
  }
  const counterList = () => (pr.comps.length ? h('ul', { class: 'counter-list' }, pr.comps.map((c) => h('li', { class: c.complete ? 'complete' : '' },
    h('span', { class: 'counter-name' }, c.name),
    h('span', { class: 'counter' },
      h('button', { class: 'step', 'aria-label': `Én mindre ${c.name}`, onclick: () => bump(c, -1), disabled: c.done <= 0 }, '−'),
      h('span', { class: 'count' }, `${c.done}/${c.total}`),
      h('button', { class: 'step', 'aria-label': `Én til ${c.name}`, onclick: () => bump(c, 1), disabled: c.complete }, '+'))))) : null);

  // Her own extra steps (and the whole checklist for projects without a recipe).
  const checklist = () => {
    const input = h('input', { type: 'text', placeholder: 'Legg til et steg …', enterkeyhint: 'done' });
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
  const beadOptions = ctx.beads.slice().sort((a, b) => (a.location || 'ZZ').localeCompare(b.location || 'ZZ', undefined, { numeric: true }));
  const matRow = (m) => h('div', { class: `need ${m.cls}` },
    h('div', { class: 'need-main' },
      h('span', { class: 'swatch', style: swatchStyle(m.bead?.color) }),
      h('strong', {}, m.label),
      h('span', { class: 'muted small' }, m.grams ? ` ${num(m.grams)} g · ≈ ${fmtLen(m.grams * cal.cmPerGram)}` : '')),
    h('div', { class: 'need-sub' },
      h('select', {
        'aria-label': `Perler for ${m.label}`,
        onchange: async (e) => { await save({ assignments: { ...(p.assignments || {}), [m.role]: e.target.value } }); rerender(); },
      }, h('option', { value: '' }, '– velg perler –'),
      beadOptions.map((b) => h('option', { value: b.id, selected: b.id === m.bead?.id }, `${b.location || '–'} ${b.name || 'uten navn'}`))),
      h('span', { class: 'need-status' }, m.status)));
  const supplyRow = (s) => h('div', { class: `need ${s.cls}` }, h('div', { class: 'need-main' }, h('strong', {}, s.label), h('span', { class: 'need-status' }, s.status)));
  const needsBlock = () => (rd.state === 'none' ? null : h('section', { class: 'needs' },
    rd.materials.length ? [h('p', { class: 'muted small' }, 'Perler – velg hvilke perler du bruker til hver farge.'), rd.materials.map(matRow)] : null,
    rd.supplies.length ? [h('p', { class: 'muted small needs-sub' }, 'Tråd og utstyr'), rd.supplies.map(supplyRow)] : null,
    h('div', { class: 'row' },
      rd.materials.length ? h('a', { class: 'button', href: `#/beads/finn/p-${p.id}` }, 'Finn perlene') : null,
      rd.state !== 'ok' ? h('a', { class: 'button', href: '#/beads/handleliste' }, 'Handlelisten') : null)));

  const photos = () => h('section', { class: 'project-photos' },
    h('div', { class: 'title-row' },
      h('h3', {}, 'Bilder i dagboken'),
      h('button', { class: 'link', onclick: async () => { if (await editEntry({ projectId: p.id })) rerender(); } }, '+ Bilde')),
    linked.length
      ? h('div', { class: 'thumbs' }, linked.slice(0, 6).map((e) => h('a', { class: 'thumb', href: entryHref(e) },
          mountedPhoto(e, false), h('span', { class: 'caption' }, fmtDate(e.date)))))
      : h('p', { class: 'muted small' }, 'Ingen bilder ennå.'));

  const header = [
    h('a', { class: 'back', href: tabHref(p.status) }, '‹ Prosjekter'),
    h('p', { class: 'eyebrow' }, STATUS[p.status] + (p.qty > 1 ? ` · ${p.qty} stk` : '')),
    h('h1', {}, p.name || 'Uten navn'),
    p.recipeId ? h('a', { class: 'recipe-link small', href: `#/recipes/${p.recipeId}` }, `Oppskrift: ${p.snapshot?.recipeName || 'åpne'} ›`) : null,
    p.notes ? h('p', { class: 'pre muted' }, p.notes) : null,
  ];
  const editBtn = h('button', { class: 'link', onclick: async () => { const r = await editMeta(p); if (r === 'deleted') location.replace('#/plan'); else if (r) rerender(); } }, 'Rediger prosjekt');
  const workBtn = pr.comps.length ? h('a', { class: 'button primary wide', href: `#/arbeid/${p.id}` }, p.status === 'active' ? 'Fortsett i arbeidsmodus' : 'Arbeidsmodus') : null;

  let body;
  if (p.status === 'idea') {
    const [label, cls] = READY[rd.state];
    const short = [...rd.materials, ...rd.supplies].filter((x) => x.cls === 'short');
    const check = [...rd.materials, ...rd.supplies].filter((x) => x.cls === 'check');
    body = [
      h('section', { class: `readiness ${cls}` },
        h('p', { class: 'readiness-title' }, label),
        short.length ? h('p', {}, 'Mangler: ', short.map((x) => x.label + (x.missing ? ` (ca. ${num(Math.ceil(x.missing), 0)} g)` : '')).join(', ')) : null,
        check.length ? h('p', { class: 'small' }, 'Bør sjekkes: ', check.map((x) => x.label).join(', ')) : null,
        h('p', { class: 'small muted' }, 'Bare et råd – du kan begynne uansett.'),
        h('button', { class: 'primary', onclick: async () => { await save({ status: 'active' }); location.hash = pr.comps.length ? `#/arbeid/${p.id}` : projectHref(p); } }, 'Begynn å lage')),
      needsBlock(),
      pr.comps.length ? h('details', { class: 'steps' }, h('summary', {}, `Deler (${pr.comps.length})`),
        h('ul', { class: 'plain' }, pr.comps.map((c) => h('li', {}, `${c.name} × ${c.total}`)))) : null,
      h('details', { class: 'steps' }, h('summary', {}, `Egne steg (${(p.items || []).length})`), checklist()),
      editBtn,
    ];
  } else if (p.status === 'active') {
    body = [
      workBtn,
      h('p', { class: 'muted small' }, deler(pr)),
      counterList(),
      h('h3', { class: 'own-steps' }, pr.comps.length ? 'Egne steg' : 'Steg'),
      checklist(),
      photos(),
      rd.state !== 'none'
        ? h('details', { class: 'needs-details' }, h('summary', {}, `Perler og utstyr – ${READY[rd.state][0].toLowerCase()}`), needsBlock())
        : null,
      h('div', { class: 'row' }, h('button', { onclick: () => finishProject(p) }, 'Marker som ferdig'), editBtn),
    ];
  } else {
    const cover = linked.find((e) => firstPhoto(e));
    body = [
      cover ? h('a', { class: 'plate post-mount', href: entryHref(cover) }, mountedPhoto(cover, true, 'post-photo')) : null,
      h('p', { class: 'muted small' }, `Ferdig ${p.finishedAt ? new Date(p.finishedAt).toLocaleDateString('nb-NO') : ''}`),
      photos(),
      rd.materials.length ? h('details', { class: 'steps' }, h('summary', {}, 'Perler som ble brukt'),
        h('ul', { class: 'plain' }, rd.materials.map((m) => h('li', {}, h('span', { class: 'swatch', style: swatchStyle(m.bead?.color) }), ` ${m.label}${m.bead ? ` → ${m.bead.name}` : ''} · ca. ${num(m.grams)} g`)))) : null,
      h('div', { class: 'row' },
        p.snapshot ? h('button', {
          onclick: async () => {
            const nid = uid();
            await db.put('projects', {
              ...p, id: nid, name: p.name, status: 'active', counts: {}, items: (p.items || []).map((i) => ({ ...i, id: uid(), done: false })),
              createdAt: Date.now(), updatedAt: Date.now(), finishedAt: null,
            });
            location.hash = `#/plan/${nid}`;
          },
        }, 'Lag en til') : null,
        h('button', { onclick: async () => { await save({ status: 'active', finishedAt: null }); rerender(); } }, 'Gjenåpne'),
        editBtn),
      h('p', { class: 'muted small' }, '«Lag en til» bruker de samme perlene og samme oppskrift som denne gangen.'),
    ];
  }

  mount(root, header, body);
}
