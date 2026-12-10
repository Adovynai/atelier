// Garn og pinnar – the knitting room's library: yarn shelf, needles and other equipment.
//   #/garn              yarn shelf (yarn types, with the colours she has of each)
//   #/garn/y/<id>       one yarn: facts + colours in stock
//   #/garn/pinnar       needles: interchangeable sets, circulars, double-pointed, straight, crochet hooks
//   #/garn/utstyr       markers, tools, notions … (the shared supplies store, scoped to this room)
import { h, mount, formDialog, chooseDialog, pageHeader, downscale, hasFile, safeUrl, go, fold, toast, confirmDialog } from '../ui.js';
import { db, uid } from '../db.js';
import { savePhoto, deletePhotos, photoImg, photoChange } from '../photos.js';
import { band } from '../motifs.js';
import { renderShopping } from './shopping.js';
import { importSheet, parseYarns, addYarnFromLabel, YARN_PROMPT } from '../knit-import.js';

/** «+ Nytt garn»: from a yarn label turned into JSON (the usual way), or by hand. */
function newYarnSheet() {
  importSheet({
    title: 'Nytt garn',
    fileHint: 'Fil frå ChatGPT eller Claude (.json)',
    pasteHint: 'Lim inn heile svaret frå ChatGPT eller Claude.',
    manualLabel: 'Skriv inn opplysningane sjølv', manualHint: 'Namn, fiber, nøste, fargar',
    onManual: async () => { const r = await editYarn(); if (r && r !== 'deleted') { go(`#/garn/y/${r.id}`); if (await editStock(r)) render(document.getElementById('view'), 'y', [r.id]); } },
    prompt: YARN_PROMPT,
    promptHint: 'Ta bilete av banderolen. Opne ChatGPT eller Claude, last opp biletet, lim inn instruksjonen og send. Kopier svaret og vel «Lim inn tekst». Etterpå spør appen kor mange nøste du har.',
    onText: async (text) => {
      let last = null;
      for (const item of parseYarns(text)) last = (await addYarnFromLabel(item)) || last;
      if (last) { toast('Garnet er lagt i garnhylla.'); if (location.hash === `#/garn/y/${last}`) render(document.getElementById('view'), 'y', [last]); else go(`#/garn/y/${last}`); }
    },
  });
}

const NO_COLOR = '#c9b28a';
const n = (v) => { const x = parseFloat(String(v ?? '').replace(',', '.')); return Number.isFinite(x) ? x : 0; };
const fmt = (x, d = 1) => (Number.isFinite(x) ? String(+x.toFixed(d)).replace('.', ',') : '');
const numList = (s) => [...new Set(String(s || '').split(/[\s;/]+/).map(n).filter((x) => x > 0))].sort((a, b) => a - b);
const listText = (a) => (a || []).map((x) => fmt(x, 2)).join(' ');
const byName = (a, b) => (a.brand || '').localeCompare(b.brand || '', 'nb') || (a.name || '').localeCompare(b.name || '', 'nb');
const dec = (name, label, value, placeholder) => ({ name, label, inputmode: 'decimal', value: value ? fmt(value, 2) : '', placeholder });

export function libraryHeader(active, action = null) {
  const tab = (href, key, label) => h('a', { href, class: active === key ? 'active' : '' }, label);
  return [
    pageHeader('Garn og pinnar', action),
    h('nav', { class: 'segmented', 'aria-label': 'Garn og pinnar' },
      tab('#/garn', 'yarn', 'Garn'),
      tab('#/garn/pinnar', 'needles', 'Pinnar'),
      tab('#/garn/utstyr', 'supplies', 'Utstyr'),
      tab('#/garn/handleliste', 'shopping', 'Handleliste')),
  ];
}

export async function render(root, arg, rest = []) {
  if (arg === 'y' && rest[0]) return renderYarn(root, rest[0]);
  if (arg === 'pinnar') return renderNeedles(root);
  if (arg === 'utstyr') return renderSupplies(root);
  if (arg === 'handleliste') return renderShopping(root, libraryHeader('shopping'));
  return renderShelf(root);
}

// ---------------------------------------------------------------- yarn

