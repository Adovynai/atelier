// Tiny DOM helpers — no framework.
export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'class') el.className = v;
    else if (k === 'checked') el.checked = !!v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat(Infinity)) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

/** Today's date in Norway (local calendar), as yyyy-mm-dd. */
export const today = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export function fmtDate(iso) {
  if (!iso) return '';
  const d = new Date(iso + 'T12:00:00');
  return d.toLocaleDateString(['nn-NO', 'nb-NO'], { day: 'numeric', month: 'short', year: 'numeric' });
}

/**
 * Modal form as a bottom sheet. Resolves to an object of field values,
 * 'delete' if the delete button was used, or null if cancelled.
 * Field types: text (default), textarea, select, color, date, number, file.
 * Also: choice (one-tap buttons, f.options), hint (small line under a field), more: true (the field
 * goes under «Fleire opplysningar (valfritt)», shown open when one of those already has a value,
 * unless moreOpen says otherwise).
 * onSave(values): optional async save. The sheet then stays open, with everything she
 * typed, until the save has succeeded; on failure it says so and she can try again.
 * An error made with formError('…') is shown as written (for checks such as a missing number).
 */
let formSeq = 0;
export function formDialog({ title, fields, submitLabel = 'Lagre', cancelLabel = 'Avbryt', onDelete = false, extraSubmit = [], intro = null, onSave = null, moreOpen = null }) {
  return new Promise((resolve) => {
    const titleId = `form-title-${++formSeq}`;
    const form = h('form', { class: 'form' }, h('h2', { id: titleId }, title), intro ? h('p', { class: 'muted small' }, intro) : null);
    let action = 'save';
    const pickers = {};
    const hasValue = (f) => f.type !== 'file' && f.type !== 'checkbox' && f.type !== 'color' && f.value != null && String(f.value).trim() !== '';
    const moreFields = fields.filter((f) => f.more);
    const more = moreFields.length ? h('details', { class: 'more-fields', open: (moreOpen ?? moreFields.some(hasValue)) || undefined },
      h('summary', {}, 'Fleire opplysningar (valfritt)')) : null;
    // Fields marked «more» collect in the fold, which goes after all the others.
    const place = (f, ...els) => { const list = els.filter(Boolean); if (f.more) more.append(...list); else form.append(...list); };
    for (const f of fields) {
      let input;
      const hint = f.hint ? h('p', { class: 'muted small field-hint' }, f.hint) : null;
      if (f.type === 'file' && f.accept === 'image/*') {
        pickers[f.name] = photoPicker(f.name);
        place(f, h('div', { class: 'photo-field' }, h('span', { class: 'field-label' }, f.label), pickers[f.name].el), hint);
        continue;
      }
      if (f.type === 'choice') {
        place(f, h('fieldset', { class: 'choice-field' }, h('legend', {}, f.label),
          h('div', { class: 'choice-btns' }, Object.entries(f.options).map(([k, label]) => h('label', { class: 'choice' },
            h('input', { type: 'radio', name: f.name, value: k, checked: k === f.value }), h('span', {}, label))))), hint);
        continue;
      }
      if (f.type === 'textarea') {
        input = h('textarea', { name: f.name, rows: f.rows || 4, placeholder: f.placeholder }, f.value || '');
      } else if (f.type === 'select') {
        input = h('select', { name: f.name },
          Object.entries(f.options).map(([k, label]) => h('option', { value: k, selected: k === f.value }, label)));
      } else if (f.type === 'checkbox') {
        input = h('input', { name: f.name, type: 'checkbox', checked: !!f.value });
        place(f, h('label', { class: 'check-field' }, input, h('span', {}, f.label)), hint);
        continue;
      } else {
        input = h('input', {
          name: f.name, type: f.type || 'text', placeholder: f.placeholder, accept: f.accept,
          min: f.min, max: f.max, step: f.step, inputmode: f.inputmode, value: f.type === 'file' ? null : (f.value ?? ''),
        });
      }
      place(f, h('label', {}, h('span', {}, f.label), input), hint);
      // Colour fields can offer ready-made swatches; tapping one also fills an empty name field.
      if (f.type === 'color' && f.presets) {
        const el = input;
        const row = h('div', { class: 'presets', role: 'group', 'aria-label': 'Vanlege fargar' }, f.presets.map(([label, hex]) => h('button', {
          type: 'button', class: 'preset', style: `--c:${hex}`, title: label, 'aria-label': label,
          onclick: (e) => {
            el.value = hex;
            const nameEl = f.nameField ? form.elements[f.nameField] : null;
            if (nameEl && !nameEl.value.trim()) nameEl.value = label;
            row.querySelectorAll('.preset').forEach((b) => b.classList.toggle('on', b === e.currentTarget));
          },
        })));
        place(f, row, h('p', { class: 'muted small presets-hint' }, 'Trykk ein farge, eller bruk fargeveljaren for ein annan.'));
      }
    }

    if (more) form.append(more);
    const dlg = h('dialog', { class: 'sheet', 'aria-labelledby': titleId }, form);
    let settled = false;
    const done = (v) => {
      if (settled) return;
      settled = true;
      Object.values(pickers).forEach((pk) => pk.clear());
      dlg.close();
      dlg.remove();
      resolve(v);
    };

    form.append(h('div', { class: 'actions' },
      onDelete ? h('button', { type: 'button', class: 'danger', onclick: async () => { if (await confirmDialog('Vil du slette dette? Det kan ikkje angrast.', { ok: 'Slett', cancel: 'Behald', danger: true })) done('delete'); } }, 'Slett') : null,
      h('span', { class: 'spacer' }),
      h('button', { type: 'button', onclick: () => done(null) }, cancelLabel),
      extraSubmit.map((x) => h('button', { type: 'submit', onclick: () => { action = x.action; } }, x.label)),
      h('button', { type: 'submit', class: 'primary', onclick: () => { action = 'save'; } }, submitLabel)));

    const errorLine = h('p', { class: 'error', role: 'alert' });
    form.append(errorLine);
    let busy = false;
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (busy) return; // a second tap while saving does nothing
      const fd = new FormData(form);
      const out = {};
      for (const f of fields) {
        const v = fd.get(f.name);
        out[f.name] = pickers[f.name] ? pickers[f.name].file() : f.type === 'file' ? v : f.type === 'checkbox' ? v === 'on' : (v ?? '').toString().trim();
      }
      out._action = action;
      if (!onSave) { done(out); return; }
      busy = true;
      const buttons = [...form.querySelectorAll('button')];
      const submit = form.querySelector('button.primary');
      const label = submit.textContent;
      buttons.forEach((b) => { b.disabled = true; });
      submit.textContent = 'Lagrar …';
      errorLine.textContent = '';
      try {
        await onSave(out);
        done(out);
      } catch (err) {
        if (!err?.formMessage) console.error(err);
        const full = /quota/i.test(`${err?.name} ${err?.message}`);
        errorLine.textContent = err?.formMessage ? err.formMessage : full ? 'Ikkje lagra: telefonen er full. Frigjer litt plass og prøv att – teksten din står her framleis.'
          : `Ikkje lagra (${err?.message || err}). Prøv att – teksten din står her framleis.`;
      } finally {
        busy = false;
        buttons.forEach((b) => { b.disabled = false; });
        submit.textContent = label;
      }
    });
    dlg.addEventListener('cancel', (e) => { e.preventDefault(); if (!busy) done(null); });

    document.body.append(dlg);
    dlg.showModal();
  });
}

