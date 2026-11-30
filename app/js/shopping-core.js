// Shopping list shared by both rooms: fixed lines grouped by project / inspiration entry / «Anna».
// Lines are added when a project starts or a pattern is saved to inspiration (after asking),
// and per project with «Sjekk på nytt». Ticking off yarn, needles or beads can update the library.
//
// Line: { id, text, done, createdAt, doneAt?, projectId?, inspirationId?, kind: yarn|needle|bead|supply|other, key?, data? }
import { formDialog, chooseDialog, toast, confirmDialog } from './ui.js';
import { db, uid, getAtelier } from './db.js';
import * as bead from './model.js';
import * as knit from './knit.js';

const fmt = (x, d = 0) => String(+(+x).toFixed(d)).replace('.', ',');

// ---------- what is missing ----------

/** Candidate lines for a knitting project or a pattern in a size. */
function knitShortages(body, sizeIndex, lib, colours = {}) {
  const rd = knit.readiness(body, sizeIndex, lib, colours);
  const out = [];
  for (const x of rd.yarns) {
    if (x.ok === true) continue;
    const name = x.yarn ? [x.yarn.brand, x.yarn.name].filter(Boolean).join(' ') : x.row.yarnName || x.row.label || 'Garn';
    // The colour: the one chosen for the project, or the only colour of this yarn on the shelf.
    const shelf = x.yarn ? lib.stock.filter((k) => k.yarnId === x.yarn.id && (k.grams || 0) > 0) : [];
    const only = !x.picked && new Set(shelf.map((k) => `${k.colourName}|${k.colourCode}`)).size === 1 ? shelf[0] : null;
    const col = x.picked || only;
    const colour = col ? [col.colourName, col.colourCode].filter(Boolean).join(' ') : '';
    const lots = x.picked ? [x.picked.lot].filter(Boolean) : [...new Set((only ? shelf : []).map((k) => k.lot).filter(Boolean))];
    let grams = null, balls = null;
    if (x.need != null) {
      // Rows sharing a colour are covered by one line for what they need together.
      grams = Math.max(0, (x.total ?? x.need) - (x.yarn ? x.have : 0));
      if (x.yarn?.ballGrams) { balls = Math.ceil(grams / x.yarn.ballGrams - 1e-9); grams = balls * x.yarn.ballGrams; }
    } else if (!x.yarn && x.row.unit === 'nøste') balls = Math.ceil(knit.forSize(x.row.amounts, sizeIndex) || 0) || null;
    else if (!x.yarn) grams = knit.forSize(x.row.amounts, sizeIndex) || null;
    const amount = [grams ? `${fmt(grams)} g` : '', balls ? `${balls} nøste` : ''].filter(Boolean).join(' / ');
    const text = `${name}${colour ? `, ${colour}` : ''}${x.row.label && !colour ? ` (${x.row.label})` : ''}${amount ? ` – ${x.yarn ? `${amount} til` : amount}` : ''}`;
    const detail = [lots.length === 1 ? `helst parti ${lots[0]}` : '', x.ok === null ? `bør sjekkast${x.note ? ` – ${x.note}` : x.need == null ? ' – mengda er oppgitt i nøste' : ''}` : ''].filter(Boolean).join(', ');
    if (x.ok === null && !grams && !balls) continue; // enough of it, only the details need a look
    out.push({
      kind: 'yarn', key: `yarn:${x.yarn?.id || (x.row.yarnName || '').toLowerCase()}:${col ? `${col.colourCode}|${col.colourName}`.toLowerCase() : x.row.id}`,
      text, detail, ticked: x.ok === false,
      data: { yarnId: x.yarn?.id || null, yarnName: x.row.yarnName || '', stockId: x.picked?.id || null, colourName: col?.colourName || '', colourCode: col?.colourCode || '', lot: lots.length === 1 ? lots[0] : '', grams, balls },
    });
  }
  for (const x of rd.needles) {
    if (x.ok === true) continue;
    out.push({
      kind: 'needle', key: `needle:${x.kind || ''}:${x.row.mm}:${x.row.cm || ''}`,
      text: `${x.row.label || 'Pinne'} ${fmt(x.row.mm, 2)} mm${x.row.cm ? `, ${fmt(x.row.cm)} cm` : ''}`, ticked: x.ok === false,
      detail: x.ok === null ? `bør sjekkast – ${x.note}` : '',
      data: { mm: x.row.mm, cm: x.row.cm || null, label: x.row.label || '' },
    });
  }
  return out;
}

