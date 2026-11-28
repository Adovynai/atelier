// «Til inspirasjon»: flowers she might want to make. No material needs, no
// shopping, no readiness of its own. An entry linked to a recipe shows that
// recipe's readiness as a hint; «Begynn å lage» turns it into a project.
import { h, mount, formDialog, downscale, hasFile, safeUrl, fmtDate } from '../ui.js';
import { db, uid } from '../db.js';
import { savePhoto, deletePhotos, photoImg } from '../photos.js';
import { libraryContext, recipeReadiness, readinessLists, READY } from '../model.js';

export const inspoHref = (i) => `#/plan/inspirasjon/${i.id}`;
const photoOf = (i, recipes) => i.photoId || recipes.find((r) => r.id === i.recipeId)?.photoId || null;

/** Create or edit an entry. Resolves to the id, 'deleted' or null. */
export async function editInspiration(i = {}) {
  const recipes = (await db.all('recipes')).filter((r) => r.kind !== 'technique' && !r.reference)
    .sort((a, b) => (a.name || '').localeCompare(b.name || '', 'nb'));
  const options = { '': 'Ingen' };
  for (const r of recipes) options[r.id] = r.name || 'Uten navn';
  const v = await formDialog({
    title: i.id ? 'Rediger inspirasjon' : 'Ny inspirasjon',
    intro: i.id ? null : 'En blomst du har lyst til å lage – med eller uten oppskrift.',
    fields: [
      { name: 'title', label: 'Blomst eller tittel', value: i.title, placeholder: 'f.eks. Ranunkel' },
      { name: 'photo', label: i.photoId ? 'Bytt bilde' : 'Bilde', type: 'file', accept: 'image/*' },
      { name: 'note', label: 'Notat', type: 'textarea', rows: 3, value: i.note, placeholder: 'f.eks. Til en vårbukett' },
      { name: 'url', label: 'Lenke', type: 'url', value: i.url, placeholder: 'https://…' },
      { name: 'recipeId', label: 'Oppskrift', type: 'select', options, value: i.recipeId || '' },
    ],
    onDelete: !!i.id,
  });
  if (!v) return null;
  if (v === 'delete') {
    await db.del('inspiration', i.id);
    if (i.photoId) await deletePhotos([i.photoId]);
    return 'deleted';
  }
  let photoId = i.photoId || null;
  if (hasFile(v.photo)) {
    const nid = await savePhoto(await downscale(v.photo));
    if (photoId) await deletePhotos([photoId]);
    photoId = nid;
  }
  const id = i.id || `i-${uid()}`;
  const title = v.title || options[v.recipeId] || 'Uten tittel';
  await db.put('inspiration', {
    ...i, id, title, note: v.note, url: safeUrl(v.url) || '', recipeId: v.recipeId || null, photoId,
    createdAt: i.createdAt || Date.now(), updatedAt: Date.now(),
  });
  return id;
}

/** «Lagre til inspirasjon» from a recipe page. */
export async function inspirationFromRecipe(r) {
  const v = await formDialog({
    title: 'Lagre til inspirasjon',
    intro: `«${r.name}» legges i inspirasjonssamlingen. Ingenting blir regnet som et prosjekt før du begynner.`,
    fields: [{ name: 'note', label: 'Notat (valgfritt)', type: 'textarea', rows: 3, placeholder: 'f.eks. Prøve de nye blå perlene' }],
    submitLabel: 'Lagre',
  });
  if (!v) return null;
  const id = `i-${uid()}`;
  await db.put('inspiration', { id, title: r.name, note: v.note, url: '', recipeId: r.id, photoId: null, createdAt: Date.now(), updatedAt: Date.now() });
  return id;
}

/** The collection: mounted plates, newest first. */
export async function inspirationList() {
  const [items, recipes] = await Promise.all([db.all('inspiration'), db.all('recipes')]);
  items.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  const add = async () => { const id = await editInspiration(); if (id) location.hash = `#/plan/inspirasjon/${id}`; };
  return [
    h('p', { class: 'muted small intro' }, 'Blomster du har lyst til å lage. Ingen lister å følge – bare idéer.'),
    items.length
      ? h('div', { class: 'inspo-grid' }, items.map((i) => {
          const pid = photoOf(i, recipes);
          return h('a', { class: 'thumb inspo-plate', href: inspoHref(i) },
            h('div', { class: 'plate-photo' }, pid ? photoImg(pid) : h('div', { class: 'nophoto' }, h('span', {}, i.title))),
            h('span', { class: 'caption' }, h('em', {}, i.title), i.note ? h('span', { class: 'inspo-note' }, i.note) : null));
        }))
      : h('p', { class: 'empty' }, 'Ingen inspirasjon ennå. Legg til en blomst du har sett, eller «Lagre til inspirasjon» på en oppskrift.'),
    h('button', { class: 'wide', onclick: add }, '+ Ny inspirasjon'),
  ];
}