/** A check that failed inside onSave: the form stays open and shows this text as it is. */
export function formError(message) { const e = new Error(message); e.formMessage = message; return e; }

/** Phones and tablets get a camera button; on a Mac or PC «Ta bilete» would only open the file picker. */
const hasCamera = () => window.matchMedia?.('(pointer: coarse)').matches;

/**
 * Photo choice with two ways in: «Ta bilete» opens the camera straight away (capture), «Vel bilete …»
 * the photo library or files. (A single image input opens only the library on newer Android phones.)
 * Shows a small preview with «Fjern». `file()` is the chosen File or null.
 */
export function photoPicker(name = 'photo') {
  let chosen = null, url = null;
  const preview = h('div', { class: 'photo-chosen', hidden: true });
  const clear = () => { if (url) URL.revokeObjectURL(url); url = null; chosen = null; preview.hidden = true; preview.replaceChildren(); };
  const take = (input) => {
    const f = input.files?.[0];
    input.value = '';
    if (!f) return;
    clear();
    chosen = f; url = URL.createObjectURL(f);
    const img = h('img', { src: url, alt: '' });
    img.onerror = () => img.remove(); // formats the browser can't show (HEIC on a PC) still save fine
    preview.append(img, h('span', { class: 'small' }, f.name || 'Bilete'), h('button', { type: 'button', class: 'link small', onclick: clear }, 'Fjern'));
    preview.hidden = false;
  };
  const cam = hasCamera() ? h('input', { type: 'file', accept: 'image/*', capture: 'environment', class: 'hidden', onchange: (e) => take(e.target) }) : null;
  const lib = h('input', { type: 'file', name, accept: 'image/*', class: 'hidden', onchange: (e) => take(e.target) });
  const el = h('div', { class: 'photo-pick' },
    h('div', { class: 'row' },
      cam ? h('button', { type: 'button', class: 'take-photo', onclick: () => cam.click() }, 'Ta bilete') : null,
      h('button', { type: 'button', class: 'choose-photo', onclick: () => lib.click() }, 'Vel bilete …')),
    cam, lib, preview);
  return { el, file: () => chosen, clear };
}

