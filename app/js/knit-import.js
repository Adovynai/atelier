// Adding knitting patterns and yarn from a file or pasted text (usually JSON made by ChatGPT or Claude
// from a pattern PDF or a photo of a yarn label). The app itself uses no AI: it only offers the
// instruction to copy, and reads the JSON that comes back.
import { h, toast, copyText, formDialog, fold, alertDialog, errText, labelDialog } from './ui.js';
import { db, uid } from './db.js';
import { clean } from './sanitize.js';
import { CATEGORIES, n, fmt } from './knit.js';

export const PATTERN_PROMPT = `Les strikkemønsteret eg legg ved (PDF eller bilete) og gjer det om til JSON for appen «Britas strikkestove».
Svar berre med JSON, utan forklaring. Lag ei nedlastbar .json-fil viss du kan. Formatet:

{
  "type": "strikkemønster",
  "name": "Lusekofte",
  "designer": "Sandnes Garn",
  "category": "genser",
  "source": "Hefte 2301, side 12",
  "sizes": ["2 år", "4 år", "6 år", "8 år"],
  "gauge": "22 m × 30 p på p 4 = 10 × 10 cm",
  "yarns": [ { "label": "Hovudfarge", "yarnName": "Sandnes Garn Peer Gynt", "unit": "g", "amounts": [200, 250, 300, 350] } ],
  "needles": [ { "label": "Rundpinne", "mm": 3.5, "cm": 60 }, { "label": "Strømpepinnar", "mm": 4 } ],
  "measures": [ { "label": "Overvidd", "values": [62, 68, 74, 80] }, { "label": "Heil lengd", "values": [36, 40, 44, 48] } ],
  "sections": [ { "name": "Bol", "text": "Legg opp 160 (176) 192 (208) m på rundpinne 3 ..." } ],
  "notes": ""
}

Reglar:
- category er éin av: genser, barn, lue, votter, sokkar, sjal, heim, anna.
- sizes: storleikane i mønsteret, i same rekkjefølgje som mønsteret.
- amounts og values: éin verdi per storleik, i same rekkjefølgje som sizes. unit er "g" eller "nøste" – bruk det mønsteret oppgjev.
- Éi oppføring i yarns per farge eller garn. Éi oppføring i needles per pinnestorleik.
- sections: delane i den rekkjefølgja dei blir strikka (t.d. Bol, Ermar, Bærestykke, Montering). Ta med heile teksten for kvar del, ordrett.
- I teksten skal tala for alle storleikane stå slik mønsteret skriv dei, t.d. «Legg opp 160 (176) 192 (208) m», «(90) 96 (109) 115 (122)» eller «160-176-192-208». Ikkje skriv dei om, og ikkje vel éin storleik.
- Set saman linjer som er brotne midt i ei setning i PDF-en (to-spalta oppsett), slik at kvar instruksjon står samla på éi linje. Pass på at spaltene kjem i rett rekkjefølgje.
- Overskrifter inne i ein del kan skrivast som «## Halskant» på eiga linje.
- Diagram kan ikkje takast med; teksten skal berre vise til diagrammet slik mønsteret gjer.
- Behald språket i mønsteret. Bruk punktum som desimalteikn i tal (3.5). Utelat felt du ikkje finn.`;

export const YARN_PROMPT = `Les garnbanderolen på biletet og gjer det om til JSON for appen «Britas strikkestove».
Svar berre med JSON, utan forklaring. Formatet:

{
  "type": "garn",
  "brand": "Sandnes Garn",
  "name": "Peer Gynt",
  "fibre": "100 % norsk ull",
  "weightClass": "dk",
  "ballGrams": 50,
  "ballMetres": 91,
  "needleMm": "3,5–4 mm",
  "gauge": "22 m × 30 p = 10 cm",
  "care": "Handvask 30 °C",
  "colourName": "Djup raud",
  "colourCode": "4219",
  "lot": "2231",
  "color": "#8e2a2a"
}

Reglar:
- weightClass er éin av: lace, fingering, sport, dk, worsted, bulky, super – vel det som passar best ut frå meter per nøste og pinnestorleik.
- colourCode er fargenummeret, lot er fargepartiet (parti / lot / dye lot).
- color er ein omtrentleg hex-farge for fargeprøva i appen, ut frå biletet eller fargenamnet.
- Skriv fiber og vask på norsk (nynorsk).
- Bruk tal for ballGrams og ballMetres. Utelat felt du ikkje finn på banderolen.`;

// ---------- reading ----------

