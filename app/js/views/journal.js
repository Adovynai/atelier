import { h, mount, formDialog, downscale, hasFile, today, fmtDate, pageHeader, consumeNew, shareOrDownload, toast, fold, alertDialog, errText, labelDialog } from '../ui.js';
import { db, uid, getAtelier } from '../db.js';
import { savePhoto, deletePhotos, photoImg, photoChange } from '../photos.js';

/** First photo id of an entry (or a recipe's photoId). */
export const firstPhoto = (e) => e?.photoId || e?.photoIds?.[0] || null;

/** Open the entry form. Resolves to 'saved', 'deleted' or null (cancelled). */
export async function editEntry(e = {}) {
  // "Belongs to project": ideas and projects in progress, plus the current link.
  const projects = (await db.all('projects')).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  const choices = projects.filter((p) => p.status !== 'done' || p.id === e.projectId);
  const options = { '': 'Ingen' };
  for (const p of choices) options[p.id] = `${p.name || 'Utan namn'}${p.status === 'done' ? ' (ferdig)' : ''}`;
  // New entries default to the project in progress that was touched last.
  const preset = 'projectId' in e ? (e.projectId || '') : e.id ? '' : (projects.find((p) => p.status === 'active')?.id || '');

  let saved = null;
  const v = await formDialog({
    title: e.id ? 'Rediger innlegg' : 'Nytt innlegg',
    fields: [
      { name: 'photo', label: firstPhoto(e) ? 'Bytt bilete' : 'Bilete', type: 'file', accept: 'image/*' },
      { name: 'date', label: 'Dato', type: 'date', value: e.date || today() },
      { name: 'title', label: 'Tittel', value: e.title, placeholder: 'Kva laga du?' },
      { name: 'text', label: 'Notat', type: 'textarea', rows: 6, value: e.text, placeholder: 'Kva fungerte, kva vil du gjere annleis neste gong …' },
      ...(choices.length || preset ? [{ name: 'projectId', label: 'Høyrer til prosjekt', type: 'select', options, value: preset }] : []),
    ],
    onDelete: !!e.id,
    // The sheet stays open (with her text) until the entry is safely stored.
    onSave: async (v) => {
      let photoIds = e.photoIds || [];
      const ch = photoChange(hasFile(v.photo) ? await downscale(v.photo) : null, hasFile(v.photo) ? photoIds.slice(0, 1) : []);
      if (ch.id) photoIds = [ch.id, ...photoIds.slice(1)]; // replace the main photo
      const { photo, _action, ...fields } = v;
      await db.put('journal', { ...e, ...fields, photoIds, projectId: v.projectId || null, id: e.id || uid(), updatedAt: Date.now() }, ch);
      saved = true;
    },
  });
  if (!v) return null;
  if (v === 'delete') {
    await db.del('journal', e.id);
    await deletePhotos(e.photoIds || []);
    return 'deleted';
  }
  if (!saved) return null;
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

/** «Pl.» (plate) in the herbarium, «Nr.» in the knitting room. */
const NO = () => (getAtelier() === 'strikk' ? 'Nr.' : 'Pl.');

/** Plate number: the oldest entry is Pl. 1. `i` is the index in the newest-first list. */
export const plateNo = (i, total) => total - i;

/** "2026-11-27" -> "27.11.2026" */
export const shortDate = (iso) => (iso ? iso.split('-').reverse().join('.') : '');

const MONTHS = ['januar', 'februar', 'mars', 'april', 'mai', 'juni', 'juli', 'august', 'september', 'oktober', 'november', 'desember'];

/** "2026-11-27" -> "2026-11"; '' when the date is missing or malformed. */
export function monthKey(iso) {
  const m = /^(\d{4})-(\d{2})/.exec(iso || '');
  return m && +m[2] >= 1 && +m[2] <= 12 ? `${m[1]}-${m[2]}` : '';
}

/** "2026-11" -> "November 2026" (or "desember" with lower = true). */
export function monthName(key, lower = false) {
  if (!key) return 'Utan dato';
  const name = MONTHS[+key.slice(5, 7) - 1];
  return lower ? name : `${name[0].toUpperCase()}${name.slice(1)} ${key.slice(0, 4)}`;
}

/** Sheet like a book's index: one line per year, a button per month with entries. Resolves to a month key or null. */
function monthIndex(months) {
  return new Promise((resolve) => {
    let settled = false;
    const dlg = h('dialog', { class: 'sheet' });
    const done = (v) => { if (settled) return; settled = true; dlg.close(); dlg.remove(); resolve(v); };
    const years = [];
    for (const [k, n] of months) {
      const y = k ? k.slice(0, 4) : 'Utan dato';
      if (!years.length || years[years.length - 1].y !== y) years.push({ y, ms: [] });
      years[years.length - 1].ms.push(h('button', { type: 'button', class: 'month-btn', onclick: () => done(k) },
        k ? monthName(k, true) : 'utan dato', h('span', { class: 'muted' }, ` (${n})`)));
    }
    dlg.append(h('div', { class: 'form month-index' },
      h('h2', {}, 'Gå til månad'),
      h('div', { class: 'month-years' }, years.map((y) => h('div', { class: 'month-year' },
        h('h3', {}, y.y), h('div', { class: 'month-btns' }, y.ms)))),
      h('div', { class: 'actions' }, h('span', { class: 'spacer' }), h('button', { type: 'button', onclick: () => done(null) }, 'Lukk'))));
    dlg.addEventListener('cancel', (e) => { e.preventDefault(); done(null); });
    labelDialog(dlg);
    document.body.append(dlg);
    dlg.showModal();
  });
}

/** Photo mounted with four corners (or a placeholder with the title). */
export function mountedPhoto(e, corners = true, imgClass = '') {
  const pid = firstPhoto(e);
  return h('div', { class: 'plate-photo' },
    corners ? ['tl', 'tr', 'bl', 'br'].map((c) => h('span', { class: `corner ${c}`, 'aria-hidden': 'true' })) : null,
    pid
      ? photoImg(pid, { class: imgClass })
      : h('div', { class: 'nophoto' }, h('span', {}, e.title || e.name || 'Utan tittel')));
}

// Where she was in the diary when she opened an entry, so «‹ Dagbok» or Back returns there.
// Kept only for list → entry → list; any other way of reaching the diary starts at the top.
let place = null; // { room, y, q }
const LIST = /^#\/journal\/?$/, ENTRY = /^#\/journal\/(?!new$)[^/]+$/;
addEventListener('hashchange', (ev) => {
  const from = String(ev.oldURL || '').replace(/^[^#]*/, ''), to = location.hash;
  if (!((LIST.test(from) && ENTRY.test(to)) || (ENTRY.test(from) && LIST.test(to)))) place = null;
});

export async function render(root, arg) {
  if (arg && arg !== 'new') return renderEntry(root, arg);

  const entries = await sortedEntries();
  const create = async () => { if (await editEntry()) render(root); };
  // Search: title, notes, date and the project's name; the plate numbers stay those of the whole diary.
  const projects = new Map((await db.all('projects')).map((p) => [p.id, p.name]));
  const hay = entries.map((e) => fold([e.title, e.text, e.date, shortDate(e.date), projects.get(e.projectId)].filter(Boolean).join(' ')));
  let q = '';
  let shown = []; // [key, count] of the months currently on screen, newest first
  const list = h('div', {});
  const plate = (e, i) => h('a', { class: 'plate entry-plate', href: entryHref(e), onclick: () => { place = { room: getAtelier(), y: window.scrollY, q }; } },
    mountedPhoto(e),
    h('div', { class: 'label' },
      h('div', { class: 'label-head' }, h('span', {}, `${NO()} ${plateNo(i, entries.length)}`), h('span', {}, shortDate(e.date))),
      h('span', { class: 'label-title' }, e.title || 'Utan tittel'),
      e.text ? h('p', { class: 'clamp' }, e.text) : null));
  function draw() {
    jump.hidden = true;
    if (!entries.length) { mount(list, h('p', { class: 'empty empty-art', 'data-empty-art': 'diary' }, getAtelier() === 'strikk' ? 'Ingen innlegg enno. Skriv om noko du har strikka, gjerne med bilete.' : 'Ingen innlegg enno. Skriv eit etter ei perleøkt, gjerne med bilete av resultatet.')); return; }
    const f = fold(q.trim());
    const hits = entries.map((e, i) => [e, i]).filter(([, i]) => !f || hay[i].includes(f));
    // One section per month that has entries; its heading stays pinned while scrolling through it.
    const groups = [];
    for (const [e, i] of hits) {
      const k = monthKey(e.date);
      if (!groups.length || groups[groups.length - 1].k !== k) groups.push({ k, items: [] });
      groups[groups.length - 1].items.push(plate(e, i));
    }
    shown = groups.map((g) => [g.k, g.items.length]);
    mount(list,
      f ? h('p', { class: 'muted small' }, `${hits.length} treff i dagboka. `, h('a', { href: `#/recipes/sok/${encodeURIComponent(q.trim())}` }, 'Søk òg i oppskrifter og notat ›')) : null,
      groups.map((g) => h('section', { class: 'month', 'data-month': g.k },
        h('h2', { class: 'month-head' }, monthName(g.k)),
        g.items)));
    jump.hidden = shown.length < 2;
  }
  const search = h('input', { type: 'search', placeholder: 'Søk i dagboka …', 'aria-label': 'Søk i dagboka', oninput: (e) => { q = e.target.value; draw(); } });
  const jump = h('button', { type: 'button', class: 'month-jump', 'aria-label': 'Gå til månad', onclick: async () => {
    const k = await monthIndex(shown);
    if (k === null) return;
    const sec = [...list.querySelectorAll('section.month')].find((s) => s.dataset.month === k);
    sec?.scrollIntoView({ block: 'start' });
  } }, 'Månad');

  // «↑ Til toppen»: shows once she is more than a screen down; the listener goes when the list leaves the page.
  const toTop = h('button', { type: 'button', class: 'to-top', 'aria-label': 'Til toppen', hidden: true, onclick: () => window.scrollTo(0, 0) }, '↑');
  const onScroll = () => {
    if (!toTop.isConnected) { window.removeEventListener('scroll', onScroll); return; }
    toTop.hidden = window.scrollY < window.innerHeight;
  };
  window.addEventListener('scroll', onScroll, { passive: true });

  mount(root,
    toTop,
    pageHeader('Dagbok', h('span', { class: 'row title-actions' }, jump, h('button', { class: 'primary', onclick: create }, '+ Nytt'))),
    entries.length ? h('p', { class: 'small herb-link' }, h('a', { href: '#/herbarium' }, getAtelier() === 'strikk' ? 'Strikkeboka – skriv ut eller lagre dagboka ›' : 'Herbarium – skriv ut eller lagre dagboka ›')) : null,
    entries.length ? search : null,
    list,
  );
  draw();

  if (arg === 'new') { consumeNew('journal'); create(); return; }
  // Coming back from an entry: same search, same place (photo boxes have fixed heights, so the layout is ready now).
  const back = place?.room === getAtelier() ? place : null;
  place = null;
  if (back) {
    if (back.q) { q = back.q; search.value = q; draw(); }
    return { scrollY: back.y };
  }
}

/** Single post: full photo on its mount, typed label, notes; editing is a separate step. */
async function renderEntry(root, id) {
  const entries = await sortedEntries();
  const i = entries.findIndex((x) => x.id === id);
  const e = entries[i];
  if (!e) {
    mount(root, pageHeader('Fann ikkje innlegget', null, { href: '#/journal', label: 'Dagbok' }));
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
              h('div', { class: 'label-head' }, h('span', {}, `${NO()} ${plateNo(i, entries.length)}`), h('span', {}, shortDate(e.date))),
              h('h1', { class: 'label-title' }, e.title || 'Utan tittel')))
        : null,
      firstPhoto(e) ? null : h('time', { datetime: e.date }, `${NO()} ${plateNo(i, entries.length)} · ${fmtDate(e.date)}`),
      firstPhoto(e) ? null : h('h1', {}, e.title || 'Utan tittel'),
      project ? h('a', { class: 'recipe-link small', href: `#/plan/${project.id}` }, `Prosjekt: ${project.name || 'utan namn'} ›`) : null,
      e.text ? h('p', { class: 'pre' }, e.text) : h('p', { class: 'muted' }, 'Ingen notat.'),
      h('div', { class: 'row' },
        h('button', { onclick: edit }, 'Rediger'),
        firstPhoto(e) ? h('button', { onclick: () => sharePlate(e, plateNo(i, entries.length)) }, 'Del som bilete') : null)),
  );
}