/** Downscale an image file to a JPEG Blob (max 1280 px). */
/** A picture file as something a canvas can draw. Falls back to <img> where createImageBitmap can't read the format. */
async function decodeImage(file) {
  try { return await createImageBitmap(file); } catch { /* try the image element */ }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return { width: img.naturalWidth, height: img.naturalHeight, image: img };
  } catch { throw new Error('Biletet kunne ikkje lesast. Prøv å ta det på nytt eller vel eit anna.'); }
  finally { setTimeout(() => URL.revokeObjectURL(url), 1000); }
}

export async function downscale(file, maxPx = 1280, quality = 0.82) {
  const decoded = await decodeImage(file);
  const bmp = decoded.image ? { width: decoded.width, height: decoded.height } : decoded;
  const s = Math.min(1, maxPx / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * s);
  c.height = Math.round(bmp.height * s);
  c.getContext('2d').drawImage(decoded.image || decoded, 0, 0, c.width, c.height);
  decoded.close?.();
  return new Promise((resolve, reject) => c.toBlob((b) => (b ? resolve(b) : reject(new Error('Kunne ikkje lagre biletet.'))), 'image/jpeg', quality));
}

/** Only http(s) links are ever rendered as links. */
export const safeUrl = (u) => (typeof u === 'string' && /^https?:\/\/[^\s]+$/i.test(u.trim()) ? u.trim() : null);
/** Only #rrggbb colours reach style attributes. */
export const safeColor = (c) => (typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c) ? c : null);
/** Style attribute for a swatch colour, or nothing. */
export const swatchStyle = (c) => (safeColor(c) ? `--c:${safeColor(c)}` : null);

export const hasFile = (f) => f && typeof f === 'object' && f.size > 0;

/** Replace a container's content; accepts nested arrays and skips null/false. */
export function mount(root, ...children) {
  root.replaceChildren(...children.flat(Infinity).filter((c) => c != null && c !== false)
    .map((c) => (c instanceof Node ? c : document.createTextNode(String(c)))));
}

/** Sub-page header: back link to home, title, optional action button. */
export function pageHeader(title, action = null, back = { href: '#/', label: 'Heim' }) {
  // Visual accents on collection pages only; the work views retain their plain headers.
  const art = { Oppskrifter: 'recipes', Mønster: 'recipes', Prosjekt: 'projects',
    Bibliotek: 'library', 'Garn og pinnar': 'library', Dagbok: 'diary' }[title];
  return [
    h('a', { class: 'back', href: back.href }, '‹ ' + back.label),
    h('div', { class: art ? 'title-row section-heading' : 'title-row', 'data-section-art': art }, h('h1', {}, title), action),
  ];
}

/** Clear a "/new" suffix from the URL without adding a history entry. */
export function consumeNew(route) {
  history.replaceState(null, '', '#/' + route);
}

/**
 * Render lightweight formatted text: "## " lines become subheadings,
 * "• " or "- " lines become bullet lists, "1. " lines become numbered lists.
 */
