import { h, mount, formDialog, pageHeader, swatchStyle, alertDialog, confirmDialog } from '../ui.js';
import { db, uid } from '../db.js';
import { getSettings, tubeLabel } from '../store.js';
import { LEVELS, estimate, num, materialsOf, beadFor, ensureSnapshot } from '../model.js';
import { renderSupplies } from './supplies.js';
import { renderCalc } from './calc.js';
import { renderShopping } from './shopping.js';

/** Header + folder tabs shared by the library pages. */
export function libraryHeader(active, action = null) {
  const tab = (href, key, label) => h('a', { href, class: active === key ? 'active' : '' }, label);
  return [
    pageHeader('Bibliotek', action),
    h('nav', { class: 'segmented', 'aria-label': 'Bibliotek' },
      tab('#/beads', 'beads', 'Perler'),
      tab('#/beads/utstyr', 'supplies', 'Utstyr'),
      tab('#/beads/handleliste', 'shopping', 'Handleliste'),
      tab('#/beads/omregning', 'calc', 'Rekn om')),
  ];
}

const positions = (rows, cols) => {
  const out = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) out.push(tubeLabel(r, c));
  return out;
};

/** Edit or create a bead. Returns { saved, action, bead } or null. */
/** Common seed-bead colours, so registering doesn't require the system colour wheel. */
const BEAD_COLOURS = [
  ['Kvit', '#F7F5EE'], ['Krem', '#EFE3C8'], ['Lys rosa', '#F2C6CF'], ['Rosa', '#E68FA6'], ['Fuksia', '#C2306E'],
  ['Raud', '#B3242E'], ['Oransje', '#E0782A'], ['Gul', '#EFC93A'], ['Gull', '#C9A13B'], ['Lys grøn', '#A8C98A'],
  ['Grøn', '#4F8A4A'], ['Mørk grøn', '#2F5B3A'], ['Turkis', '#3FA7A8'], ['Lys blå', '#9CC3E6'], ['Blå', '#3D63B0'],
  ['Lavendel', '#B7A4D6'], ['Lilla', '#7E4FA0'], ['Brun', '#7A5236'], ['Grå', '#9A9A96'], ['Sølv', '#C8CBCF'], ['Svart', '#222222'],
];

export async function editBead(bead, { rows, cols, beads }) {
  const isNew = !bead.id;
  const taken = new Set(beads.filter((b) => b.location && b.id !== bead.id).map((b) => b.location));
  const locOptions = { '': 'Ikkje i stasjonen' };
  for (const p of positions(rows, cols)) if (!taken.has(p) || p === bead.location) locOptions[p] = p;

  let saved = null;
  // Everyday use is checking how much is left, so that comes first, as one tap; what rarely
  // changes sits under «Fleire opplysningar».
  const v = await formDialog({
    title: isNew ? (bead.location ? `Nye perler i ${bead.location}` : 'Nye perler') : (bead.name || 'Perler'),
    fields: [
      { name: 'level', label: 'Kor mykje er att?', type: 'choice', options: LEVELS, value: bead.level || 'unknown' },
      { name: 'name', label: 'Fargenamn', value: bead.name, placeholder: 't.d. Støvrosa' },
      { name: 'color', label: 'Fargeprøve', type: 'color', value: bead.color || '#d9c7b8', presets: BEAD_COLOURS, nameField: 'name', more: !isNew },
      { name: 'location', label: 'Plass i stasjonen', type: 'select', options: locOptions, value: bead.location || '' },
      { name: 'size', label: 'Storleik', value: bead.size || '11/0', placeholder: '11/0', more: true },
      { name: 'finish', label: 'Overflate', value: bead.finish, placeholder: 'matt, AB, sølvfôra …', more: true },
      { name: 'maker', label: 'Merke', value: bead.maker, placeholder: 't.d. Miyuki', more: true },
      { name: 'code', label: 'Produktkode', value: bead.code, placeholder: 't.d. 11-0596', more: true },
      { name: 'shop', label: 'Kjøpt hos', value: bead.shop, placeholder: 't.d. Perlehuset, nettbutikk', more: true },
      { name: 'grams', label: 'Vekt i gram', type: 'number', min: 0, step: 'any', inputmode: 'decimal', value: bead.grams ?? '', more: true },
      { name: 'notes', label: 'Notat', type: 'textarea', rows: 2, value: bead.notes, placeholder: 'Kvar kjøpt …', more: true },
    ],
    onDelete: !isNew,
    moreOpen: false,
    extraSubmit: [{ label: 'Lagre og neste', action: 'next' }],
    onSave: async (v) => {
      // A weight is only valid for the fill level it was measured at.
      const level = v.level || bead.level || 'unknown';
      const gramsChanged = String(v.grams) !== String(bead.grams ?? '');
      let grams = v.grams === '' ? '' : +v.grams;
      let gramsLevel = bead.gramsLevel;
      if (gramsChanged) gramsLevel = grams === '' ? undefined : level;
      else if (level !== bead.level && grams !== '') { grams = ''; gramsLevel = undefined; }
      saved = {
        ...bead, name: v.name, color: v.color, level, location: v.location, size: v.size || '11/0',
        finish: v.finish, maker: v.maker, code: v.code, shop: v.shop, grams, gramsLevel, notes: v.notes,
        id: bead.id || `b-${uid()}`, updatedAt: Date.now(),
      };
      await db.put('beads', saved);
    },
  });
  if (!v) return null;
  if (v === 'delete') { await db.del('beads', bead.id); return { saved: true, action: 'delete' }; }
  return { saved: true, action: v._action, bead: saved };
}

