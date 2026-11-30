// What a project was made with – beads or yarn and needles, with everything the library knows about them
// (maker, code, dye lot, where bought, notes …). Frozen into the project when it is finished, so the
// details survive even if the bead or yarn is later used up and deleted from the library.
import { h, safeUrl, swatchStyle, safeColor } from './ui.js';
import { db } from './db.js';
import { photoImg } from './photos.js';
import * as bead from './model.js';
import * as knit from './knit.js';

const fmt = (x, d = 1) => String(+(+x).toFixed(d)).replace('.', ',');
const pickFields = (o, keys) => Object.fromEntries(keys.filter((k) => o?.[k] != null && o[k] !== '').map((k) => [k, o[k]]));

/** Details of what the project uses, from the library as it is now. */
export async function usedFor(p) {
  if (knit.isKnit(p)) {
    const lib = await knit.libraryContext();
    const snap = p.snapshot || {};
    const si = p.sizeIndex || 0;
    const yarns = (snap.yarns || []).map((row) => {
      const yarn = knit.shelfYarn(row, lib);
      const shelf = yarn ? lib.stock.filter((k) => k.yarnId === yarn.id) : [];
      const picked = p.colours?.[row.id] ? lib.stock.find((k) => k.id === p.colours[row.id]) : shelf.length === 1 ? shelf[0] : null;
      return {
        label: row.label || 'Garn', patternYarn: row.yarnName || '', amount: knit.amountLabel(row, si),
        yarnId: yarn?.id || null,
        yarn: yarn ? pickFields(yarn, ['brand', 'name', 'fibre', 'weightClass', 'ballGrams', 'ballMetres', 'needleMm', 'gauge', 'care', 'url', 'notes', 'photoId']) : null,
        colour: picked ? pickFields(picked, ['colourName', 'colourCode', 'color', 'lot', 'shop', 'notes', 'photoId']) : null,
      };
    });
    const needles = (snap.needles || []).filter((x) => x.mm).map((row) => ({
      label: row.label || 'Pinne', mm: row.mm, cm: row.cm || null,
      have: (lib.sizes.get(+(+row.mm).toFixed(2)) || []).map((m) => m.text),
    }));
    return { kind: 'knit', at: Date.now(), yarns, needles };
  }
  const ctx = await bead.libraryContext();
  const qty = p.qty || 1;
  const beads = (p.snapshot?.materials || []).map((m) => {
    const b = bead.beadFor(p, m, ctx.beads);
    return {
      label: m.label, grams: (m.gramsPerUnit || 0) * qty, beadId: b?.id || null,
      bead: b ? pickFields(b, ['name', 'color', 'size', 'finish', 'maker', 'code', 'location', 'shop', 'notes']) : null,
    };
  });
  return { kind: 'beads', at: Date.now(), beads };
}

/** Freeze the details into the project (called when it is finished). */
export async function freezeUsed(p) {
  const used = await usedFor(p);
  await db.put('projects', { ...p, used, updatedAt: Date.now() });
  return used;
}

const WEIGHT = { lace: 'Lace', fingering: 'Fingering', sport: 'Sport', dk: 'DK', worsted: 'Worsted / aran', bulky: 'Bulky', super: 'Super bulky' };
const facts = (rows) => {
  const r = rows.filter(([, v]) => v);
  return r.length ? h('dl', { class: 'facts' }, r.map(([k, v]) => h('div', { class: 'fact' }, h('dt', {}, k), h('dd', {}, v)))) : null;
};