/** The JSON in a file or a chat answer: tolerates ```json fences and text around it. */
export function extractJson(text, max = 3_000_000) {
  // A pattern or a yarn label is a few kilobytes; anything near this is the wrong file.
  if (String(text || '').length > max) throw new Error('Fila er altfor stor til å vere eit mønster eller ein garnbanderole.');
  const s = String(text || '').replace(/^﻿/, '');
  try { return JSON.parse(s); } catch { /* look for the JSON inside */ }
  const fenced = s.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced) { try { return JSON.parse(fenced[1]); } catch { /* go on */ } }
  const start = s.search(/[[{]/);
  const end = Math.max(s.lastIndexOf('}'), s.lastIndexOf(']'));
  if (start >= 0 && end > start) { try { return JSON.parse(s.slice(start, end + 1)); } catch { /* go on */ } }
  throw new Error('Fann ingen JSON i teksten. Kopier heile svaret frå ChatGPT eller Claude, eller bruk fila.');
}

const list = (v) => (Array.isArray(v) ? v : v == null || v === '' ? [] : [v]);
const nums = (v) => (Array.isArray(v) ? v.map(n) : (String(v ?? '').match(/\d+(?:[.,]\d+)?/g) || []).map(n));
const vals = (v) => (Array.isArray(v) ? v.map((x) => String(x).replace('.', ',')) : (String(v ?? '').match(/\d+(?:[.,]\d+)?/g) || []));
const sid = () => uid().slice(0, 8);
const pick = (o, ...keys) => { for (const k of keys) if (o?.[k] != null && o[k] !== '') return o[k]; return undefined; };

const CATEGORY_WORDS = [['genser', /genser|jakke|kofte|vest|cardigan|sweater/], ['barn', /barn|baby/], ['lue', /lue|hals|hue|hat/], ['votter', /vott|vante|mitten|glove/],
  ['sokkar', /sokk|tøfl|sock/], ['sjal', /sjal|skjerf|shawl|scarf/], ['heim', /heim|pute|teppe|pledd|blanket/]];
const category = (c) => { const s = fold(String(c || '')); if (CATEGORIES[s]) return s; const hit = CATEGORY_WORDS.find(([, rx]) => rx.test(s)); return hit ? hit[0] : 'anna'; };

const looksLikePattern = (o) => o && typeof o === 'object' && (/mønster|monster|pattern|knit/i.test(o.type || o.kind || '') || o.sizes || o.sections || o.needles || o.storleikar);
const looksLikeYarn = (o) => o && typeof o === 'object' && (/garn|yarn/i.test(o.type || o.kind || '') || o.ballGrams || o.ballMetres || o.colourCode || o.lot);

export function toPattern(o) {
  const raw = {
    id: `k-${uid()}`, kind: 'knit',
    name: pick(o, 'name', 'namn', 'navn', 'title') || 'Utan namn', designer: pick(o, 'designer', 'design'), category: category(pick(o, 'category', 'kategori', 'type_plagg')),
    source: pick(o, 'source', 'kjelde', 'kilde'), url: pick(o, 'url', 'lenke'), notes: pick(o, 'notes', 'notat', 'om'),
    sizes: list(pick(o, 'sizes', 'storleikar', 'størrelser')).flatMap((s) => (Array.isArray(o.sizes) ? [s] : String(s).split(/[;,]\s*/))).map((s) => String(s).trim()).filter(Boolean),
    gauge: pick(o, 'gauge', 'strikkefasthet', 'strikkefastleik', 'fasthet'),
    yarns: list(pick(o, 'yarns', 'garn')).map((y) => ({ id: sid(), label: pick(y, 'label', 'kva', 'farge') || '', yarnName: pick(y, 'yarnName', 'yarn', 'name', 'namn') || '', yarnId: null, unit: /nøste|noste|ball|skein/i.test(pick(y, 'unit', 'eining') || '') ? 'nøste' : 'g', amounts: nums(pick(y, 'amounts', 'mengd', 'amount')) })),
    needles: list(pick(o, 'needles', 'pinnar')).map((x) => ({ id: sid(), label: pick(x, 'label', 'kva', 'type') || '', mm: n(pick(x, 'mm', 'size')) || undefined, cm: n(pick(x, 'cm', 'length')) || undefined })),
    measures: list(pick(o, 'measures', 'mål', 'measurements')).map((m) => ({ id: sid(), label: pick(m, 'label', 'namn', 'name') || '', values: vals(pick(m, 'values', 'verdiar', 'cm')) })),
    sections: list(pick(o, 'sections', 'delar', 'parts')).map((s) => ({ id: sid(), name: pick(s, 'name', 'namn', 'title') || 'Del', text: pick(s, 'text', 'tekst') || '' })),
    updatedAt: Date.now(),
  };
  return clean.knitPattern(raw);
}

export function parsePatterns(text) {
  const data = extractJson(text);
  const items = (Array.isArray(data) ? data : data.patterns || data.mønster || [data]).filter(looksLikePattern);
  if (items.length > 50) throw new Error('Fila har meir enn 50 mønster. Del ho opp.');
  if (!items.length) throw new Error(looksLikeYarn(data) ? 'Dette ser ut som ein garnbanderole. Legg det til under Garn og pinnar.' : 'Fann ikkje eit strikkemønster i fila.');
  return items.map(toPattern);
}

export function parseYarns(text) {
  const data = extractJson(text);
  const items = (Array.isArray(data) ? data : data.yarns || [data]).filter(looksLikeYarn);
  if (!items.length) throw new Error(looksLikePattern(data) ? 'Dette ser ut som eit mønster. Legg det til under Mønster.' : 'Fann ikkje garn i fila.');
  const W = ['lace', 'fingering', 'sport', 'dk', 'worsted', 'bulky', 'super'];
  return items.map((o) => ({
    yarn: {
      name: String(pick(o, 'name', 'namn', 'quality') || 'Utan namn'), brand: String(pick(o, 'brand', 'produsent', 'merke') || ''),
      fibre: String(pick(o, 'fibre', 'fiber') || ''), weightClass: W.includes(String(o.weightClass || '').toLowerCase()) ? String(o.weightClass).toLowerCase() : '',
      ballGrams: n(pick(o, 'ballGrams', 'gram')) || undefined, ballMetres: n(pick(o, 'ballMetres', 'meter', 'metres')) || undefined,
      needleMm: String(pick(o, 'needleMm', 'pinne', 'needles') || ''), gauge: String(pick(o, 'gauge', 'strikkefasthet') || ''), care: String(pick(o, 'care', 'vask') || ''),
    },
    colour: {
      colourName: String(pick(o, 'colourName', 'colorName', 'farge') || ''), colourCode: String(pick(o, 'colourCode', 'colorCode', 'fargenummer') || ''),
      lot: String(pick(o, 'lot', 'parti', 'fargeparti') || ''), color: /^#[0-9a-f]{6}$/i.test(String(o.color || o.hex || '')) ? String(o.color || o.hex).toLowerCase() : '',
    },
  }));
}

// ---------- saving ----------

/**
 * Amounts and measures should have one value (for every size) or one per size. Returns
 * a short line per mismatch, for the import to show before saving.
 */
export function sizeMismatches(p) {
  const k = (p.sizes || []).length;
  if (k < 2) return [];
  const bad = (list) => list.length > 1 && list.length !== k;
  return [
    ...(p.yarns || []).filter((y) => bad(y.amounts || [])).map((y) => `${y.label || y.yarnName || 'Garn'}: ${y.amounts.length} mengder`),
    ...(p.measures || []).filter((m) => bad(m.values || [])).map((m) => `${m.label || 'Mål'}: ${m.values.length} verdiar`),
  ];
}

/** Adds patterns; links each yarn row to a yarn already on the shelf with the same name. */
export async function savePatterns(patterns) {
  const yarns = await db.all('yarns');
  for (const p of patterns) {
    for (const row of p.yarns) {
      const want = fold(row.yarnName);
      const y = want && yarns.find((x) => fold(x.name) === want || fold(`${x.brand} ${x.name}`) === want);
      if (y) row.yarnId = y.id;
    }
    await db.put('recipes', p);
  }
}

/** Adds one yarn label: finds or creates the yarn, asks how many balls, adds to that colour and lot. */
export async function addYarnFromLabel({ yarn, colour }) {
  const shelf = await db.all('yarns');
  let y = shelf.find((x) => fold(`${x.brand} ${x.name}`) === fold(`${yarn.brand} ${yarn.name}`)) || shelf.find((x) => fold(x.name) === fold(yarn.name) && (!yarn.brand || !x.brand));
  const isNew = !y;
  if (isNew) y = { id: uid(), ...yarn, url: '', photoId: null, notes: '', updatedAt: Date.now() };
  else for (const [k, v] of Object.entries(yarn)) if (v && !y[k]) y[k] = v; // fill in what was missing
  const stock = (await db.all('yarnStock')).filter((k) => k.yarnId === y.id);
  const same = stock.find((k) => (k.colourCode || '') === colour.colourCode && (k.lot || '') === colour.lot && (colour.colourCode || colour.colourName && k.colourName === colour.colourName));
  const title = [yarn.brand, yarn.name].filter(Boolean).join(' ');
  const what = [colour.colourName, colour.colourCode && `nr. ${colour.colourCode}`, colour.lot && `parti ${colour.lot}`].filter(Boolean).join(' · ');
  const v = await formDialog({
    title: title || 'Garn',
    intro: [what, isNew ? 'Nytt garn i garnhylla.' : 'Garnet finst alt i garnhylla.', same ? `Du har ${fmt((same.grams || 0) / (y.ballGrams || 1), 1)} ${y.ballGrams ? 'nøste' : 'g'} av denne fargen og partiet frå før – dei nye blir lagde til.` : ''].filter(Boolean).join(' '),
    fields: [y.ballGrams
      ? { name: 'amount', label: `Kor mange nøste (à ${fmt(y.ballGrams)} g)?`, inputmode: 'decimal', value: '1', placeholder: 't.d. 4' }
      : { name: 'amount', label: 'Kor mange gram?', inputmode: 'decimal', value: '', placeholder: 't.d. 200' }],
    submitLabel: 'Legg til',
  });
  if (!v) return null;
  const grams = Math.round(n(v.amount) * (y.ballGrams || 1) * 10) / 10;
  await db.put('yarns', { ...y, updatedAt: Date.now() });
  if (same) await db.put('yarnStock', { ...same, grams: (same.grams || 0) + grams, updatedAt: Date.now() });
  else await db.put('yarnStock', { id: uid(), yarnId: y.id, ...colour, grams, photoId: null, notes: '', updatedAt: Date.now() });
  return y.id;
}

// ---------- the sheet ----------

/**
 * «+ Nytt …» sheet: from a file, pasted text, or by hand – with the instruction for ChatGPT/Claude to copy.
 * onText(text) does the import and should throw with a readable message on failure.
 * onFile(file), if given, takes over files (e.g. large recipe packs, or a backup to refuse).
 */
export function importSheet({ title, fileHint, pasteHint, manualLabel, manualHint, onManual, prompt, promptHint, onText, onFile = null, accept = '.json,application/json,text/plain,.txt' }) {
  const dlg = h('dialog', { class: 'sheet' });
  const close = () => { dlg.close(); dlg.remove(); };
  const run = async (text) => {
    try { await onText(text); } catch (err) { await alertDialog('Ingenting vart lagt til.\n\n' + errText(err)); }
  };
  const fileIn = h('input', { type: 'file', accept, class: 'hidden' });
  fileIn.addEventListener('change', async () => {
    const f = fileIn.files[0]; close(); if (!f) return;
    if (onFile) { try { await onFile(f); } catch (err) { await alertDialog('Ingenting vart lagt til.\n\n' + errText(err)); } return; }
    if (f.size > 3_000_000) { await alertDialog('Ingenting vart lagt til.\n\nFila er altfor stor til å vere eit mønster eller ein garnbanderole.'); return; }
    run(await f.text());
  });
  const paste = async () => {
    close();
    const v = await formDialog({ title: 'Lim inn', intro: pasteHint, fields: [{ name: 'text', label: 'Svaret frå ChatGPT eller Claude', type: 'textarea', rows: 8, placeholder: '{ … }' }], submitLabel: 'Legg til' });
    if (v?.text?.trim()) run(v.text);
  };
  dlg.append(h('div', { class: 'form choose' },
    h('h2', {}, title),
    h('div', { class: 'choose-list stack' },
      h('label', { class: 'choose-option' }, fileIn, h('strong', {}, 'Hent frå fil'), h('span', { class: 'muted small' }, fileHint)),
      h('button', { type: 'button', class: 'choose-option', onclick: paste }, h('strong', {}, 'Lim inn tekst'), h('span', { class: 'muted small' }, 'Kopier svaret i ChatGPT eller Claude og lim det inn her')),
      h('button', { type: 'button', class: 'choose-option', onclick: () => { close(); onManual(); } }, h('strong', {}, manualLabel), h('span', { class: 'muted small' }, manualHint))),
    h('details', { class: 'prompt-help' },
      h('summary', {}, 'Korleis lagar eg fila?'),
      h('p', { class: 'small' }, promptHint),
      h('button', { type: 'button', onclick: async () => { if (await copyText(prompt, 'Instruksjon')) toast('Instruksjonen er kopiert.'); } }, 'Kopier instruksjonen')),
    h('div', { class: 'actions' }, h('span', { class: 'spacer' }), h('button', { type: 'button', onclick: close }, 'Avbryt'))));
  dlg.addEventListener('cancel', (e) => { e.preventDefault(); close(); });
  labelDialog(dlg);
  document.body.append(dlg);
  dlg.showModal();
}