export async function render(root, arg, rest = []) {
  if (arg === 'utstyr' || arg === 'utstyr-new') return renderSupplies(root, arg === 'utstyr-new');
  if (arg === 'omregning') return renderCalc(root);
  if (arg === 'handleliste') return renderShopping(root, libraryHeader('shopping'));
  if (arg === 'finn') return renderFinder(root, rest[0] || '');
  return renderGrid(root);
}

async function renderGrid(root) {
  const settings = await getSettings();
  const { rows, cols } = settings;
  const beads = await db.all('beads');
  const at = new Map(beads.filter((b) => b.location).map((b) => [b.location, b]));
  const outside = beads.filter((b) => !b.location).sort((a, b) => (a.name || '').localeCompare(b.name || '', 'nb'));
  let filter = '';

  const grid = h('div', { class: 'tube-grid', style: `--cols:${cols}` });
  const matches = (b) => !filter || (b && [b.location, b.name, b.finish, b.size, b.maker, b.code, b.notes].join(' ').toLowerCase().includes(filter));

  // Open the form; "Lagre og neste" walks on to the next free position, keeping size and maker.
  async function open(bead) {
    let current = bead;
    for (;;) {
      const res = await editBead(current, { rows, cols, beads: await db.all('beads') });
      if (!res || res.action !== 'next') break;
      const all = await db.all('beads');
      const used = new Set(all.filter((b) => b.location).map((b) => b.location));
      const order = positions(rows, cols);
      const from = res.bead?.location ? order.indexOf(res.bead.location) : -1;
      const nextPos = order.slice(from + 1).find((p) => !used.has(p));
      if (!nextPos) { await alertDialog('Det er ingen ledige plassar etter denne.'); break; }
      current = { location: nextPos, size: res.bead.size, maker: res.bead.maker, finish: '' };
    }
    renderGrid(root);
  }

  function draw() {
    grid.replaceChildren();
    for (const pos of positions(rows, cols)) {
      const b = at.get(pos);
      grid.append(h('button', {
        class: ['tube', b ? `lvl-${b.level || 'unknown'}` : 'vacant', matches(b) ? '' : 'dim'].join(' '),
        style: b ? swatchStyle(b.color) : null,
        'aria-label': b ? `${pos}: ${b.name || 'utan namn'}, ${LEVELS[b.level] || ''}` : `${pos}: ledig plass`,
        onclick: () => open(b || { location: pos }),
      }, h('span', { class: 'tube-label' }, pos)));
    }
  }

  const low = beads.filter((b) => b.level === 'low' || b.level === 'empty')
    .sort((a, b) => (a.location || 'ZZ').localeCompare(b.location || 'ZZ', undefined, { numeric: true }));
  const where = (b) => b.location || 'utanfor';

  mount(root,
    libraryHeader('beads', h('button', { class: 'primary', onclick: () => open({ location: '' }) }, '+ Ny')),
    h('input', { type: 'search', placeholder: 'Søk farge, merke, kode …', 'aria-label': 'Søk i perlebiblioteket', oninput: (e) => { filter = e.target.value.trim().toLowerCase(); draw(); } }),
    grid,
    !beads.length ? h('p', { class: 'empty' }, 'Trykk på ein plass for å registrere perlene i det røret. Du treng ikkje registrere alt på ein gong.') : null,
    outside.length ? h('section', { class: 'card' }, h('h2', {}, 'Utanfor stasjonen'),
      h('ul', { class: 'plain' }, outside.map((b) => h('li', {}, h('button', { class: 'link-row', onclick: () => open(b) },
        h('span', { class: 'swatch', style: swatchStyle(b.color) }), ` ${b.name || 'utan namn'} · ${LEVELS[b.level] || ''}`)))),
      // Beads in a tube keep their place when empty (to refill); loose ones that are used up can go.
      outside.some((b) => b.level === 'empty') ? h('button', { class: 'link small', onclick: async () => {
        const gone = outside.filter((b) => b.level === 'empty');
        if (!await confirmDialog(`Fjerne ${gone.length} tomme perler utanfor stasjonen frå biblioteket?\n\nFerdige prosjekt beheld opplysningane om perlene.`, { ok: 'Fjern', cancel: 'Behald', danger: true })) return;
        for (const b of gone) await db.del('beads', b.id);
        renderGrid(root);
      } }, `Fjern tomme (${outside.filter((b) => b.level === 'empty').length})`) : null) : null,
    low.length ? h('section', { class: 'card' }, h('h2', {}, 'Snart tomt'),
      h('ul', { class: 'plain' }, low.map((b) => h('li', {}, h('span', { class: 'swatch', style: swatchStyle(b.color) }), ` ${where(b)} · ${b.name || 'utan namn'} (${LEVELS[b.level]})`)))) : null,
  );
  draw();
}