export function richText(text = '') {
  const out = [];
  let list = null;
  const flush = () => { if (list) out.push(list); list = null; };
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (!line) { flush(); continue; }
    let m;
    if ((m = line.match(/^##\s+(.*)/))) { flush(); out.push(h('h3', {}, m[1])); }
    else if ((m = line.match(/^[•\-]\s+(.*)/))) {
      if (!list || list.tagName !== 'UL') { flush(); list = h('ul', {}); }
      list.append(h('li', {}, m[1]));
    } else if ((m = line.match(/^\d+[.)]\s+(.*)/))) {
      if (!list || list.tagName !== 'OL') { flush(); list = h('ol', {}); }
      list.append(h('li', {}, m[1]));
    } else { flush(); out.push(h('p', {}, line)); }
  }
  flush();
  return h('div', { class: 'rich' }, out);
}

/**
 * The app's own yes/no question (instead of the browser's «adovynai.github.io says …» box with OK/Cancel).
 * Resolves to true or false. Under test automation it falls back to the browser box, so the
 * end-to-end tests can answer it the same way as before.
 */
/**
 * «Send til Mac-en»: a link to the share sheet (AirDrop puts it straight into Safari on the Mac).
 * Without a share sheet the link is copied (Universal Clipboard pastes it on the Mac).
 */
export const canShareLinks = () => typeof navigator.share === 'function';
export async function shareLink(url, title = '') {
  if (navigator.share) {
    try { await navigator.share({ title, url }); return; } catch (e) { if (e?.name === 'AbortError') return; }
  }
  try { await navigator.clipboard.writeText(url); toast('Lenka er kopiert – lim ho inn på Mac-en.'); }
  catch { await alertDialog(`Lenka:\n\n${url}`); }
}

/** An error as one readable line, whatever was thrown (WebKit can reject with null). */
export function errText(e) {
  if (!e) return 'Ukjend feil.';
  const t = `${e.name || ''} ${e.message || ''}`;
  if (/quota/i.test(t)) return 'Telefonen er full.';
  return e.message || String(e);
}

/** A save failed: say so plainly, once, with what to do. */
let saveErrorShown = 0;
export function showSaveError(err) {
  if (Date.now() - saveErrorShown < 5000) return;
  saveErrorShown = Date.now();
  const full = /quota/i.test(`${err?.name} ${err?.message}`);
  alertDialog(full
    ? 'Det siste vart ikkje lagra fordi telefonen er full.\n\nFrigjer litt plass (til dømes bilete eller appar du ikkje brukar), og prøv att. Det som alt er lagra, er trygt.'
    : 'Det siste vart ikkje lagra.\n\nPrøv att. Skjer det igjen, lukk appen heilt og opne han på nytt. Det som alt er lagra, er trygt.', { title: 'Ikkje lagra' });
}

/** Screen readers announce a sheet by its heading, or by the start of its message when it has none. */
let dlgSeq = 0;
export function labelDialog(dlg, fallback = '') {
  const head = dlg.querySelector('h2');
  if (head) { head.id ||= `dlg-title-${++dlgSeq}`; dlg.setAttribute('aria-labelledby', head.id); }
  else if (fallback) dlg.setAttribute('aria-label', String(fallback).split('\n')[0].slice(0, 120));
}

export function confirmDialog(message, { title = '', ok = 'OK', cancel = 'Avbryt', danger = false } = {}) {
  if (navigator.webdriver && !window.__inAppDialogs) return Promise.resolve(window.confirm(message));
  return new Promise((resolve) => {
    const done = (v) => { dlg.close(); dlg.remove(); resolve(v); };
    const dlg = h('dialog', { class: 'sheet confirm-sheet' }, h('div', { class: 'form' },
      title ? h('h2', {}, title) : null,
      String(message).split('\n\n').map((para) => h('p', {}, para)),
      h('div', { class: 'actions' },
        h('span', { class: 'spacer' }),
        h('button', { type: 'button', onclick: () => done(false) }, cancel),
        h('button', { type: 'button', class: danger ? 'danger-solid' : 'primary', onclick: () => done(true) }, ok))));
    labelDialog(dlg, message);
    dlg.addEventListener('cancel', (e) => { e.preventDefault(); done(false); });
    document.body.append(dlg);
    dlg.showModal();
  });
}

/** A message with one button (instead of the browser's alert box). */
export function alertDialog(message, { title = '', ok = 'OK' } = {}) {
  if (navigator.webdriver && !window.__inAppDialogs) { window.alert(message); return Promise.resolve(); }
  return new Promise((resolve) => {
    const done = () => { dlg.close(); dlg.remove(); resolve(); };
    const dlg = h('dialog', { class: 'sheet confirm-sheet' }, h('div', { class: 'form' },
      title ? h('h2', {}, title) : null,
      String(message).split('\n\n').map((para) => h('p', { class: 'pre' }, para)),
      h('div', { class: 'actions' }, h('span', { class: 'spacer' }), h('button', { type: 'button', class: 'primary', onclick: done }, ok))));
    labelDialog(dlg, message);
    dlg.addEventListener('cancel', (e) => { e.preventDefault(); done(); });
    document.body.append(dlg);
    dlg.showModal();
  });
}

/** Pick one of several options in a sheet. Resolves to the chosen value or null. */
export function chooseDialog({ title, options, cancelLabel = 'Avbryt' }) {
  return new Promise((resolve) => {
    let settled = false;
    const dlg = h('dialog', { class: 'sheet' });
    const done = (v) => { if (settled) return; settled = true; dlg.close(); dlg.remove(); resolve(v); };
    dlg.append(h('div', { class: 'form choose' },
      h('h2', {}, title),
      h('div', { class: 'choose-list' }, options.map((o) => h('button', { type: 'button', class: 'choose-option', onclick: () => done(o.value) },
        h('strong', {}, o.label), o.hint ? h('span', { class: 'muted small' }, o.hint) : null))),
      h('div', { class: 'actions' }, h('span', { class: 'spacer' }), h('button', { type: 'button', onclick: () => done(null) }, cancelLabel))));
    labelDialog(dlg);
    dlg.addEventListener('cancel', (e) => { e.preventDefault(); done(null); });
    document.body.append(dlg);
    dlg.showModal();
  });
}

/** Save a Blob as a file (works without the share sheet). */
export function download(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}

/**
 * Share a file through the phone's share sheet where supported (photos, messages,
 * Files, Books …); otherwise download it. Resolves to 'shared' | 'downloaded' | 'cancelled'.
 */
export async function shareOrDownload(blob, name, title = '') {
  const file = new File([blob], name, { type: blob.type });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title }); return 'shared'; } catch (e) {
      if (e?.name === 'AbortError') return 'cancelled';
    }
  }
  download(blob, name);
  return 'downloaded';
}

