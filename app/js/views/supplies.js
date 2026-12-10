import { h, mount, formDialog, chooseDialog } from '../ui.js';
import { db, uid } from '../db.js';
import { libraryHeader } from './beads.js';
import { LEVELS as BASE_LEVELS, toolHas } from '../model.js';

// Consumables can also be "not checked yet" (e.g. added from the starter list).
const LEVELS = { ...BASE_LEVELS, unknown: 'Ikkje sjekka' };
const NO_COLOR = '#c9b28a'; // picker default = "no colour chosen"

// Display order of categories in the list.
export const CATEGORIES = {
  wire: 'Smykketråd (metall)',
  stem: 'Stilktråd',
  thread: 'Perletråd og snøre',
  floss: 'Brodergarn',
  tape: 'Floristtape',
  needle: 'Nåler',
  findings: 'Smykkedelar',
  tool: 'Verktøy',
  other: 'Anna',
};

const TYPE_HINTS = {
  wire: 'Myrtetråd, kobbertråd …', stem: 'Tjukk tråd til stilkar', thread: 'Nylon, fiskesnøre …',
  floss: 'Til å surre stilkar', tape: 'Til stilkar', needle: 'Perlenåler',
  findings: 'Låsar, ringar, øyreheng …', tool: 'Tenger, saks, perlespinner …', other: 'Alt anna',
};

// Which fields each type gets, and type-specific labels and hints.
const CONSUMABLE = ['name', 'spec', 'colorName', 'color', 'level', 'location', 'notes'];
const TYPE_FIELDS = {
  wire: CONSUMABLE, stem: CONSUMABLE, thread: CONSUMABLE, floss: CONSUMABLE, tape: CONSUMABLE, other: CONSUMABLE,
  needle: ['name', 'spec', 'level', 'location', 'notes'],
  findings: CONSUMABLE,
  tool: ['name', 'have', 'location', 'notes'],
};
const SPEC = {
  wire: ['Tjukkleik', 't.d. 0,4 mm'], stem: ['Tjukkleik og lengde', 't.d. 1,2 mm, 50 cm'],
  thread: ['Tjukkleik / type', 't.d. 0,2 mm nylon'], floss: ['Type', 't.d. 6-tråda'],
  tape: ['Breidd', 't.d. 12 mm'], needle: ['Storleik', 't.d. nr. 10'],
  findings: ['Storleik', 't.d. 6 mm hoppringar'], other: ['Storleik / type', ''],
};

function fieldsFor(s) {
  const cat = s.category;
  const [specLabel, specHint] = SPEC[cat] || SPEC.other;
  const all = {
    name: { name: 'name', label: 'Namn', value: s.name, placeholder: cat === 'tool' ? 't.d. Avbitertang' : 't.d. Kobbertråd, sølvfarga' },
    spec: { name: 'spec', label: specLabel, value: s.spec, placeholder: specHint },
    colorName: { name: 'colorName', label: 'Farge', value: s.colorName, placeholder: 't.d. gull, grøn' },
    color: { name: 'color', label: 'Fargeprøve', type: 'color', value: s.color || NO_COLOR },
    level: { name: 'level', label: 'Kor mykje er att', type: 'select', options: LEVELS, value: s.level || 'full' },
    have: { name: 'have', label: 'Eg har denne', type: 'checkbox', value: toolHas(s) === true },
    location: { name: 'location', label: 'Oppbevaring', value: s.location, placeholder: 't.d. skuff 2' },
    notes: { name: 'notes', label: 'Notat', type: 'textarea', rows: 3, value: s.notes, placeholder: 'Merke, kvar kjøpt, kva den passar til …' },
  };
  return [
    { name: 'category', label: 'Type', type: 'select', options: CATEGORIES, value: cat },
    ...TYPE_FIELDS[cat].map((k) => all[k]),
  ];
}

/** Keep only the fields that belong to the item's type. */
function cleanForType(s) {
  const keep = new Set(['id', 'category', 'updatedAt', ...TYPE_FIELDS[s.category]]);
  return Object.fromEntries(Object.entries(s).filter(([k]) => keep.has(k)));
}

async function editSupply(s) {
  if (!s) {
    const category = await chooseDialog({
      title: 'Kva vil du registrere?',
      options: Object.entries(CATEGORIES).map(([value, label]) => ({ value, label, hint: TYPE_HINTS[value] })),
    });
    if (!category) return false;
    s = { category, level: category === 'tool' ? undefined : 'full' };
  }
  let merged = null;
  const v = await formDialog({
    title: s.id ? 'Rediger' : CATEGORIES[s.category], fields: fieldsFor(s), onDelete: !!s.id,
    // Saved before the sheet closes, so nothing typed is lost if the save fails.
    onSave: async (v) => {
      merged = { ...s, ...v, id: s.id || uid(), updatedAt: Date.now() };
      delete merged._action;
      if (v.category !== s.category) { if (v.category === 'tool') delete merged.have; else if (!merged.level) merged.level = 'full'; }
      merged = cleanForType(merged);
      await db.put('supplies', merged);
    },
  });
  if (!v) return false;
  if (v === 'delete') { await db.del('supplies', s.id); return true; }
  // Type changed: reopen with the new type's fields, starting from what was entered.
  if (v.category !== s.category) return editSupply(merged);
  return true;
}