export const WEIGHTS = {
  '': '–', lace: 'Lace / tynt', fingering: 'Fingering / sokkegarn', sport: 'Sport', dk: 'DK', worsted: 'Worsted / aran',
  bulky: 'Bulky / tjukt', super: 'Super bulky',
};

async function editYarn(y = {}) {
  let rec = null;
  const v = await formDialog({
    title: y.id ? 'Rediger garn' : 'Nytt garn',
    intro: y.id ? null : 'Garnet som type (t.d. Sandnes Peer Gynt). Fargane du har av det, legg du til etterpå.',
    submitLabel: y.id ? 'Lagre' : 'Lagre og legg til farge',
    onDelete: !!y.id,
    fields: [
      { name: 'name', label: 'Namn', value: y.name, placeholder: 't.d. Peer Gynt' },
      { name: 'brand', label: 'Produsent', value: y.brand, placeholder: 't.d. Sandnes Garn' },
      dec('ballGrams', 'Gram per nøste', y.ballGrams, 't.d. 50'),
      dec('ballMetres', 'Meter per nøste', y.ballMetres, 't.d. 91'),
      { name: 'fibre', label: 'Fiber', value: y.fibre, placeholder: 't.d. 100 % norsk ull', more: true },
      { name: 'weightClass', label: 'Tjukkleik', type: 'select', options: WEIGHTS, value: y.weightClass || '', more: true },
      { name: 'needleMm', label: 'Tilrådd pinne', value: y.needleMm, placeholder: 't.d. 3,5–4 mm', more: true },
      { name: 'gauge', label: 'Strikkefastleik', value: y.gauge, placeholder: 't.d. 22 m × 30 p = 10 cm', more: true },
      { name: 'care', label: 'Vask', value: y.care, placeholder: 't.d. Handvask 30 °C', more: true },
      { name: 'url', label: 'Lenke', type: 'url', value: y.url, placeholder: 'https://…', more: true },
      { name: 'photo', label: y.photoId ? 'Bytt bilete' : 'Bilete', type: 'file', accept: 'image/*', more: true },
      { name: 'notes', label: 'Notat', type: 'textarea', rows: 3, value: y.notes, placeholder: 'Kvar kjøpt, kva det passar til, kor det kjennest …', more: true },
    ],
    // Saved before the sheet closes, so nothing she typed is lost if the save fails.
    onSave: async (v) => {
      if (v._action !== 'save') return;
      const ch = photoChange(hasFile(v.photo) ? await downscale(v.photo) : null, hasFile(v.photo) ? [y.photoId] : []);
      const photoId = ch.id || y.photoId || null;
      rec = {
        ...y, id: y.id || uid(), name: v.name || 'Utan namn', brand: v.brand, fibre: v.fibre, weightClass: v.weightClass,
        ballGrams: n(v.ballGrams) || undefined, ballMetres: n(v.ballMetres) || undefined, needleMm: v.needleMm, gauge: v.gauge,
        care: v.care, url: safeUrl(v.url) || '', photoId, notes: v.notes, updatedAt: Date.now(),
      };
      await db.put('yarns', rec, ch);
    },
  });
  if (!v) return null;
  if (v === 'delete') {
    const stock = (await db.all('yarnStock')).filter((k) => k.yarnId === y.id);
    if (stock.length && !await confirmDialog(`Fargane (${stock.length}) blir sletta saman med garnet.`, { ok: 'Slett', cancel: 'Behald', danger: true })) return null;
    for (const k of stock) await db.del('yarnStock', k.id);
    await deletePhotos([y.photoId, ...stock.map((k) => k.photoId)].filter(Boolean));
    await db.del('yarns', y.id);
    return 'deleted';
  }
  return rec;
}

