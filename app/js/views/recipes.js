import { h, mount, pageHeader, richText, safeUrl, swatchStyle } from '../ui.js';
import { db } from '../db.js';
import { photoImg } from '../photos.js';
import { materialsOf, componentsOf, beadFor, num, fmtLen, calibration, snapshotFor } from '../model.js';
import { projectFromRecipe } from './plan.js';
import { mountedPhoto } from './journal.js';
import { renderEditor } from './recipe-edit.js';

export const RECIPE_LEVELS = { '': '–', beginner: 'Nybegynner', intermediate: 'Middels', advanced: 'Avansert' };
const NO_COLLECTION = 'Egne oppskrifter';
const recipeHref = (r) => `#/recipes/${r.id}`;
const SINGULAR = { blomster: 'blomst', grener: 'gren', stilker: 'stilk', buketter: 'bukett', 'stilker (liten)': 'liten stilk' };
const perUnit = (y) => (y ? `Perler per ${SINGULAR[y] || 'stk'}` : 'Perler');

export async function render(root, arg, rest = []) {
  if (arg === 'new' || arg === 'ny') return renderEditor(root, null);
  if (arg && rest[0] === 'rediger') return renderEditor(root, arg);
  if (arg) return renderRecipe(root, arg);
  return renderList(root);
}

async function renderList(root) {
  const recipes = await db.all('recipes');
  recipes.sort((a, b) => (a.name || '').localeCompare(b.name || '', 'nb'));
  let filter = '';
  const list = h('div', {});

  const card = (r) => h('a', { class: 'card recipe-row', href: recipeHref(r) },
    r.photoId ? photoImg(r.photoId) : h('div', { class: 'nophoto thumb-sm' }),
    h('span', {},
      h('strong', {}, r.name || 'Uten navn'),
      h('span', { class: 'muted small' }, [RECIPE_LEVELS[r.level] !== '–' ? RECIPE_LEVELS[r.level] : null, r.technique].filter(Boolean).join(' · '))));

  function draw() {
    const shown = recipes.filter((r) => !filter ||
      [r.name, r.collection, r.technique, r.source, r.steps, r.beads, r.materialsText,
        ...(r.components || []).map((c) => `${c.name} ${(c.facts || []).join(' ')}`)].join(' ').toLowerCase().includes(filter));
    const groups = new Map();
    for (const r of shown) {
      const c = r.collection || NO_COLLECTION;
      if (!groups.has(c)) groups.set(c, []);
      groups.get(c).push(r);
    }
    const names = [...groups.keys()].sort((a, b) => (a === NO_COLLECTION) - (b === NO_COLLECTION) || a.localeCompare(b, 'nb'));
    mount(list, names.length
      ? names.map((c) => h('section', { class: 'recipe-group' }, h('h2', {}, c), groups.get(c).map(card)))
      : h('p', { class: 'empty' }, recipes.length ? 'Ingen treff.' : 'Ingen oppskrifter ennå. Skriv inn en selv, eller importer en oppskriftspakke under Innstillinger.'));
  }

  mount(root,
    pageHeader('Oppskrifter', h('a', { class: 'button primary', href: '#/recipes/ny' }, '+ Ny')),
    recipes.length ? h('input', { type: 'search', placeholder: 'Søk navn, farge, teknikk …', oninput: (e) => { filter = e.target.value.trim().toLowerCase(); draw(); } }) : null,
    list,
  );
  draw();
}