/** «Materialar» section: frozen details for finished projects, live ones otherwise. */
export async function usedSection(p, { open = false } = {}) {
  const frozen = p.status === 'done' && p.used && typeof p.used === 'object';
  const raw = frozen ? p.used : await usedFor(p);
  // Frozen details come from an old backup too: take only what has the right shape.
  const arr = (v) => (Array.isArray(v) ? v.filter((x) => x && typeof x === 'object') : []);
  const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : null);
  const used = {
    kind: raw?.kind === 'knit' ? 'knit' : 'beads',
    yarns: arr(raw?.yarns).map((y) => ({ ...y, yarn: obj(y.yarn), colour: obj(y.colour) })),
    needles: arr(raw?.needles).map((x) => ({ ...x, have: Array.isArray(x.have) ? x.have.map(String) : [] })),
    beads: arr(raw?.beads).map((m) => ({ ...m, bead: obj(m.bead) })),
  };
  const items = [];
  if (used.kind === 'knit') {
    for (const y of used.yarns) {
      const c = y.colour, yr = y.yarn;
      const title = [yr ? [yr.brand, yr.name].filter(Boolean).join(' ') : y.patternYarn || y.label, c && [c.colourName, c.colourCode].filter(Boolean).join(' ')].filter(Boolean).join(', ');
      items.push(h('details', { class: 'used-item' },
        h('summary', {}, safeColor(c?.color) ? h('span', { class: 'swatch', style: swatchStyle(c.color) }) : null, h('span', {}, h('strong', {}, y.label), ` – ${title || 'ikkje i garnhylla'}`)),
        facts([
          ['Mengd', y.amount], ['Fargeparti', c?.lot], ['Kjøpt hos', c?.shop], ['Fiber', yr?.fibre], ['Tjukkleik', WEIGHT[yr?.weightClass]],
          ['Nøste', yr && [yr.ballGrams && `${fmt(yr.ballGrams)} g`, yr.ballMetres && `${fmt(yr.ballMetres)} m`].filter(Boolean).join(' = ')],
          ['Pinne', yr?.needleMm], ['Strikkefastleik', yr?.gauge], ['Vask', yr?.care], ['Notat om fargen', c?.notes], ['Notat om garnet', yr?.notes],
          ['I mønsteret', y.patternYarn && (!yr || y.patternYarn.toLowerCase() !== [yr.brand, yr.name].filter(Boolean).join(' ').toLowerCase()) ? y.patternYarn : ''],
        ]),
        safeUrl(yr?.url) ? h('p', { class: 'small' }, h('a', { href: safeUrl(yr.url), target: '_blank', rel: 'noopener noreferrer' }, 'Lenke til garnet ›')) : null,
        typeof c?.photoId === 'string' ? h('div', { class: 'used-photo' }, photoImg(c.photoId)) : null,
        !frozen && y.yarnId ? h('p', { class: 'small' }, h('a', { href: `#/garn/y/${y.yarnId}` }, 'Opne i garnhylla ›')) : null,
        !yr ? h('p', { class: 'muted small' }, 'Garnet er ikkje registrert i garnhylla.') : null));
    }
    if (used.needles.length) {
      items.push(h('details', { class: 'used-item' }, h('summary', {}, h('strong', {}, 'Pinnar')),
        h('ul', { class: 'plain small' }, used.needles.map((x) => h('li', {}, `${x.label} ${fmt(x.mm, 2)} mm${x.cm ? `, ${fmt(x.cm, 0)} cm` : ''}${x.have.length ? ` – ${x.have.join(', ')}` : ''}`)))));
    }
  } else {
    for (const m of used.beads) {
      const b = m.bead;
      items.push(h('details', { class: 'used-item' },
        h('summary', {}, h('span', { class: 'swatch', style: swatchStyle(b?.color) }),
          h('span', {}, h('strong', {}, m.label), ` – ${b ? b.name : 'ikkje registrert'}${m.grams ? ` · ca. ${fmt(m.grams)} g` : ''}`)),
        b ? facts([['Merke', b.maker], ['Produktkode', b.code], ['Storleik', b.size], ['Overflate', b.finish], ['Plass i stasjonen', frozen ? '' : b.location], ['Kjøpt hos', b.shop], ['Notat', b.notes]])
          : h('p', { class: 'muted small' }, 'Ingen perle frå biblioteket er vald for denne fargen.')));
    }
  }
  if (!items.length) return null;
  return h('details', { class: 'card used', open },
    h('summary', {}, h('strong', {}, used.kind === 'knit' ? 'Garn og pinnar som vart brukte' : 'Perler som vart brukte')),
    items,
    frozen ? h('p', { class: 'muted small' }, `Slik det var i biblioteket då prosjektet vart ferdig (${new Date(used.at).toLocaleDateString(['nn-NO', 'nb-NO'])}).`) : null);
}