async function editStock(yarn, k = {}) {
  const perBall = yarn.ballGrams || 0;
  // New colours come in balls; what is left of one is often weighed, so editing asks for grams.
  const inBalls = perBall && !k.id;
  const fields = [
    { name: 'colourName', label: 'Farge', value: k.colourName, placeholder: 't.d. Djup raud' },
    { name: 'colourCode', label: 'Fargenummer', value: k.colourCode, placeholder: 't.d. 4219' },
    { name: 'lot', label: 'Fargeparti', value: k.lot, placeholder: 'Står på banderolen' },
    inBalls
      ? dec('balls', `Kor mange nøste? (à ${fmt(perBall)} g)`, 0, 't.d. 3 eller 2,5')
      : { ...dec('grams', 'Gram att', k.grams, 't.d. 150'), hint: perBall ? `1 nøste = ${fmt(perBall)} g${k.grams ? ` · no ca. ${fmt(k.grams / perBall)} nøste` : ''}` : null },
    { name: 'color', label: 'Fargeprøve', type: 'color', value: k.color || NO_COLOR, more: true },
    { name: 'shop', label: 'Kjøpt hos', value: k.shop, placeholder: 't.d. Husfliden', more: true },
    { name: 'photo', label: k.photoId ? 'Bytt bilete av banderolen' : 'Bilete av banderolen', type: 'file', accept: 'image/*', more: true },
    { name: 'notes', label: 'Notat', type: 'textarea', rows: 2, value: k.notes, placeholder: 'Kvar kjøpt, sett av til eit prosjekt …', more: true },
  ];
  const v = await formDialog({
    title: k.id ? 'Rediger farge' : `Ny farge – ${yarn.name}`, fields, onDelete: !!k.id,
    submitLabel: k.id ? 'Lagre' : 'Lagre i garnhylla',
    onSave: async (v) => {
      if (v._action !== 'save') return;
      const ch = photoChange(hasFile(v.photo) ? await downscale(v.photo) : null, hasFile(v.photo) ? [k.photoId] : []);
      const photoId = ch.id || k.photoId || null;
      const grams = inBalls ? Math.round(n(v.balls) * perBall * 10) / 10 : Math.round(n(v.grams) * 10) / 10;
      await db.put('yarnStock', {
        ...k, id: k.id || uid(), yarnId: yarn.id, colourName: v.colourName, colourCode: v.colourCode,
        color: v.color && v.color !== NO_COLOR ? v.color : '', lot: v.lot, shop: v.shop, grams, photoId, notes: v.notes, updatedAt: Date.now(),
      }, ch);
    },
  });
  if (!v) return false;
  if (v === 'delete') { if (k.photoId) await deletePhotos([k.photoId]); await db.del('yarnStock', k.id); return true; }
  return true;
}

/** «3 nøste · 150 g · ca. 273 m» for an amount of a yarn. */
export function amountText(yarn, grams) {
  if (!grams) return 'Tomt';
  const parts = [];
  if (yarn.ballGrams) parts.push(`${fmt(grams / yarn.ballGrams, 1)} nøste`);
  parts.push(`${fmt(grams, 0)} g`);
  if (yarn.ballGrams && yarn.ballMetres) parts.push(`ca. ${fmt(grams / yarn.ballGrams * yarn.ballMetres, 0)} m`);
  return parts.join(' · ');
}