// General materials from the Henri Purnell beginner guide, s. 3.
const STARTER = [
  { id: 'std-myrtle-04', category: 'wire', name: 'Myrtetråd, rustfri', spec: '0,4 mm', notes: 'Hovudtråden til kronblad, midter og blad.' },
  { id: 'std-wire-02', category: 'wire', name: 'Tynn tråd', spec: '0,2 mm', notes: 'Gjer perlespissar lettare å tre tilbake.' },
  { id: 'std-stem-12', category: 'stem', name: 'Stilktråd', spec: '1,2 mm, 50 cm' },
  { id: 'std-stem-20', category: 'stem', name: 'Stilktråd', spec: '2 mm, 30–40 cm' },
  { id: 'std-tape-green', category: 'tape', name: 'Floristtape', colorName: 'grøn' },
  { id: 'std-tape-brown', category: 'tape', name: 'Floristtape', colorName: 'brun' },
  { id: 'std-floss-green', category: 'floss', name: 'Brodergarn', spec: '6-tråda, blir delt i 3 × 2', colorName: 'grønt' },
  { id: 'std-floss-brown', category: 'floss', name: 'Brodergarn', spec: '6-tråda, blir delt i 3 × 2', colorName: 'brunt' },
  { id: 'std-cutter', category: 'tool', name: 'Avbitertang' },
  { id: 'std-scissors', category: 'tool', name: 'Saks' },
  { id: 'std-tape-measure', category: 'tool', name: 'Målebånd', notes: 'Både langt og kort – mønstera måler i cm perler.' },
  { id: 'std-spinner', category: 'tool', name: 'Perlespinner', notes: 'Helst i tre. Valfritt, men sparar mykje tid.' },
];

async function addStarter() {
  const have = new Set((await db.all('supplies')).map((s) => s.id));
  const add = STARTER.filter((s) => !have.has(s.id));
  for (const s of add) await db.put('supplies', { ...(s.category === 'tool' ? {} : { level: 'unknown' }), ...s, updatedAt: Date.now() });
  return add.length;
}

/** Badge text + class for an item. */
export function supplyBadge(s) {
  if (s.category === 'tool') {
    const has = toolHas(s);
    return has === true ? ['Har', 'lvl-full'] : has === false ? ['Manglar', 'lvl-empty'] : ['Ikkje sjekka', 'lvl-unknown'];
  }
  return [LEVELS[s.level] || '', `lvl-${s.level || 'full'}`];
}
const isUnchecked = (s) => (s.category === 'tool' ? toolHas(s) === undefined : s.level === 'unknown');

export async function renderSupplies(root, openNew = false) {
  const items = await db.all('supplies');
  const order = Object.keys(CATEGORIES);
  items.sort((a, b) => order.indexOf(a.category) - order.indexOf(b.category)
    || (a.name || '').localeCompare(b.name || '', 'nb')
    || (a.spec || '').localeCompare(b.spec || '', 'nb', { numeric: true }));

  let filter = '';
  const list = h('div', {});
  const edit = async (s) => { if (await editSupply(s)) renderSupplies(root); };

  const row = (s) => {
    const [badge, badgeCls] = supplyBadge(s);
    const meta = s.category === 'tool'
      ? [s.location && `Oppbevaring: ${s.location}`]
      : [s.spec, s.colorName, s.location];
    const showSwatch = s.category !== 'tool' && s.color && s.color !== NO_COLOR;
    return h('button', { class: `supply ${badgeCls}`, onclick: () => edit(s) },
      showSwatch ? h('span', { class: 'swatch', style: `--c:${s.color}` }) : h('span', { class: 'swatch blank' }),
      h('span', { class: 'supply-main' },
        h('strong', {}, s.name || 'Utan namn'),
        h('span', { class: 'muted small' }, meta.filter(Boolean).join(' · '))),
      h('span', { class: `badge ${badgeCls}` }, badge));
  };

  function draw() {
    const shown = items.filter((s) => !filter ||
      [CATEGORIES[s.category], s.name, s.spec, s.colorName, s.location, s.notes].join(' ').toLowerCase().includes(filter));
    const groups = order.map((cat) => [cat, shown.filter((s) => s.category === cat)]).filter(([, g]) => g.length);
    mount(list, groups.length
      ? groups.map(([cat, g]) => h('section', { class: 'card supply-group' },
          h('h2', {}, CATEGORIES[cat]), g.map(row)))
      : h('p', { class: items.length ? 'empty' : 'empty empty-art', 'data-empty-art': items.length ? null : 'library' }, items.length ? 'Ingen treff.' : 'Registrer smykketråd, perletråd, floristtape, verktøy og anna utstyr her.'));
  }

  const low = items.filter((s) => s.category !== 'tool' && (s.level === 'low' || s.level === 'empty'));
  const missingStarter = STARTER.filter((st) => !items.some((s) => s.id === st.id)).length;
  const starterBtn = missingStarter
    ? h('button', { class: 'link starter', onclick: async () => { await addStarter(); renderSupplies(root); } },
        items.length ? `Legg til vanleg utstyr frå nybyrjarguiden (${missingStarter})` : 'Start med vanleg utstyr frå nybyrjarguiden')
    : null;
  const unchecked = items.filter(isUnchecked).length;

  mount(root,
    libraryHeader('supplies', h('button', { class: 'primary', onclick: () => edit() }, '+ Ny')),
    items.length ? h('input', { type: 'search', placeholder: 'Søk type, tjukkleik, farge …', 'aria-label': 'Søk i utstyret', oninput: (e) => { filter = e.target.value.trim().toLowerCase(); draw(); } }) : null,
    low.length
      ? h('a', { class: 'notice', href: '#/beads/handleliste' }, `Snart tomt: ${low.map((s) => [s.name, s.spec].filter(Boolean).join(' ')).join(', ')} – sjå handlelista`)
      : null,
    unchecked ? h('p', { class: 'muted small' }, `${unchecked} ting er ikkje sjekka enno – trykk på dei og registrer kva du har.`) : null,
    list,
    starterBtn,
  );
  draw();

  if (openNew) { history.replaceState(null, '', '#/beads/utstyr'); edit(); }
}