async function renderRecipe(root, id) {
  const r = await db.get('recipes', id);
  if (!r) { mount(root, pageHeader('Fant ikke oppskriften', null, { href: '#/recipes', label: 'Oppskrifter' })); return; }
  const [beads, cal, notes] = await Promise.all([db.all('beads'), calibration(), db.all('notes')]);
  const myNotes = notes.filter((n) => n.recipeId === r.id);
  const recipeNote = myNotes.find((n) => !n.componentId);
  const materials = materialsOf(r);
  const comps = componentsOf(r);
  const structured = !!r.components?.length || !!r.parts?.length;

  const start = async (status) => {
    const pid = await projectFromRecipe(r, status);
    if (pid) location.hash = status === 'active' && comps.length ? `#/arbeid/${pid}` : `#/plan/${pid}`;
  };

  // Bouquets: totals summed from the flowers.
  let totals = null;
  if (r.parts?.length) {
    const snap = await snapshotFor(r);
    const total = snap.materials.reduce((a, m) => a + (m.gramsPerUnit || 0), 0);
    if (snap.materials.length) {
      totals = h('details', { class: 'totals' },
        h('summary', {}, `Totalt perler (ca. ${num(total, 0)} g)`),
        h('ul', { class: 'plain' }, snap.materials.sort((a, b) => b.gramsPerUnit - a.gramsPerUnit)
          .map((m) => h('li', {}, `${m.label}: ${num(m.gramsPerUnit)} g · ≈ ${fmtLen(m.gramsPerUnit * cal.cmPerGram)}`))));
    }
  }

  const fact = (label, value) => (value ? h('div', { class: 'fact' }, h('dt', {}, label), h('dd', {}, value)) : null);
  const materialChips = materials.length ? h('div', { class: 'chips' }, materials.map((m) => {
    const b = beadFor(null, m, beads);
    return h('span', { class: 'chip', title: b ? `${b.name} ${b.location || ''}` : 'ikke registrert' },
      h('span', { class: 'swatch', style: swatchStyle(b?.color) }),
      `${m.label}${m.gramsPerUnit ? ` ${num(m.gramsPerUnit)} g` : ''}${b?.location ? ` · ${b.location}` : ''}`);
  })) : (r.beads || null);
  const supplies = r.supplyNeeds?.length ? r.supplyNeeds.map((n) => n.label).join(' · ') : r.materialsText;

  // Personal notes: stored apart from the recipe, so updated patterns never overwrite them.
  const noteBox = h('textarea', { rows: 3, placeholder: 'Det du vil huske neste gang: endringer, farger som fungerte …' }, recipeNote?.text || '');
  const noteStatus = h('span', { class: 'muted small', role: 'status' });
  const saveNote = async () => {
    const text = noteBox.value.trim();
    const nid = `n-${r.id}`;
    if (text) await db.put('notes', { id: nid, recipeId: r.id, componentId: '', text, updatedAt: Date.now() });
    else if (recipeNote) await db.del('notes', nid);
    noteStatus.textContent = 'Lagret.';
  };

  const video = safeUrl(r.video);
  mount(root,
    h('a', { class: 'back', href: '#/recipes' }, '‹ Oppskrifter'),
    h('article', { class: 'post recipe-detail' },
      r.photoId ? h('div', { class: 'plate post-mount recipe-mount' }, mountedPhoto({ photoId: r.photoId, title: r.name }, true, 'post-photo')) : null,
      r.collection ? h('p', { class: 'eyebrow' }, r.collection) : null,
      h('h1', {}, r.name || 'Uten navn'),
      (r.warnings || []).map((w) => h('p', { class: 'warning' }, h('strong', {}, 'Må kontrolleres: '), w)),
      h('dl', { class: 'facts' },
        fact('Nivå', RECIPE_LEVELS[r.level] !== '–' ? RECIPE_LEVELS[r.level] : null),
        fact('Teknikk', r.technique),
        fact(perUnit(r.yields), materialChips),
        fact('Utstyr', supplies)),
      totals,
      r.reference ? null : h('div', { class: 'recipe-actions main' },
        h('button', { class: 'primary', onclick: () => start('active') }, 'Begynn å lage')),
      r.reference ? null : h('div', { class: 'recipe-actions' },
        h('button', { onclick: () => start('idea') }, 'Lagre som idé'),
        comps.length ? h('a', { class: 'button', href: `#/arbeid/r-${r.id}` }, 'Arbeidsmodus') : null,
        materials.length ? h('a', { class: 'button', href: `#/beads/finn/r-${r.id}` }, 'Finn perlene') : null),
      video ? h('a', { class: 'button video', href: video, target: '_blank', rel: 'noopener noreferrer' }, 'Se videoen') : null,

      structured
        ? h('section', { class: 'components' },
            h('h2', {}, r.parts?.length ? 'Blomster i buketten' : 'Deler'),
            comps.map((c) => h('details', { class: 'component' },
              h('summary', {}, h('strong', {}, c.name), c.qtyPerUnit > 1 ? ` × ${c.qtyPerUnit}` : '', c.warning ? h('span', { class: 'warn-dot', title: 'Må kontrolleres' }, ' !') : null),
              c.recipeId ? h('a', { class: 'recipe-link small', href: `#/recipes/${c.recipeId}` }, 'Åpne oppskriften ›') : null,
              c.facts?.length ? h('ul', { class: 'facts-list' }, c.facts.map((f) => h('li', {}, f))) : null,
              c.warning ? h('p', { class: 'warning small' }, c.warning) : null,
              c.instructions ? richText(c.instructions) : null,
              myNotes.filter((n) => n.componentId === c.id).map((n) => h('p', { class: 'my-note small' }, h('strong', {}, 'Mitt notat: '), n.text)),
              c.pages ? h('p', { class: 'muted small' }, `Mønsteret s. ${c.pages}`) : null)),
            r.steps && !r.components?.length && !r.parts?.length ? richText(r.steps) : null,
            r.parts?.length && r.steps ? richText(r.steps) : null)
        : (r.steps ? richText(r.steps) : null),

      h('section', { class: 'my-notes' },
        h('h2', {}, 'Mine notater'),
        noteBox,
        h('div', { class: 'row' }, h('button', { onclick: saveNote }, 'Lagre notat'), noteStatus)),

      r.source ? h('p', { class: 'muted small source' }, 'Kilde: ', r.source) : null,
      r.origin ? h('p', { class: 'muted small' }, `Fra oppskriftspakke, versjon ${r.revision || 1}${r.editedByUser ? ' – endret av deg (oppdateringer hoppes over)' : ''}.`) : null,
      h('a', { class: 'button', href: `#/recipes/${r.id}/rediger` }, 'Rediger oppskriften')),
  );
}