async function renderShelf(root) {
  const [yarns, stock] = await Promise.all([db.all('yarns'), db.all('yarnStock')]);
  yarns.sort(byName);
  const of = (y) => stock.filter((k) => k.yarnId === y.id);
  let filter = '';
  const list = h('div', { class: 'yarn-list' });

  const card = (y) => {
    const ks = of(y);
    const grams = ks.reduce((a, k) => a + (k.grams || 0), 0);
    return h('a', { class: 'card yarn-card', href: `#/garn/y/${y.id}` },
      y.photoId ? photoImg(y.photoId, { class: 'yarn-thumb' }) : h('span', { class: 'yarn-thumb none', 'aria-hidden': 'true' }),
      h('span', { class: 'yarn-main' },
        h('strong', {}, y.name || 'Utan namn'),
        h('span', { class: 'muted small' }, [y.brand, y.weightClass ? WEIGHTS[y.weightClass] : '', y.fibre].filter(Boolean).join(' · ')),
        ks.length
          ? h('span', { class: 'yarn-colours' }, ks.slice(0, 12).map((k) => h('span', { class: 'swatch', style: k.color ? `--c:${k.color}` : null, title: k.colourName || '' })),
              h('span', { class: 'small' }, ` ${ks.length} ${ks.length === 1 ? 'farge' : 'fargar'} · ${amountText(y, grams)}`))
          : h('span', { class: 'small muted' }, 'Ingen fargar registrerte')));
  };

  const hasAny = (y) => of(y).some((k) => k.grams > 0);
  async function removeEmptyYarns(list) {
    if (!await confirmDialog(`Fjerne ${list.length} garn som er brukte opp, med fargane deira?\n\nFerdige prosjekt beheld opplysningane om garnet.`, { ok: 'Fjern', cancel: 'Behald', danger: true })) return;
    for (const y of list) {
      const ks = of(y);
      for (const k of ks) await db.del('yarnStock', k.id);
      await deletePhotos([y.photoId, ...ks.map((k) => k.photoId)].filter(Boolean));
      await db.del('yarns', y.id);
    }
    renderShelf(root);
  }
  function draw() {
    const shown = yarns.filter((y) => !filter || fold([y.name, y.brand, y.fibre, WEIGHTS[y.weightClass], y.notes,
      ...of(y).flatMap((k) => [k.colourName, k.colourCode, k.lot])].join(' ')).includes(filter));
    const full = shown.filter(hasAny), used = shown.filter((y) => !hasAny(y));
    mount(list,
      full.length ? full.map(card) : null,
      // Used-up yarn stays out of the way, but can be opened (to buy more) or cleared away.
      used.length ? h('details', { class: 'used-up', open: !!filter && !full.length },
        h('summary', {}, `Brukt opp (${used.length})`),
        used.map(card),
        h('button', { class: 'link small', onclick: () => removeEmptyYarns(used) }, `Fjern alle ${used.length} frå garnhylla`)) : null,
      !shown.length ? h('p', { class: yarns.length ? 'empty' : 'empty empty-art', 'data-empty-art': yarns.length ? null : 'library' }, yarns.length ? 'Ingen treff.' : 'Garnhylla er tom. Trykk «+ Nytt garn» og legg til garnet du har – typen først, så fargane.') : null);
  }

  mount(root,
    libraryHeader('yarn', h('button', { class: 'primary', onclick: newYarnSheet }, '+ Nytt garn')),
    yarns.length ? h('input', { type: 'search', placeholder: 'Søk garn, farge, fargenummer …', 'aria-label': 'Søk i garnhylla', oninput: (e) => { filter = fold(e.target.value.trim()); draw(); } }) : null,
    list,
    band('wave'));
  draw();
}

