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

export const today = () => new Date().toISOString().slice(0, 10);

export function fmtDate(iso) {
  if (!iso) return '';
  const d = new Date(iso + 'T12:00:00');
  return d.toLocaleDateString('nb-NO', { day: 'numeric', month: 'short', year: 'numeric' });
}

/**
 * Modal form as a bottom sheet. Resolves to an object of field values,
 * 'delete' if the delete button was used, or null if cancelled.
 * Field types: text (default), textarea, select, color, date, number, file.
 */
export function formDialog({ title, fields, submitLabel = 'Lagre', onDelete = false, extraSubmit = [], intro = null }) {
  return new Promise((resolve) => {
    const form = h('form', { class: 'form' }, h('h2', {}, title), intro ? h('p', { class: 'muted small' }, intro) : null);
    let action = 'save';
    for (const f of fields) {
      let input;
      if (f.type === 'textarea') {
        input = h('textarea', { name: f.name, rows: f.rows || 4, placeholder: f.placeholder }, f.value || '');
      } else if (f.type === 'select') {
        input = h('select', { name: f.name },
          Object.entries(f.options).map(([k, label]) => h('option', { value: k, selected: k === f.value }, label)));
      } else if (f.type === 'checkbox') {
        input = h('input', { name: f.name, type: 'checkbox', checked: !!f.value });
        form.append(h('label', { class: 'check-field' }, input, h('span', {}, f.label)));
        continue;
      } else {
        input = h('input', {
          name: f.name, type: f.type || 'text', placeholder: f.placeholder, accept: f.accept,
          min: f.min, max: f.max, step: f.step, inputmode: f.inputmode, value: f.type === 'file' ? null : (f.value ?? ''),
        });
      }
      form.append(h('label', {}, h('span', {}, f.label), input));
    }

    const dlg = h('dialog', { class: 'sheet' }, form);
    let settled = false;
    const done = (v) => {
      if (settled) return;
      settled = true;
      dlg.close();
      dlg.remove();
      resolve(v);
    };

    form.append(h('div', { class: 'actions' },
      onDelete ? h('button', { type: 'button', class: 'danger', onclick: () => { if (confirm('Vil du slette dette?')) done('delete'); } }, 'Slett') : null,
      h('span', { class: 'spacer' }),
      h('button', { type: 'button', onclick: () => done(null) }, 'Avbryt'),
      extraSubmit.map((x) => h('button', { type: 'submit', onclick: () => { action = x.action; } }, x.label)),
      h('button', { type: 'submit', class: 'primary', onclick: () => { action = 'save'; } }, submitLabel)));

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const fd = new FormData(form);
      const out = {};
      for (const f of fields) {
        const v = fd.get(f.name);
        out[f.name] = f.type === 'file' ? v : f.type === 'checkbox' ? v === 'on' : (v ?? '').toString().trim();
      }
      out._action = action;
      done(out);
    });
    dlg.addEventListener('cancel', (e) => { e.preventDefault(); done(null); });

    document.body.append(dlg);
    dlg.showModal();
  });
}

/** Downscale an image file to a JPEG Blob (max 1280 px). */
export async function downscale(file, maxPx = 1280, quality = 0.82) {
  const bmp = await createImageBitmap(file);
  const s = Math.min(1, maxPx / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * s);
  c.height = Math.round(bmp.height * s);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close?.();
  return new Promise((resolve, reject) => c.toBlob((b) => (b ? resolve(b) : reject(new Error('Kunne ikke lagre bildet.'))), 'image/jpeg', quality));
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
export function pageHeader(title, action = null, back = { href: '#/', label: 'Hjem' }) {
  return [
    h('a', { class: 'back', href: back.href }, '‹ ' + back.label),
    h('div', { class: 'title-row' }, h('h1', {}, title), action),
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
    dlg.addEventListener('cancel', (e) => { e.preventDefault(); done(null); });
    document.body.append(dlg);
    dlg.showModal();
  });
}