// ---------- A plate as an image (for sharing) ----------

const W = 1500;
function wrap(ctx, text, maxWidth, maxLines) {
  const lines = [];
  for (const para of text.split('\n')) {
    let line = '';
    for (const word of para.split(/\s+/)) {
      const t = line ? `${line} ${word}` : word;
      if (ctx.measureText(t).width > maxWidth && line) { lines.push(line); line = word; } else line = t;
    }
    lines.push(line);
  }
  if (lines.length > maxLines) { lines.length = maxLines; lines[maxLines - 1] = lines[maxLines - 1].replace(/\s*\S*$/, ' …'); }
  return lines;
}

/** Draw the entry as a mounted plate on paper (Canvas, no external services). */
export async function plateImage(e, no, includeNotes = false) {
  const { photoURL } = await import('../photos.js');
  const url = await photoURL(firstPhoto(e));
  const img = new Image();
  img.src = url;
  await img.decode();
  await Promise.all(['italic 64px "IM Fell English"', '30px "Courier Prime"', '34px "IM Fell English"'].map((f) => document.fonts.load(f).catch(() => {})));

  // Photo keeps its aspect ratio: fit inside 1260 × 1500.
  const s = Math.min(1260 / img.naturalWidth, 1500 / img.naturalHeight);
  const pw = Math.round(img.naturalWidth * s), ph = Math.round(img.naturalHeight * s);
  const pad = 36;
  const c = document.createElement('canvas');
  const ctx = c.getContext('2d');
  ctx.font = '34px "IM Fell English"';
  const notes = includeNotes && e.text ? wrap(ctx, e.text, W - 240, 9) : [];
  const H = 120 + ph + pad * 2 + 260 + (notes.length ? 40 + notes.length * 48 : 0) + 110;
  c.width = W; c.height = H;

  // Paper with a faint grid.
  ctx.fillStyle = '#EFE6D2'; ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = 'rgba(122,92,58,0.08)'; ctx.lineWidth = 2;
  for (let x = 0; x < W; x += 52) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
  for (let y = 0; y < H; y += 52) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }

  // Mount with shadow, photo, corners.
  const mx = (W - pw) / 2 - pad, my = 120;
  ctx.shadowColor = 'rgba(80,60,30,0.22)'; ctx.shadowBlur = 24; ctx.shadowOffsetY = 8;
  ctx.fillStyle = '#FAF5EA'; ctx.fillRect(mx, my, pw + pad * 2, ph + pad * 2);
  ctx.shadowColor = 'transparent';
  ctx.drawImage(img, mx + pad, my + pad, pw, ph);
  ctx.fillStyle = '#7A5C3A';
  const k = 44, x0 = mx + pad - 6, y0 = my + pad - 6, x1 = mx + pad + pw + 6, y1 = my + pad + ph + 6;
  for (const [ax, ay, bx, by, cx, cy] of [[x0, y0, x0 + k, y0, x0, y0 + k], [x1, y0, x1 - k, y0, x1, y0 + k], [x0, y1, x0 + k, y1, x0, y1 - k], [x1, y1, x1 - k, y1, x1, y1 - k]]) {
    ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.lineTo(cx, cy); ctx.closePath(); ctx.fill();
  }

  // Typed label, slightly turned.
  const ly = my + ph + pad * 2 + 50;
  ctx.save();
  ctx.translate(W - 140, ly);
  ctx.rotate(-0.015);
  const lw = 760, lh = 190;
  ctx.fillStyle = '#FFFDF6'; ctx.strokeStyle = '#C9B793'; ctx.lineWidth = 2;
  ctx.shadowColor = 'rgba(80,60,30,0.15)'; ctx.shadowBlur = 10; ctx.shadowOffsetY = 3;
  ctx.fillRect(-lw, 0, lw, lh); ctx.shadowColor = 'transparent'; ctx.strokeRect(-lw, 0, lw, lh);
  ctx.fillStyle = '#2B2A26'; ctx.font = '30px "Courier Prime"';
  ctx.textAlign = 'left'; ctx.fillText(`${NO()} ${no}`, -lw + 28, 50);
  ctx.textAlign = 'right'; ctx.fillText(fmtDate(e.date), -28, 50);
  ctx.strokeStyle = '#C9B793'; ctx.beginPath(); ctx.moveTo(-lw + 28, 68); ctx.lineTo(-28, 68); ctx.stroke();
  ctx.textAlign = 'left'; ctx.font = 'italic 64px "IM Fell English"';
  ctx.fillText(wrap(ctx, e.title || 'Utan tittel', lw - 56, 1)[0], -lw + 28, 140);
  ctx.restore();

  // Optional notes.
  let y = ly + lh + 70;
  if (notes.length) {
    ctx.fillStyle = '#2B2A26'; ctx.font = '34px "IM Fell English"'; ctx.textAlign = 'left';
    for (const l of notes) { ctx.fillText(l, 120, y); y += 48; }
  }

  // Discreet attribution.
  ctx.fillStyle = '#5A4C3A'; ctx.font = '24px "Courier Prime"'; ctx.textAlign = 'center';
  ctx.fillText("L'ATELIER DE BIA · FLEURS DE PERLES", W / 2, H - 50);
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('Kunne ikkje lage biletet.'))), 'image/jpeg', 0.9));
}

async function sharePlate(e, no) {
  const v = await formDialog({
    title: 'Del som bilete',
    intro: 'Eit bilete av plansjen med foto, namn, nummer og dato.',
    fields: [{ name: 'notes', label: 'Ta med notata', type: 'checkbox', value: false }],
    submitLabel: 'Lag bilete',
  });
  if (!v) return;
  try {
    const blob = await plateImage(e, no, v.notes);
    const r = await shareOrDownload(blob, `plansje-${no}.jpg`, e.title || 'Plansje');
    if (r === 'downloaded') toast('Biletet er lagra.');
  } catch (err) { await alertDialog(errText(err)); }
}