async function renderYarn(root, id) {
  const yarn = await db.get('yarns', id);
  if (!yarn) { mount(root, ...libraryHeader('yarn'), h('p', { class: 'empty' }, 'Fann ikkje garnet.')); return; }
  const stock = (await db.all('yarnStock')).filter((k) => k.yarnId === id)
    .sort((a, b) => (a.colourName || '').localeCompare(b.colourName || '', 'nb') || (a.lot || '').localeCompare(b.lot || ''));
  const rerender = () => renderYarn(root, id);
  const total = stock.reduce((a, k) => a + (k.grams || 0), 0);
  const facts = [
    ['Produsent', yarn.brand], ['Fiber', yarn.fibre], ['Tjukkleik', yarn.weightClass ? WEIGHTS[yarn.weightClass] : ''],
    ['Nøste', [yarn.ballGrams && `${fmt(yarn.ballGrams)} g`, yarn.ballMetres && `${fmt(yarn.ballMetres)} m`].filter(Boolean).join(' = ')],
    ['Pinne', yarn.needleMm], ['Strikkefastleik', yarn.gauge], ['Vask', yarn.care],
  ].filter(([, v]) => v);

  // Quick ± one ball on a colour, without opening the form.
  const removeStock = async (ks) => {
    for (const k of ks) { if (k.photoId) await deletePhotos([k.photoId]); await db.del('yarnStock', k.id); }
  };
  const step = async (k, d) => {
    const g = Math.max(0, (k.grams || 0) + d * yarn.ballGrams);
    if (g === 0 && await confirmDialog(`${[k.colourName, k.colourCode].filter(Boolean).join(' ') || 'Fargen'} er brukt opp. Fjerne han frå garnhylla?\n\nFerdige prosjekt beheld opplysningane om garnet.`, { ok: 'Fjern', cancel: 'Behald som tom' })) await removeStock([k]);
    else await db.put('yarnStock', { ...k, grams: g, updatedAt: Date.now() });
    rerender();
  };
  const empty = stock.filter((k) => !k.grams);
  const row = (k) => h('div', { class: 'stock-row' },
    h('button', { class: 'stock-main', onclick: async () => { if (await editStock(yarn, k)) rerender(); } },
      h('span', { class: 'swatch big', style: k.color ? `--c:${k.color}` : null }),
      h('span', { class: 'supply-main' },
        h('strong', {}, [k.colourName || 'Utan namn', k.colourCode && `(${k.colourCode})`].filter(Boolean).join(' ')),
        h('span', { class: 'muted small' }, [amountText(yarn, k.grams), k.lot && `parti ${k.lot}`].filter(Boolean).join(' · ')))),
    // − and + move one ball, so they are only there when the weight of a ball is known.
    yarn.ballGrams ? h('span', { class: 'stepper' },
      h('button', { 'aria-label': 'Eitt nøste mindre', disabled: !k.grams, onclick: () => step(k, -1) }, '−'),
      h('button', { 'aria-label': 'Eitt nøste meir', onclick: () => step(k, 1) }, '+')) : null);

  mount(root,
    h('a', { class: 'back', href: '#/garn' }, '‹ Garnhylla'),
    h('div', { class: 'title-row' }, h('h1', {}, yarn.name),
      h('button', { class: 'link', onclick: async () => { const r = await editYarn(yarn); if (r === 'deleted') go('#/garn'); else if (r) rerender(); } }, 'Rediger')),
    yarn.photoId ? h('div', { class: 'yarn-photo' }, photoImg(yarn.photoId)) : null,
    facts.length ? h('dl', { class: 'facts' }, facts.map(([k, v]) => h('div', { class: 'fact' }, h('dt', {}, k), h('dd', {}, v)))) : null,
    yarn.url ? h('p', {}, h('a', { href: yarn.url, target: '_blank', rel: 'noopener noreferrer' }, 'Opne lenka ›')) : null,
    yarn.notes ? h('p', { class: 'notes' }, yarn.notes) : null,
    h('section', { class: 'card supply-group' },
      h('div', { class: 'title-row' }, h('h2', {}, 'Fargar eg har'),
        h('button', { class: 'link', onclick: async () => { if (await editStock(yarn)) rerender(); } }, '+ Farge')),
      stock.length ? stock.map(row) : h('p', { class: 'muted small' }, 'Ingen fargar enno. Trykk «+ Farge».'),
      stock.length > 1 ? h('p', { class: 'small muted' }, `I alt: ${amountText(yarn, total)}`) : null,
      stock.length ? h('p', { class: 'small muted' }, yarn.ballGrams ? `− og + endrar med eitt nøste (${fmt(yarn.ballGrams)} g). Trykk på fargen for å skrive inn gram.`
        : 'Trykk på ein farge for å endre mengda. Skriv inn gram per nøste under «Rediger», så kan du bruke − og +.') : null,
      empty.length ? h('button', { class: 'link small', onclick: async () => { if (await confirmDialog(`Fjerne ${empty.length} tomme ${empty.length === 1 ? 'farge' : 'fargar'}?`, { ok: 'Fjern', cancel: 'Behald', danger: true })) { await removeStock(empty); rerender(); } } }, `Fjern tomme fargar (${empty.length})`) : null));
}

// ---------------------------------------------------------------- needles

export const NEEDLE_KINDS = {
  set: 'Sett med utskiftbare tuppar', circular: 'Rundpinnar', dpn: 'Strømpepinnar', straight: 'Rette pinnar', crochet: 'Heklenåler', other: 'Anna',
};
const KIND_ONE = { circular: 'rundpinne', dpn: 'strømpepinnar', straight: 'rette pinnar', crochet: 'heklenål' };
const KIND_HINTS = {
  set: 'Tuppar og kablar i eitt system, t.d. KnitPro eller ChiaoGoo', circular: 'Faste rundpinnar med kabel',
  dpn: 'Korte pinnar med spiss i begge endar', straight: 'Jumperpinnar med knott', crochet: 'Òg til å plukke opp maskar', other: 'Kabelpinne, anna',
};
const MATERIALS = Object.fromEntries(['', 'Metall', 'Tre', 'Bambus', 'Karbon', 'Plast'].map((m) => [m, m || '–']));