/** Copy text; falls back to a dialog with the text selected. Resolves true if copied. */
export async function copyText(text, title = 'Kopier') {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* fall through */ }
  const ta = h('textarea', { rows: 10, readonly: true }, text);
  const dlg = h('dialog', { class: 'sheet' }, h('div', { class: 'form' }, h('h2', {}, title),
    h('p', { class: 'muted small' }, 'Merk teksten og kopier han.'), ta,
    h('div', { class: 'actions' }, h('span', { class: 'spacer' }), h('button', { type: 'button', onclick: () => { dlg.close(); dlg.remove(); } }, 'Lukk'))));
  document.body.append(dlg);
  dlg.showModal();
  ta.select();
  return false;
}

/** Short message at the bottom of the screen, optionally with one action («Angre»). */
let toastTimer;
export function toast(message, actionLabel = null, onAction = null, ms = 6000) {
  document.querySelector('.toast')?.remove();
  clearTimeout(toastTimer);
  const el = h('div', { class: 'toast', role: 'status' }, h('span', {}, message),
    actionLabel ? h('button', { type: 'button', class: 'link', onclick: () => { el.remove(); onAction?.(); } }, actionLabel) : null);
  document.body.append(el);
  toastTimer = setTimeout(() => el.remove(), ms);
}
export const clearToast = () => document.querySelector('.toast')?.remove();

/** Ask for a whole number between min and max. Resolves to the number or null. */
export async function askNumber({ title, label, value = 0, min = 0, max = 999, intro = null }) {
  const v = await formDialog({
    title, intro, submitLabel: 'OK',
    fields: [{ name: 'n', label: `${label} (${min}–${max})`, type: 'number', min, max, value: String(value), inputmode: 'numeric' }],
  });
  if (!v) return null;
  const n = Math.round(+v.n);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : null;
}

/** Case- and accent-tolerant text for searching («Ø» and «ø» match; «é» matches «e»). */
export const fold = (s = '') => String(s).normalize('NFKD').replace(/[̀-ͯ]/g, '').toLocaleLowerCase('nb');

/** Navigate to a route; re-renders even when it is the page already shown. */
export function go(hash) {
  if (location.hash === hash) dispatchEvent(new HashChangeEvent('hashchange'));
  else location.hash = hash;
}