/**
 * «Finn perlene»: the grid with only the beads a project or recipe needs.
 * key: "p-<projectId>" or "r-<recipeId>".
 */
async function renderFinder(root, key) {
  const [kind, ...idParts] = key.split('-');
  const id = idParts.join('-');
  const settings = await getSettings();
  const beads = await db.all('beads');
  let title = '', back = '#/', mats = [], qty = 1, project = null;
  if (kind === 'p') {
    project = await db.get('projects', id);
    if (project) { await ensureSnapshot(project); title = project.name; back = `#/plan/${id}`; mats = project.snapshot?.materials || []; qty = project.qty || 1; }
  } else {
    const r = await db.get('recipes', id);
    if (r) { title = r.name; back = `#/recipes/${id}`; mats = materialsOf(r); }
  }
  const rowsOut = mats.map((m) => ({ m, bead: beadFor(project, m, beads), grams: (m.gramsPerUnit || 0) * qty }));
  const wanted = new Map(rowsOut.filter((x) => x.bead?.location).map((x) => [x.bead.location, x]));

  const grid = h('div', { class: 'tube-grid finder', style: `--cols:${settings.cols}` });
  for (const pos of positions(settings.rows, settings.cols)) {
    const b = beads.find((x) => x.location === pos);
    const hit = wanted.get(pos);
    grid.append(h('div', {
      class: ['tube', b ? `lvl-${b.level || 'unknown'}` : 'vacant', hit ? 'hit' : 'dim'].join(' '),
      style: b ? swatchStyle(b.color) : null, 'aria-hidden': hit ? null : 'true',
    }, h('span', { class: 'tube-label' }, pos)));
  }

  mount(root,
    h('a', { class: 'back', href: back }, `‹ ${title || 'Tilbake'}`),
    h('h1', {}, 'Finn perlene'),
    h('p', { class: 'muted small' }, qty > 1 ? `Til ${title} (${qty} stk).` : `Til ${title}.`),
    grid,
    h('ul', { class: 'plain finder-list' }, rowsOut.map(({ m, bead, grams }) => {
      const est = bead ? estimate(bead, settings) : null;
      return h('li', { class: bead ? '' : 'missing' },
        h('span', { class: 'swatch', style: swatchStyle(bead?.color) }),
        h('strong', {}, ` ${bead?.location || '–'} `),
        h('span', {}, m.label, bead && bead.name && bead.name.toLowerCase() !== (m.color || '').toLowerCase() ? ` → ${bead.name}` : ''),
        h('span', { class: 'muted small' }, grams ? ` · treng ca. ${num(grams)} g` : '', est?.grams != null ? ` · ≈ ${num(est.grams)} g i røret` : '',
          !bead ? ' · ikkje registrert' : !bead.location ? ' · utanfor stasjonen' : ''));
    })),
    !mats.length ? h('p', { class: 'empty' }, 'Oppskrifta har ingen perlemengder.') : null,
  );
}