async function editNeedle(x) {
  if (!x) {
    const kind = await chooseDialog({ title: 'Kva vil du registrere?', options: Object.entries(NEEDLE_KINDS).map(([value, label]) => ({ value, label, hint: KIND_HINTS[value] })) });
    if (!kind) return false;
    x = { kind, count: 1 };
  }
  const isSet = x.kind === 'set';
  const fields = isSet ? [
    { name: 'name', label: 'Namn', value: x.name, placeholder: 't.d. KnitPro Symfonie, stort sett' },
    { name: 'system', label: 'System / kopling', value: x.system, placeholder: 't.d. KnitPro, ChiaoGoo Small' },
    { name: 'tipsMm', label: 'Tuppar (mm)', value: listText(x.tipsMm), placeholder: 't.d. 3 3,5 4 4,5 5 5,5 6' },
    { name: 'cablesCm', label: 'Kablar (cm, total lengd med tuppar)', value: listText(x.cablesCm), placeholder: 't.d. 60 80 100' },
    { name: 'material', label: 'Materiale', type: 'select', options: MATERIALS, value: x.material || '' },
    { name: 'notes', label: 'Notat', type: 'textarea', rows: 2, value: x.notes, placeholder: 'Manglar ein tupp, ekstra kablar, kvar settet ligg …' },
  ] : [
    x.kind === 'other' ? { name: 'name', label: 'Namn', value: x.name, placeholder: 't.d. Kabelpinne' } : null,
    dec('mm', x.kind === 'crochet' ? 'Storleik (mm)' : x.kind === 'other' ? 'Storleik (mm, valfritt)' : 'Tjukkleik (mm)', x.mm, 't.d. 3,5'),
    x.kind === 'crochet' ? null : dec('cm', x.kind === 'circular' ? 'Lengd (cm)' : 'Lengd (cm, valfritt)', x.cm, x.kind === 'circular' ? 't.d. 80' : 't.d. 20'),
    { name: 'material', label: 'Materiale', type: 'select', options: MATERIALS, value: x.material || '' },
    { name: 'brand', label: 'Merke (valfritt)', value: x.brand, placeholder: 't.d. Addi' },
    { name: 'count', label: x.kind === 'dpn' ? 'Kor mange sett' : 'Kor mange', inputmode: 'numeric', value: x.count ?? 1 },
    { name: 'notes', label: 'Notat', type: 'textarea', rows: 2, value: x.notes },
  ].filter(Boolean);
  const v = await formDialog({
    title: x.id ? 'Rediger' : NEEDLE_KINDS[x.kind], fields, onDelete: !!x.id,
    onSave: async (v) => {
      if (v._action !== 'save') return;
      const rec = { ...x, ...v, id: x.id || uid(), updatedAt: Date.now() };
      delete rec._action;
      if (isSet) { rec.tipsMm = numList(v.tipsMm); rec.cablesCm = numList(v.cablesCm); }
      else { rec.mm = n(v.mm) || undefined; rec.cm = n(v.cm) || undefined; rec.count = Math.max(0, Math.round(n(v.count))); }
      await db.put('needles', rec);
    },
  });
  if (!v) return false;
  if (v === 'delete') { await db.del('needles', x.id); return true; }
  return true;
}

const needleTitle = (x) => (x.kind === 'set' ? x.name || 'Sett'
  : x.kind === 'other' ? [x.name || 'Anna', x.mm && `${fmt(x.mm, 2)} mm`].filter(Boolean).join(' · ')
  : [x.mm && `${fmt(x.mm, 2)} mm`, x.cm && `${fmt(x.cm, 0)} cm`].filter(Boolean).join(' · ') || 'Utan storleik');
const needleMeta = (x) => (x.kind === 'set'
  ? [x.system, x.material, x.cablesCm?.length && `kablar ${listText(x.cablesCm)} cm`]
  : [x.material, x.brand, x.count > 1 && `${x.count} ${x.kind === 'dpn' ? 'sett' : 'stk'}`, x.count === 0 && 'har ikkje lenger']).filter(Boolean).join(' · ');

/** Every needle size she has, and what she has it as. */
function bySize(items) {
  const sizes = new Map();
  const add = (mm, text) => { if (!mm) return; const k = +(+mm).toFixed(2); if (!sizes.has(k)) sizes.set(k, []); sizes.get(k).push(text); };
  for (const x of items) {
    if (x.kind === 'set') for (const t of x.tipsMm || []) add(t, `tuppar i ${x.name || 'settet'}`);
    else if (x.count !== 0 && KIND_ONE[x.kind]) add(x.mm, `${KIND_ONE[x.kind]}${x.cm ? ` ${fmt(x.cm, 0)} cm` : ''}`);
  }
  return [...sizes.entries()].sort((a, b) => a[0] - b[0]);
}