/** One entry. `startProject(recipe)` and `newScratch(defaults)` come from plan.js to avoid a circular import. */
export async function renderInspiration(root, id, { startProject, newScratch }) {
  const i = await db.get('inspiration', id);
  if (!i) { mount(root, h('a', { class: 'back', href: '#/plan/inspirasjon' }, '‹ Inspirasjon'), h('p', { class: 'empty' }, 'Fant ikke denne.')); return; }
  const [recipes, projects] = await Promise.all([db.all('recipes'), db.all('projects')]);
  const recipe = i.recipeId ? recipes.find((r) => r.id === i.recipeId) : null;
  const used = projects.filter((p) => p.inspirationId === i.id);
  const pid = photoOf(i, recipes);

  let ready = null;
  const lib = recipe ? await libraryContext() : null;
  if (recipe && lib.beads.length) {
    const rd = await recipeReadiness(recipe, lib, projects);
    if (rd.state !== 'none') {
      const [label, cls] = READY[rd.state];
      const { short, check } = readinessLists(rd);
      ready = h('section', { class: `readiness ${cls}` },
        h('p', { class: 'readiness-title' }, label),
        short.length ? h('p', { class: 'small' }, 'Mangler: ', short.map((x) => x.label).join(', ')) : null,
        check.length ? h('p', { class: 'small' }, 'Bør sjekkes: ', check.map((x) => x.label + (x.hint ? ` (brukt ${x.hint.name}${x.hint.location ? ' ' + x.hint.location : ''} før)` : '')).join(', ')) : null,
        h('p', { class: 'small muted' }, 'For én stk. Bare et råd – du kan begynne uansett.'));
    }
  }

  const start = async () => {
    const nid = recipe ? await startProject(recipe, { inspirationId: i.id }) : await newScratch({ name: i.title, notes: i.note, inspirationId: i.id });
    if (nid) location.hash = recipe ? `#/arbeid/${nid}` : `#/plan/${nid}`;
  };
  const url = safeUrl(i.url);

  mount(root,
    h('a', { class: 'back', href: '#/plan/inspirasjon' }, '‹ Inspirasjon'),
    h('article', { class: 'post inspo-detail' },
      pid ? h('div', { class: 'plate post-mount' },
        h('div', { class: 'plate-photo' }, ['tl', 'tr', 'bl', 'br'].map((c) => h('span', { class: `corner ${c}`, 'aria-hidden': 'true' })), photoImg(pid, { class: 'post-photo' }))) : null,
      h('p', { class: 'eyebrow' }, `Til inspirasjon · ${fmtDate(new Date(i.createdAt || Date.now()).toISOString().slice(0, 10))}`),
      h('h1', {}, i.title || 'Uten tittel'),
      i.note ? h('p', { class: 'pre' }, i.note) : null,
      url ? h('a', { class: 'button', href: url, target: '_blank', rel: 'noopener noreferrer' }, 'Åpne lenken ›') : null,
      recipe ? h('a', { class: 'card recipe-row', href: `#/recipes/${recipe.id}` },
        recipe.photoId ? photoImg(recipe.photoId) : h('div', { class: 'nophoto thumb-sm' }),
        h('span', {}, h('strong', {}, recipe.name), h('span', { class: 'muted small' }, 'Oppskrift ›'))) : null,
      ready,
      h('div', { class: 'recipe-actions main' }, h('button', { class: 'primary', onclick: start }, 'Begynn å lage')),
      used.length ? h('p', { class: 'small' }, 'Laget: ', used.map((p, k) => [k ? ', ' : '', h('a', { href: `#/plan/${p.id}` }, p.name)])) : null,
      h('button', { onclick: async () => { const r = await editInspiration(i); if (r === 'deleted') location.replace('#/plan/inspirasjon'); else if (r) renderInspiration(root, id, { startProject, newScratch }); } }, 'Rediger')),
  );
}