/** Candidate lines for a bead project (or a recipe, as a project of one). */
function beadShortages(rd) {
  const out = [];
  for (const m of rd.materials) {
    if (m.cls === 'ok') continue;
    const name = m.bead?.name || m.label;
    out.push({
      kind: 'bead', key: `bead:${m.bead?.id || (m.color || m.label).toLowerCase()}`,
      text: `${name} perler, ca. ${fmt(Math.ceil(m.missing || m.grams || 0))} g`, detail: m.cls === 'check' ? `bør sjekkast – ${m.status.toLowerCase()}` : m.status.toLowerCase(),
      ticked: m.cls === 'short', data: { beadId: m.bead?.id || null },
    });
  }
  for (const s of rd.supplies) {
    if (s.cls === 'ok') continue;
    out.push({ kind: 'supply', key: `supply:${s.label.toLowerCase()}`, text: s.label, detail: s.status.toLowerCase(), ticked: s.cls === 'short', data: {} });
  }
  return out;
}

export async function shortagesForProject(p) {
  if (knit.isKnit(p)) return knitShortages(p.snapshot || {}, p.sizeIndex || 0, await knit.libraryContext(), p.colours || {});
  if (!p.snapshot) return [];
  return beadShortages(bead.readiness(p, await bead.libraryContext()));
}

export async function shortagesForRecipe(r) {
  if (!r) return [];
  if (knit.isKnit(r)) return knitShortages(r, r.sizePick || 0, await knit.libraryContext());
  return beadShortages(await bead.recipeReadiness(r, await bead.libraryContext(), await db.all('projects')));
}

// ---------- adding ----------

const groupOf = (l) => (l.projectId ? `p:${l.projectId}` : l.inspirationId ? `i:${l.inspirationId}` : 'other');

/**
 * Ask which missing things to put on the list. ticked: true for projects, false for inspiration.
 * Lines already on the list for the same project/entry are left out.
 */
export async function offerShortages(candidates, { projectId = null, inspirationId = null, title, intro, ticked = true } = {}) {
  const lines = await db.all('shopping');
  const group = projectId ? `p:${projectId}` : inspirationId ? `i:${inspirationId}` : 'other';
  const have = new Set(lines.filter((l) => !l.done && groupOf(l) === group).map((l) => l.key || l.text.toLowerCase()));
  // One line per thing: candidates with the same key (the same needle twice, two rows of one colour) merge.
  const seen = new Set();
  const fresh = candidates.filter((c) => !have.has(c.key) && !seen.has(c.key) && seen.add(c.key));
  if (!fresh.length) return 0;
  const v = await formDialog({
    title: title || 'Manglar du noko?',
    intro: intro || 'Ut frå det som er registrert i biblioteket. Kryss av det du vil kjøpe.',
    fields: fresh.map((c, i) => ({ name: `c${i}`, label: c.detail ? `${c.text} (${c.detail})` : c.text, type: 'checkbox', value: ticked && c.ticked })),
    submitLabel: 'Legg på handlelista', cancelLabel: 'Ikkje no',
  });
  if (!v) return 0;
  let n = 0;
  for (const [i, c] of fresh.entries()) {
    if (!v[`c${i}`]) continue;
    await db.put('shopping', { id: uid(), text: c.text, done: false, createdAt: Date.now(), projectId, inspirationId, kind: c.kind, key: c.key, data: c.data });
    n++;
  }
  if (n) toast(`${n} ting lagt på handlelista.`);
  return n;
}

