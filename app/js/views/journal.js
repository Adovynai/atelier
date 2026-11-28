import { h, mount, formDialog, downscale, hasFile, today, fmtDate, pageHeader, consumeNew } from '../ui.js';
import { db, uid } from '../db.js';
import { savePhoto, deletePhotos, photoImg } from '../photos.js';

/** First photo id of an entry (or a recipe's photoId). */
export const firstPhoto = (e) => e?.photoId || e?.photoIds?.[0] || null;

/** Open the entry form. Resolves to 'saved', 'deleted' or null (cancelled). */
export async function editEntry(e = {}) {
  // "Belongs to project": ideas and projects in progress, plus the current link.
  const projects = (await db.all('projects')).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  const choices = projects.filter((p) => p.status !== 'done' || p.id === e.projectId);
  const options = { '': 'Ingen' };
  for (const p of choices) options[p.id] = `${p.name || 'Uten navn'}${p.status === 'done' ? ' (ferdig)' : ''}`;
  // New entries default to the project in progress that was touched last.
  const preset = 'projectId' in e ? (e.projectId || '') : e.id ? '' : (projects.find((p) => p.status === 'active')?.id || '');

  const v = await formDialog({
    title: e.id ? 'Rediger innlegg' : 'Nytt innlegg',
    fields: [
      { name: 'photo', label: firstPhoto(e) ? 'Bytt bilde' : 'Bilde', type: 'file', accept: 'image/*' },
      { name: 'date', label: 'Dato', type: 'date', value: e.date || today() },
      { name: 'title', label: 'Tittel', value: e.title, placeholder: 'Hva laget du?' },
      { name: 'text', label: 'Notater', type: 'textarea', rows: 6, value: e.text, placeholder: 'Hva fungerte, hva vil du gjøre annerledes neste gang …' },
      ...(choices.length || preset ? [{ name: 'projectId', label: 'Hører til prosjekt', type: 'select', options, value: preset }] : []),
    ],
    onDelete: !!e.id,
  });
  if (!v) return null;
  if (v === 'delete') {
    await db.del('journal', e.id);
    await deletePhotos(e.photoIds || []);
    return 'deleted';
  }
  let photoIds = e.photoIds || [];
  if (hasFile(v.photo)) {
    const id = await savePhoto(await downscale(v.photo));
    await deletePhotos(photoIds.slice(0, 1)); // replace the main photo
    photoIds = [id, ...photoIds.slice(1)];
  }
  const { photo, _action, ...fields } = v;
  await db.put('journal', { ...e, ...fields, photoIds, projectId: v.projectId || null, id: e.id || uid(), updatedAt: Date.now() });
  // Writing about a project counts as working on it (keeps "last edited" honest).
  if (v.projectId) {
    const p = await db.get('projects', v.projectId);
    if (p) await db.put('projects', { ...p, updatedAt: Date.now() });
  }
  return 'saved';
}

/** Newest first; same-day entries by last edit. */
export async function sortedEntries() {
  return (await db.all('journal'))
    .sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.updatedAt || 0) - (a.updatedAt || 0));
}

export const entryHref = (e) => `#/journal/${e.id}`;

/** Plate number: the oldest entry is Pl. 1. `i` is the index in the newest-first list. */
export const plateNo = (i, total) => total - i;

/** "2026-11-27" -> "27.11.2026" */
export const shortDate = (iso) => (iso ? iso.split('-').reverse().join('.') : '');

/** Photo mounted with four corners (or a placeholder with the title). */
export function mountedPhoto(e, corners = true, imgClass = '') {
  const pid = firstPhoto(e);
  return h('div', { class: 'plate-photo' },
    corners ? ['tl', 'tr', 'bl', 'br'].map((c) => h('span', { class: `corner ${c}`, 'aria-hidden': 'true' })) : null,
    pid
      ? photoImg(pid, { class: imgClass })
      : h('div', { class: 'nophoto' }, h('span', {}, e.title || e.name || 'Uten tittel')));
}

export async function render(root, arg) {
  if (arg && arg !== 'new') return renderEntry(root, arg);

  const entries = await sortedEntries();
  const create = async () => { if (await editEntry()) render(root); };

  mount(root,
    pageHeader('Dagbok', h('button', { class: 'primary', onclick: create }, '+ Nytt')),
    entries.length
      ? entries.map((e, i) => h('a', { class: 'plate entry-plate', href: entryHref(e) },
          mountedPhoto(e),
          h('div', { class: 'label' },
            h('div', { class: 'label-head' }, h('span', {}, `Pl. ${plateNo(i, entries.length)}`), h('span', {}, shortDate(e.date))),
            h('span', { class: 'label-title' }, e.title || 'Uten tittel'),
            e.text ? h('p', { class: 'clamp' }, e.text) : null)))
      : h('p', { class: 'empty' }, 'Ingen innlegg ennå. Skriv et etter en perleøkt, gjerne med bilde av resultatet.'),
  );

  if (arg === 'new') { consumeNew('journal'); create(); }
}

/** Single post: full photo on its mount, typed label, notes; editing is a separate step. */
async function renderEntry(root, id) {
  const entries = await sortedEntries();
  const i = entries.findIndex((x) => x.id === id);
  const e = entries[i];
  if (!e) {
    mount(root, pageHeader('Fant ikke innlegget', null, { href: '#/journal', label: 'Dagbok' }));
    return;
  }
  const project = e.projectId ? await db.get('projects', e.projectId) : null;
  const edit = async () => {
    const r = await editEntry(e);
    if (r === 'deleted') location.replace('#/journal');
    else if (r) renderEntry(root, id);
  };

  mount(root,
    h('a', { class: 'back', href: '#/journal' }, '‹ Dagbok'),
    h('article', { class: 'post' },
      firstPhoto(e)
        ? h('div', { class: 'plate post-mount' },
            mountedPhoto(e, true, 'post-photo'),
            h('div', { class: 'label' },
              h('div', { class: 'label-head' }, h('span', {}, `Pl. ${plateNo(i, entries.length)}`), h('span', {}, shortDate(e.date))),
              h('h1', { class: 'label-title' }, e.title || 'Uten tittel')))
        : null,
      firstPhoto(e) ? null : h('time', { datetime: e.date }, `Pl. ${plateNo(i, entries.length)} · ${fmtDate(e.date)}`),
      firstPhoto(e) ? null : h('h1', {}, e.title || 'Uten tittel'),
      project ? h('a', { class: 'recipe-link small', href: `#/plan/${project.id}` }, `Prosjekt: ${project.name || 'uten navn'} ›`) : null,
      e.text ? h('p', { class: 'pre' }, e.text) : h('p', { class: 'muted' }, 'Ingen notater.'),
      h('button', { onclick: edit }, 'Rediger')),
  );
}