let needleView = 'type';
async function renderNeedles(root) {
  const items = await db.all('needles');
  const order = Object.keys(NEEDLE_KINDS);
  items.sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind) || (a.mm || 0) - (b.mm || 0) || (a.cm || 0) - (b.cm || 0) || (a.name || '').localeCompare(b.name || '', 'nb'));
  const edit = async (x) => { if (await editNeedle(x)) renderNeedles(root); };
  const row = (x) => h('button', { class: 'supply', onclick: () => edit(x) },
    h('span', { class: 'supply-main' },
      h('strong', {}, needleTitle(x)),
      h('span', { class: 'muted small' }, needleMeta(x)),
      x.kind === 'set' && x.tipsMm?.length ? h('span', { class: 'chips' }, x.tipsMm.map((t) => h('span', { class: 'chip' }, `${fmt(t, 2)} mm`))) : null));

  const viewBtn = (key, label) => h('button', { class: 'chip-toggle', 'aria-pressed': String(needleView === key), onclick: () => { needleView = key; renderNeedles(root); } }, label);
  let body;
  if (!items.length) {
    body = h('p', { class: 'empty empty-art', 'data-empty-art': 'library' }, 'Ingen pinnar registrerte enno. Har du eit sett med utskiftbare tuppar, legg det inn som eitt sett – med tuppane og kablane det har.');
  } else if (needleView === 'size') {
    const s = bySize(items);
    body = h('section', { class: 'card supply-group' }, h('h2', {}, 'Storleikar eg har'),
      s.length ? h('dl', { class: 'facts size-list' }, s.map(([mm, what]) => h('div', { class: 'fact' }, h('dt', {}, `${fmt(mm, 2)} mm`), h('dd', {}, what.join(' · ')))))
        : h('p', { class: 'muted small' }, 'Ingen storleikar registrerte.'));
  } else {
    body = order.map((k) => [k, items.filter((x) => x.kind === k)]).filter(([, g]) => g.length)
      .map(([k, g]) => h('section', { class: 'card supply-group' }, h('h2', {}, NEEDLE_KINDS[k]), g.map(row)));
  }
  mount(root,
    libraryHeader('needles', h('button', { class: 'primary', onclick: () => edit() }, '+ Ny')),
    items.length ? h('div', { class: 'view-toggle' }, viewBtn('type', 'Etter type'), viewBtn('size', 'Etter storleik')) : null,
    body);
}

// ---------------------------------------------------------------- equipment

export const KNIT_CATEGORIES = {
  marker: 'Markørar og maskehaldarar', tool: 'Verktøy', notion: 'Knappar og tilbehør', blocking: 'Blokking og vask', other: 'Anna',
};
const KNIT_HINTS = {
  marker: 'Maskemarkørar, maskehaldarar, radteljar …', tool: 'Saks, målebånd, stoppenål, pinnemålar …',
  notion: 'Knappar, glidelåsar, hekter, merkelappar …', blocking: 'Blokkematter, nålar, ullvaskemiddel …', other: 'Alt anna',
};
const KNIT_STARTER = [
  { id: 'knit-darning', category: 'tool', name: 'Stoppenål' },
  { id: 'knit-scissors', category: 'tool', name: 'Saks' },
  { id: 'knit-tape', category: 'tool', name: 'Målebånd' },
  { id: 'knit-gauge', category: 'tool', name: 'Pinnemålar' },
  { id: 'knit-cable', category: 'tool', name: 'Kabelpinne' },
  { id: 'knit-markers', category: 'marker', name: 'Maskemarkørar' },
  { id: 'knit-holders', category: 'marker', name: 'Maskehaldarar' },
  { id: 'knit-counter', category: 'marker', name: 'Radteljar' },
  { id: 'knit-mats', category: 'blocking', name: 'Blokkematter og nålar' },
  { id: 'knit-wash', category: 'blocking', name: 'Ullvaskemiddel' },
];