/** After a project starts: move lines from the inspiration entry it came from, then offer what is missing. */
export async function afterProjectStart(projectId) {
  const p = await db.get('projects', projectId);
  if (!p) return;
  if (p.inspirationId) {
    for (const l of (await db.all('shopping')).filter((x) => x.inspirationId === p.inspirationId)) {
      await db.put('shopping', { ...l, inspirationId: null, projectId });
    }
  }
  await offerShortages(await shortagesForProject(p), { projectId, title: 'Manglar du noko til prosjektet?', ticked: true });
}

export async function afterInspirationSaved(inspirationId, recipe) {
  if (!recipe) return;
  await offerShortages(await shortagesForRecipe(recipe), {
    inspirationId, ticked: false, title: 'Handleliste',
    intro: 'Dette manglar etter det som er registrert i biblioteket. Vil du setje noko på handlelista alt no? (Det blir liggjande samla under inspirasjonen.)',
  });
}

/** «Sjekk på nytt»: drop unbought auto lines that are now covered, offer what is new. */
export async function recheck({ projectId = null, inspirationId = null }) {
  let cands = [];
  if (projectId) cands = await shortagesForProject(await db.get('projects', projectId));
  else if (inspirationId) { const i = await db.get('inspiration', inspirationId); cands = i?.recipeId ? await shortagesForRecipe(await db.get('recipes', i.recipeId)) : []; }
  const keys = new Set(cands.map((c) => c.key));
  const group = projectId ? `p:${projectId}` : `i:${inspirationId}`;
  let removed = 0, updated = 0;
  const open = (await db.all('shopping')).filter((x) => !x.done && x.key && groupOf(x) === group);
  for (const l of open.filter((x) => !keys.has(x.key))) { await db.del('shopping', l.id); removed++; }
  // Lines that are still needed get today's amounts (the lines are made by the app, not typed by her).
  for (const l of open.filter((x) => keys.has(x.key))) {
    const c = cands.find((x) => x.key === l.key);
    if (c.text !== l.text || JSON.stringify(c.data || {}) !== JSON.stringify(l.data || {})) { await db.put('shopping', { ...l, text: c.text, data: c.data }); updated++; }
  }
  const added = await offerShortages(cands, { projectId, inspirationId, ticked: !!projectId, title: 'Sjekk på nytt' });
  if (!added) toast([removed ? `${removed} ting er dekte no og fjerna.` : '', updated ? `${updated} ${updated === 1 ? 'mengd er' : 'mengder er'} oppdatert.` : ''].filter(Boolean).join(' ') || (cands.length ? 'Ingenting nytt.' : 'Ingen kjende manglar.'));
}

/** When a project is finished or deleted, or an inspiration entry deleted: tidy its unbought lines. */
export async function tidyAfter({ projectId = null, inspirationId = null, verb = 'ferdig' }) {
  const lines = (await db.all('shopping')).filter((l) => (projectId && l.projectId === projectId) || (inspirationId && l.inspirationId === inspirationId));
  const open = lines.filter((l) => !l.done);
  if (open.length && await confirmDialog(`${open.length} ting på handlelista høyrer til ${projectId ? 'prosjektet' : 'inspirasjonen'}. Fjerne dei no som det er ${verb}?`, { ok: 'Fjern', cancel: 'Behald' })) {
    for (const l of open) await db.del('shopping', l.id);
  }
  if (verb === 'sletta') for (const l of lines.filter((x) => x.done)) await db.del('shopping', l.id);
}

// ---------- ticking off: update the library ----------

const NEEDLE_KIND = (label = '') => (/strømpe/i.test(label) ? 'dpn' : /rett|jumper/i.test(label) ? 'straight' : /hekl/i.test(label) ? 'crochet' : 'circular');

/** Called when a line is ticked as bought. Resolves when done (whatever she chose). */
export async function onBought(line) {
  const d = line.data || {};
  if (line.kind === 'yarn') {
    const yarn = d.yarnId ? await db.get('yarns', d.yarnId) : null;
    const choice = await chooseDialog({ title: 'Kjøpt', options: [{ value: 'add', label: 'Legg i garnhylla', hint: yarn ? yarn.name : d.yarnName || 'Nytt garn' }, { value: 'tick', label: 'Berre kryss av' }] });
    if (choice !== 'add') return;
    const per = yarn?.ballGrams || 0;
    const v = await formDialog({
      title: yarn ? yarn.name : d.yarnName || 'Garn',
      fields: [
        { name: 'colourName', label: 'Farge', value: d.colourName },
        { name: 'colourCode', label: 'Fargenummer', value: d.colourCode },
        { name: 'lot', label: 'Fargeparti', value: d.lot, placeholder: 'Står på banderolen' },
        { name: 'shop', label: 'Kjøpt hos (valfritt)', placeholder: 't.d. Husfliden' },
        per ? { name: 'amount', label: `Kor mange nøste (à ${fmt(per)} g)?`, inputmode: 'decimal', value: d.balls ? String(d.balls) : '1' }
          : { name: 'amount', label: 'Kor mange gram?', inputmode: 'decimal', value: d.grams ? String(d.grams) : '' },
      ],
      submitLabel: 'Legg til',
    });
    if (!v) return;
    let y = yarn;
    if (!y) { y = { id: uid(), name: d.yarnName || line.text, brand: '', updatedAt: Date.now() }; await db.put('yarns', y); }
    const grams = knit.n(v.amount) * (per || 1);
    const stock = (await db.all('yarnStock')).filter((k) => k.yarnId === y.id);
    const same = stock.find((k) => (k.colourCode || '') === v.colourCode && (k.lot || '') === v.lot && (k.colourName || '') === v.colourName);
    if (same) await db.put('yarnStock', { ...same, grams: (same.grams || 0) + grams, shop: v.shop || same.shop, updatedAt: Date.now() });
    else await db.put('yarnStock', { id: uid(), yarnId: y.id, colourName: v.colourName, colourCode: v.colourCode, lot: v.lot, shop: v.shop, color: '', grams, photoId: null, notes: '', updatedAt: Date.now() });
    toast('Lagt i garnhylla.');
  } else if (line.kind === 'needle') {
    const choice = await chooseDialog({ title: 'Kjøpt', options: [{ value: 'add', label: 'Legg til i pinnane', hint: line.text }, { value: 'tick', label: 'Berre kryss av' }] });
    if (choice !== 'add') return;
    await db.put('needles', { id: uid(), kind: NEEDLE_KIND(d.label), mm: d.mm, cm: d.cm || undefined, count: 1, material: '', brand: '', notes: '', updatedAt: Date.now() });
    toast('Lagt til i pinnane.');
  } else if (line.kind === 'bead' && d.beadId) {
    const b = await db.get('beads', d.beadId);
    if (!b) return;
    const choice = await chooseDialog({ title: 'Kjøpt', options: [{ value: 'full', label: 'Merk perla som full', hint: [b.location, b.name].filter(Boolean).join(' ') }, { value: 'tick', label: 'Berre kryss av' }] });
    if (choice === 'full') { await db.put('beads', { ...b, level: 'full', updatedAt: Date.now() }); toast('Perla er merkt som full.'); }
  } else if (line.kind === 'supply' && d.supplyId) {
    const s = await db.get('supplies', d.supplyId);
    if (s) await db.put('supplies', { ...s, have: true, level: s.level ? 'full' : s.level, updatedAt: Date.now() });
  }
}

export const shoppingHref = () => (getAtelier() === 'strikk' ? '#/garn/handleliste' : '#/beads/handleliste');