async function editKnitSupply(s) {
  if (!s) {
    const category = await chooseDialog({ title: 'Kva vil du registrere?', options: Object.entries(KNIT_CATEGORIES).map(([value, label]) => ({ value, label, hint: KNIT_HINTS[value] })) });
    if (!category) return false;
    s = { category, have: true };
  }
  const v = await formDialog({
    title: s.id ? 'Rediger' : KNIT_CATEGORIES[s.category], onDelete: !!s.id,
    fields: [
      { name: 'category', label: 'Type', type: 'select', options: KNIT_CATEGORIES, value: KNIT_CATEGORIES[s.category] ? s.category : 'other' },
      { name: 'name', label: 'Namn', value: s.name, placeholder: 't.d. Maskemarkørar' },
      { name: 'spec', label: 'Storleik / antal (valfritt)', value: s.spec, placeholder: 't.d. 20 stk, opp til 6 mm' },
      { name: 'have', label: 'Eg har dette', type: 'checkbox', value: s.have !== false },
      { name: 'location', label: 'Oppbevaring', value: s.location, placeholder: 't.d. strikkeveska' },
      { name: 'notes', label: 'Notat', type: 'textarea', rows: 2, value: s.notes },
    ],
    onSave: async (v) => {
      if (v._action !== 'save') return;
      const rec = { ...s, ...v, id: s.id || uid(), updatedAt: Date.now() };
      delete rec._action;
      await db.put('supplies', rec);
    },
  });
  if (!v) return false;
  if (v === 'delete') { await db.del('supplies', s.id); return true; }
  return true;
}

async function renderSupplies(root) {
  const items = await db.all('supplies'); // this room's equipment only
  const order = Object.keys(KNIT_CATEGORIES);
  const cat = (s) => (KNIT_CATEGORIES[s.category] ? s.category : 'other');
  items.sort((a, b) => order.indexOf(cat(a)) - order.indexOf(cat(b)) || (a.name || '').localeCompare(b.name || '', 'nb'));
  const edit = async (s) => { if (await editKnitSupply(s)) renderSupplies(root); };
  // Not checked → Har → Manglar → Har …
  const toggle = async (s) => { await db.put('supplies', { ...s, have: s.have !== true, updatedAt: Date.now() }); renderSupplies(root); };
  const row = (s) => {
    const [badge, cls] = s.have === true ? ['Har', 'lvl-full'] : s.have === false ? ['Manglar', 'lvl-empty'] : ['Ikkje sjekka', 'lvl-unknown'];
    return h('div', { class: `supply-line ${cls}` },
      h('button', { class: 'supply', onclick: () => edit(s) },
        h('span', { class: 'supply-main' }, h('strong', {}, s.name || 'Utan namn'),
          h('span', { class: 'muted small' }, [s.spec, s.location].filter(Boolean).join(' · ')))),
      h('button', { class: `badge ${cls}`, 'aria-label': `${s.name}: ${badge}. Trykk for å endre.`, onclick: () => toggle(s) }, badge));
  };
  const missing = KNIT_STARTER.filter((st) => !items.some((s) => s.id === st.id));
  const groups = order.map((c) => [c, items.filter((s) => cat(s) === c)]).filter(([, g]) => g.length);
  mount(root,
    libraryHeader('supplies', h('button', { class: 'primary', onclick: () => edit() }, '+ Ny')),
    groups.length ? groups.map(([c, g]) => h('section', { class: 'card supply-group' }, h('h2', {}, KNIT_CATEGORIES[c]), g.map(row)))
      : h('p', { class: 'empty empty-art', 'data-empty-art': 'library' }, 'Registrer markørar, verktøy, knappar og anna strikkeutstyr her.'),
    items.length ? h('p', { class: 'muted small' }, 'Trykk på merket til høgre for å skifte mellom «Har» og «Manglar».') : null,
    missing.length ? h('button', { class: 'link starter', onclick: async () => {
      for (const s of missing) await db.put('supplies', { ...s, updatedAt: Date.now() });
      toast(`${missing.length} ting er lagde til – merk av det du har.`);
      renderSupplies(root);
    } }, items.length ? `Legg til vanleg strikkeutstyr (${missing.length})` : 'Start med ei liste over vanleg strikkeutstyr') : null);
}
