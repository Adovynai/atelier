// Mønster – knitting patterns in Britas strikkestove (stored in `recipes` with kind 'knit').
//   #/recipes                list (search, category, «Kan strikkast med det eg har»)
//   #/recipes/sok/<q>        list with a search
//   #/recipes/ny             new pattern
//   #/recipes/<id>           pattern: pick a size, see amounts, needles, text with that size picked out
//   #/recipes/<id>/rediger   edit
import { h, mount, pageHeader, downscale, hasFile, safeUrl, go, fold, toast, alertDialog, confirmDialog, errText, shareLink } from '../ui.js';
import { videoPlayer } from '../video.js';
import { db, uid } from '../db.js';
import { savePhoto, deletePhotos, photoImg, photoChange } from '../photos.js';
import { attachmentFor, attachPdf, detach, openPdf, sharePdf, canSharePdf, mb } from '../attachments.js';
import { band } from '../motifs.js';
import { inspirationFromRecipe } from './inspiration.js';
import {
  isKnit, n, fmt, CATEGORIES, parseSizes, parseNumbers, parseValues, forSize, sizedText,
  libraryContext, readiness, readinessCard, amountLabel, READY_TEXT,
  measureText,
} from '../knit.js';
import { startKnitProject } from './knit-projects.js';
import { importSheet, parsePatterns, savePatterns, sizeMismatches, PATTERN_PROMPT } from '../knit-import.js';

/** «+ Nytt mønster»: from a file / pasted JSON (the usual way), or by hand. */
export function newPatternSheet(onDone) {
  importSheet({
    title: 'Nytt mønster',
    fileHint: 'Fil frå ChatGPT eller Claude (.json)',
    pasteHint: 'Lim inn heile svaret frå ChatGPT eller Claude.',
    manualLabel: 'Skriv inn mønsteret sjølv', manualHint: 'Storleikar, garn, pinnar og delar',
    onManual: () => go('#/recipes/ny'),
    prompt: PATTERN_PROMPT,
    promptHint: 'Opne ChatGPT eller Claude, last opp mønster-PDF-en (eller bilete av sidene), lim inn instruksjonen og send. Lagre svaret som fil, eller kopier det og vel «Lim inn tekst». Legg ved PDF-en på mønstersida etterpå.',
    onText: async (text) => {
      const patterns = parsePatterns(text);
      const odd = patterns.map((p) => ({ p, list: sizeMismatches(p) })).filter((x) => x.list.length);
      if (odd.length && !(await confirmDialog(odd.map((x) => `«${x.p.name}» har ${x.p.sizes.length} storleikar (${x.p.sizes.join(', ')}), men:\n${x.list.join('\n')}`).join('\n\n') + '\n\nDu kan rette det i mønsteret etterpå.', { title: 'Stemmer ikkje heilt', ok: 'Legg inn likevel', cancel: 'Avbryt' }))) return;
      await savePatterns(patterns);
      if (patterns.length === 1) { toast('Mønsteret er lagt inn. Legg ved PDF-en nedst på sida.'); go(`#/recipes/${patterns[0].id}`); }
      else { toast(`${patterns.length} mønster er lagde inn.`); onDone?.(); }
    },
  });
}

export async function render(root, arg, rest = []) {
  if (arg === 'ny' || arg === 'new') return renderEditor(root, null);
  if (arg === 'sok') return renderList(root, decodeURIComponent(rest[0] || ''));
  if (arg && rest[0] === 'rediger') return renderEditor(root, arg);
  if (arg) return renderPattern(root, arg);
  return renderList(root);
}

const sizeOf = (p) => Math.min(Math.max(0, p.sizePick || 0), Math.max(0, (p.sizes || []).length - 1));

// ---------------------------------------------------------------- list

let onlyReady = false;
async function renderList(root, initialQuery = '') {
  const [all, lib] = await Promise.all([db.all('recipes'), libraryContext()]);
  const patterns = all.filter(isKnit).sort((a, b) => (a.name || '').localeCompare(b.name || '', 'nb'));
  const notes = (await db.all('notes')).filter((x) => patterns.some((p) => p.id === x.recipeId));
  let q = fold(initialQuery);
  const list = h('div', {});
  const rd = new Map(patterns.map((p) => [p.id, readiness(p, sizeOf(p), lib)]));

  const row = (p) => {
    const r = rd.get(p.id);
    const [label, cls] = READY_TEXT[r.state];
    return h('a', { class: 'card recipe-row', href: `#/recipes/${p.id}` },
      p.photoId ? photoImg(p.photoId) : h('div', { class: 'nophoto thumb-sm' }),
      h('span', {},
        h('strong', {}, p.name || 'Utan namn'),
        h('span', { class: 'muted small' }, [p.designer, (p.sizes || []).length ? `${p.sizes.length} storleikar` : ''].filter(Boolean).join(' · ')),
        label && (lib.yarns.length || lib.needles.length) ? h('span', { class: `small ready-line ${cls}` }, `${label}${p.sizes?.length ? ` (${p.sizes[sizeOf(p)]})` : ''}`) : null));
  };

  function draw() {
    const hay = (p) => fold([p.name, p.designer, p.source, CATEGORIES[p.category], p.notes, ...(p.yarns || []).map((y) => y.yarnName),
      ...(p.sections || []).map((s) => `${s.name} ${s.text}`), ...notes.filter((x) => x.recipeId === p.id).map((x) => x.text)].join(' '));
    const shown = patterns.filter((p) => (!q || hay(p).includes(q)) && (!onlyReady || rd.get(p.id).state === 'ok'));
    const groups = Object.keys(CATEGORIES).map((c) => [c, shown.filter((p) => (CATEGORIES[p.category] ? p.category : 'anna') === c)]).filter(([, g]) => g.length);
    mount(list, groups.length
      ? groups.map(([c, g]) => h('section', {}, h('h2', { class: 'group-title' }, CATEGORIES[c]), g.map(row)))
      : h('p', { class: patterns.length ? 'empty' : 'empty empty-art', 'data-empty-art': patterns.length ? null : 'recipes' }, patterns.length ? 'Ingen treff.' : 'Ingen mønster enno. Trykk «+ Nytt mønster» → «Hent frå fil» for å legge inn eit mønster du har fått laga om til JSON, eller «Skriv inn sjølv».'));
  }

  const search = h('input', { type: 'search', placeholder: 'Søk i mønster, garn og notat …', 'aria-label': 'Søk i mønstra', value: initialQuery, oninput: (e) => { q = fold(e.target.value.trim()); draw(); } });
  mount(root,
    pageHeader('Mønster', h('button', { class: 'primary', onclick: () => newPatternSheet(() => renderList(root)) }, '+ Nytt mønster')),
    patterns.length ? search : null,
    patterns.length && (lib.yarns.length || lib.needles.length)
      ? h('div', { class: 'view-toggle' }, h('button', { class: 'chip-toggle', 'aria-pressed': String(onlyReady), onclick: () => { onlyReady = !onlyReady; renderList(root, search.value); } }, 'Kan strikkast med det eg har'))
      : null,
    list,
    band('zigzag'));
  draw();
}

// ---------------------------------------------------------------- pattern

async function renderPattern(root, id) {
  const p = await db.get('recipes', id);
  if (!p || !isKnit(p)) { mount(root, h('a', { class: 'back', href: '#/recipes' }, '‹ Mønster'), h('p', { class: 'empty' }, 'Fann ikkje mønsteret.')); return; }
  const [lib, att, projects, allNotes] = await Promise.all([libraryContext(), attachmentFor(id), db.all('projects'), db.all('notes')]);
  const rerender = () => renderPattern(root, id);
  const sizes = p.sizes || [];
  let pick = sizeOf(p);
  const used = projects.filter((x) => x.recipeId === id);
  const note = allNotes.find((x) => x.recipeId === id && !x.componentId);

  const body = h('div', {});
  const draw = () => {
    const rd = readiness(p, pick, lib);
    const hasLib = lib.yarns.length || lib.needles.length;
    mount(body,
      sizes.length ? h('section', { class: 'size-picker' },
        h('h2', {}, 'Storleik'),
        h('div', { class: 'chips' }, sizes.map((s, i) => h('button', {
          class: 'chip-toggle', 'aria-pressed': String(i === pick),
          // Choosing a size is a view setting: saved without a new change stamp, so it never beats a
          // real edit from the other device in sync, and it doesn't count as a change to back up.
          onclick: async () => { pick = i; p.sizePick = i; draw(); await db.tx(['recipes'], (st) => st.recipes.put({ ...p, sizePick: i }), { track: false, sync: false }); },
        }, s)))) : null,
      (p.measures || []).length ? h('section', { class: 'card' }, h('h2', {}, 'Mål'),
        h('dl', { class: 'facts' }, p.measures.map((m) => h('div', { class: 'fact' }, h('dt', {}, m.label), h('dd', {}, forSize(m.values, pick) ? measureText(forSize(m.values, pick)) : '–'))))) : null,
      (p.yarns || []).length || (p.needles || []).length || p.gauge ? h('section', { class: 'card' },
        h('h2', {}, 'Garn og pinnar'),
        h('dl', { class: 'facts' },
          (p.yarns || []).map((y) => h('div', { class: 'fact' }, h('dt', {}, y.label || 'Garn'),
            h('dd', {}, [y.yarnName, amountLabel(y, pick)].filter(Boolean).join(' – ')))),
          (p.needles || []).map((x) => h('div', { class: 'fact' }, h('dt', {}, x.label || 'Pinne'),
            h('dd', {}, [x.mm && `${fmt(x.mm, 2)} mm`, x.cm && `${fmt(x.cm, 0)} cm`].filter(Boolean).join(' · ')))),
          p.gauge ? h('div', { class: 'fact' }, h('dt', {}, 'Strikkefastleik'), h('dd', {}, p.gauge)) : null)) : null,
      hasLib ? readinessCard(rd, { sizeLabel: sizes[pick] || '' }) : null,
      (p.sections || []).map((s) => h('details', { class: 'component knit-section', open: (p.sections || []).length <= 2 },
        h('summary', {}, s.name || 'Del'), sizedText(s.text, sizes, pick))),
      sizes.length > 1 && (p.sections || []).some((s) => s.text) ? h('p', { class: 'muted small' }, `Tala for ${sizes[pick]} er utheva. Alle storleikane står i parentes etter.`) : null);
  };
  draw();

  // Original pattern (PDF), kept on the phone only.
  const pdfIn = h('input', { type: 'file', accept: 'application/pdf,.pdf', class: 'hidden' });
  pdfIn.addEventListener('change', async () => {
    const f = pdfIn.files[0]; pdfIn.value = '';
    if (!f) return;
    try { await attachPdf(f, [id]); rerender(); } catch (e) { await alertDialog('PDF-en vart ikkje lagd ved: ' + errText(e)); }
  });
  const pdfSection = h('section', { class: 'pattern-pdf' },
    h('h2', {}, 'Mønster-PDF'),
    att?.blob ? [
      h('p', { class: 'small' }, `${att.name} · ${mb(att.size)}`),
      h('div', { class: 'row' },
        h('button', { onclick: () => openPdf(att) }, 'Opne PDF'),
        canSharePdf() ? h('button', { onclick: () => sharePdf(att) }, 'Send til Mac-en eller annan app') : null,
        h('button', { class: 'link', onclick: async () => { if (await confirmDialog('Fjerne PDF-en frå dette mønsteret?', { ok: 'Fjern', cancel: 'Behald', danger: true })) { await detach(id); rerender(); } } }, 'Fjern'))]
    : att ? [h('p', { class: 'small' }, `«${att.name}» er ikkje på denne telefonen (tryggleikskopien var utan PDF-ar).`), h('button', { onclick: () => pdfIn.click() }, 'Legg til PDF-en att')]
    : [h('p', { class: 'muted small' }, 'Legg ved PDF-en, så har du diagram og bilete for handa. Han blir lagra berre på telefonen.'), h('button', { onclick: () => pdfIn.click() }, 'Legg ved PDF …')],
    pdfIn);

  const noteBox = h('textarea', { rows: 3, placeholder: 'Endringar du gjorde, kva som passa, storleik som vart bra …' }, note?.text || '');
  const saveNote = async () => {
    const text = noteBox.value.trim();
    // One note per pattern: the same id every time, also when there was none when the page opened.
    if (note || text) await db.put('notes', { ...(note || {}), id: note?.id || `n-${id}`, recipeId: id, componentId: '', text, updatedAt: Date.now() });
    toast('Lagra.');
  };

  const video = safeUrl(p.video);
  const player = video ? videoPlayer(video, `${p.name || 'Mønster'} – video`) : null;
  mount(root,
    h('div', { class: 'title-row' }, h('a', { class: 'back', href: '#/recipes' }, '‹ Mønster'), h('a', { class: 'link', href: `#/recipes/${id}/rediger` }, 'Rediger')),
    p.photoId ? h('div', { class: 'plate post-mount' }, h('div', { class: 'plate-photo' }, photoImg(p.photoId, { class: 'post-photo' }))) : null,
    h('p', { class: 'eyebrow' }, [CATEGORIES[p.category], p.designer].filter(Boolean).join(' · ')),
    h('h1', {}, p.name || 'Utan namn'),
    p.source || p.url ? h('p', { class: 'small' }, p.source || '', p.url && safeUrl(p.url) ? [p.source ? ' · ' : '', h('a', { href: p.url, target: '_blank', rel: 'noopener noreferrer' }, 'Opne lenka ›'),
      ' · ', h('button', { class: 'link small', onclick: () => shareLink(safeUrl(p.url), p.name) }, 'Send til Mac-en')] : null) : null,
    h('div', { class: 'recipe-actions main' },
      h('button', { class: 'primary', onclick: async () => { const pid = await startKnitProject(p, { sizeIndex: pick }); if (pid) go(`#/plan/${pid}`); } }, 'Byrj å strikke')),
    player ? [player, h('p', { class: 'video-open small' },
      h('button', { class: 'link', onclick: () => shareLink(video, `${p.name} – video`) }, 'Send videoen til Mac-en'),
      h('span', { class: 'muted', 'aria-hidden': 'true' }, ' · '),
      h('a', { href: video, target: '_blank', rel: 'noopener noreferrer' }, 'Opne i nettlesaren'))]
      : video ? h('p', { class: 'small' }, h('a', { href: video, target: '_blank', rel: 'noopener noreferrer' }, '▶ Sjå videoen'), ' · ',
        h('button', { class: 'link small', onclick: () => shareLink(video, `${p.name} – video`) }, 'Send til Mac-en')) : null,
    h('p', { class: 'recipe-more small' },
      h('button', { class: 'link', onclick: async () => { if (await inspirationFromRecipe(p)) toast('Lagra til inspirasjon.'); } }, 'Lagre til inspirasjon')),
    body,
    pdfSection,
    p.notes ? h('section', { class: 'card' }, h('h2', {}, 'Om mønsteret'), h('p', { class: 'pre' }, p.notes)) : null,
    h('section', { class: 'card my-notes' }, h('h2', {}, 'Mine notat'), noteBox, h('button', { onclick: saveNote }, 'Lagre notat')),
    used.length ? h('p', { class: 'small' }, 'Strikka: ', used.map((x, k) => [k ? ', ' : '', h('a', { href: `#/plan/${x.id}` }, `${x.name}${x.sizeLabel ? ` (${x.sizeLabel})` : ''}`)])) : null);
}

// ---------------------------------------------------------------- editor

const blankYarn = () => ({ id: uid().slice(0, 8), label: '', yarnName: '', yarnId: null, unit: 'g', amounts: [] });
const blankNeedle = () => ({ id: uid().slice(0, 8), label: '', mm: '', cm: '' });
const blankMeasure = () => ({ id: uid().slice(0, 8), label: '', values: [] });
const blankSection = () => ({ id: uid().slice(0, 8), name: '', text: '' });

async function renderEditor(root, id) {
  const orig = id ? await db.get('recipes', id) : null;
  if (id && !isKnit(orig)) { go('#/recipes'); return; }
  const lib = await libraryContext();
  const p = orig ? structuredClone(orig) : { kind: 'knit', name: '', category: 'genser', sizes: [], yarns: [blankYarn()], needles: [blankNeedle()], measures: [], sections: [blankSection()] };
  const back = id ? `#/recipes/${id}` : '#/recipes';

  const input = (obj, key, attrs = {}) => h('input', { value: obj[key] ?? '', ...attrs, oninput: (e) => { obj[key] = e.target.value; } });
  const field = (label, el, hint) => h('label', {}, h('span', {}, label), el, hint ? h('span', { class: 'muted small' }, hint) : null);

  const sizesIn = h('input', { value: (p.sizes || []).join(', '), placeholder: 't.d. 2 år, 4 år, 6 år, 8 år' });
  const yarnOptions = { '': '– ikkje kopla –', ...Object.fromEntries(lib.yarns.map((y) => [y.id, [y.brand, y.name].filter(Boolean).join(' ')])) };

  const lists = { yarns: h('div', {}), needles: h('div', {}), measures: h('div', {}), sections: h('div', {}) };
  const rowTools = (arr, i, redraw) => h('div', { class: 'row-tools' },
    i > 0 ? h('button', { type: 'button', class: 'link small', onclick: () => { [arr[i - 1], arr[i]] = [arr[i], arr[i - 1]]; redraw(); } }, '↑') : null,
    h('button', { type: 'button', class: 'link small danger', onclick: () => { arr.splice(i, 1); redraw(); } }, 'Fjern'));

  const drawYarns = () => mount(lists.yarns, p.yarns.map((y, i) => h('div', { class: 'edit-row card' },
    h('div', { class: 'row' }, field('Kva', input(y, 'label', { placeholder: 't.d. Hovudfarge' })), rowTools(p.yarns, i, drawYarns)),
    field('Garn', input(y, 'yarnName', { placeholder: 't.d. Sandnes Peer Gynt' })),
    lib.yarns.length ? field('Garn i garnhylla', h('select', { onchange: (e) => { y.yarnId = e.target.value || null; if (y.yarnId && !y.yarnName) { y.yarnName = yarnOptions[y.yarnId]; drawYarns(); } } },
      Object.entries(yarnOptions).map(([k, l]) => h('option', { value: k, selected: k === (y.yarnId || '') }, l))), 'Valfritt. Då kan appen samanlikne med det du har.') : null,
    h('div', { class: 'row' },
      field('Mengd per storleik', h('input', { value: (y.amounts || []).map((x) => fmt(x)).join(' – '), placeholder: 't.d. 200 – 250 – 250 – 300', oninput: (e) => { y.amounts = parseNumbers(e.target.value); } })),
      field('Eining', h('select', { onchange: (e) => { y.unit = e.target.value; } }, ['g', 'nøste'].map((u) => h('option', { value: u, selected: u === y.unit }, u === 'g' ? 'gram' : 'nøste'))))))));
  const drawNeedles = () => mount(lists.needles, p.needles.map((x, i) => h('div', { class: 'edit-row card' },
    h('div', { class: 'row' }, field('Kva', input(x, 'label', { placeholder: 't.d. Rundpinne, vrangbord' })), rowTools(p.needles, i, drawNeedles)),
    h('div', { class: 'row' },
      field('mm', h('input', { inputmode: 'decimal', value: x.mm ? fmt(x.mm, 2) : '', placeholder: '3,5', oninput: (e) => { x.mm = n(e.target.value) || ''; } })),
      field('cm (valfritt)', h('input', { inputmode: 'decimal', value: x.cm ? fmt(x.cm, 0) : '', placeholder: '40', oninput: (e) => { x.cm = n(e.target.value) || ''; } }))))));
  const drawMeasures = () => mount(lists.measures, p.measures.map((m, i) => h('div', { class: 'edit-row card' },
    h('div', { class: 'row' }, field('Mål', input(m, 'label', { placeholder: 't.d. Overvidd' })), rowTools(p.measures, i, drawMeasures)),
    field('cm per storleik', h('input', { value: (m.values || []).join(' – '), placeholder: 't.d. 62 – 68 – 74 – 80', oninput: (e) => { m.values = parseValues(e.target.value); } })))));
  const drawSections = () => mount(lists.sections, p.sections.map((s, i) => h('div', { class: 'edit-row card' },
    h('div', { class: 'row' }, field('Del', input(s, 'name', { placeholder: 't.d. Bol' })), rowTools(p.sections, i, drawSections)),
    field('Tekst (valfritt)', h('textarea', { rows: 6, placeholder: 'Legg opp 160 (176) 192 (208) m på rundpinne 3. Strikk vrangbord 2 r, 2 vr i 4 (4) 5 (5) cm …', oninput: (e) => { s.text = e.target.value; } }, s.text || '')))));
  drawYarns(); drawNeedles(); drawMeasures(); drawSections();

  const photoIn = h('input', { type: 'file', accept: 'image/*' });
  const save = async () => {
    const sizes = parseSizes(sizesIn.value);
    if (!(p.name || '').trim()) { await alertDialog('Mønsteret må ha eit namn.'); return; }
    const file = photoIn.files[0];
    const ch = photoChange(hasFile(file) ? await downscale(file) : null, hasFile(file) ? [p.photoId] : []);
    const photoId = ch.id || p.photoId || null;
    const rec = {
      ...p, id: p.id || `k-${uid()}`, kind: 'knit', name: p.name.trim(), sizes, photoId, url: safeUrl(p.url) || '', video: safeUrl(p.video) || '',
      yarns: p.yarns.filter((y) => y.label || y.yarnName || y.amounts?.length),
      needles: p.needles.filter((x) => x.mm || x.label).map((x) => ({ ...x, mm: n(x.mm) || undefined, cm: n(x.cm) || undefined })),
      measures: p.measures.filter((m) => m.label || m.values?.length),
      sections: p.sections.filter((s) => s.name || s.text).map((s) => ({ ...s, name: s.name || 'Del' })),
      sizePick: Math.min(p.sizePick || 0, Math.max(0, sizes.length - 1)), updatedAt: Date.now(),
    };
    const bad = [...rec.yarns.map((y) => y.amounts?.length), ...rec.measures.map((m) => m.values?.length)].filter((c) => c > 1 && sizes.length && c !== sizes.length);
    if (bad.length && !await confirmDialog(`Mønsteret har ${sizes.length} storleikar, men nokre mengder eller mål har eit anna tal verdiar. Lagre likevel?`, { ok: 'Lagre likevel', cancel: 'Gå tilbake' })) return;
    await db.put('recipes', rec, ch);
    go(`#/recipes/${rec.id}`);
  };
  const del = async () => {
    if (!await confirmDialog(`Slette «${p.name}»? Prosjekt som er strikka etter det, beheld kopien sin.`, { ok: 'Slett', cancel: 'Behald', danger: true })) return;
    await detach(p.id);
    if (p.photoId) await deletePhotos([p.photoId]);
    await db.del('recipes', p.id);
    go('#/recipes');
  };

  mount(root,
    h('a', { class: 'back', href: back }, '‹ Avbryt'),
    h('h1', {}, orig ? 'Rediger mønster' : 'Nytt mønster'),
    h('div', { class: 'editor form' },
      field('Namn', input(p, 'name', { placeholder: 't.d. Lusekofte' })),
      field('Designar', input(p, 'designer', { placeholder: 't.d. Sandnes Garn' })),
      field('Type', h('select', { onchange: (e) => { p.category = e.target.value; } }, Object.entries(CATEGORIES).map(([k, l]) => h('option', { value: k, selected: k === p.category }, l)))),
      field('Kjelde', input(p, 'source', { placeholder: 't.d. Hefte 2301, side 12' })),
      field('Lenke', input(p, 'url', { type: 'url', placeholder: 'https://…' })),
      field('Videolenke', input(p, 'video', { type: 'url', placeholder: 'https://youtube.com/…' })),
      field(p.photoId ? 'Bytt bilete' : 'Bilete', photoIn),
      field('Storleikar', sizesIn, 'Skil med komma. Mengder og mål under blir skrivne i same rekkjefølgje.'),
      field('Strikkefastleik', input(p, 'gauge', { placeholder: 't.d. 22 m × 30 p på p 4 = 10 × 10 cm' })),

      h('h2', {}, 'Garn'), lists.yarns,
      h('button', { type: 'button', class: 'link', onclick: () => { p.yarns.push(blankYarn()); drawYarns(); } }, '+ Garn'),
      h('h2', {}, 'Pinnar'), lists.needles,
      h('button', { type: 'button', class: 'link', onclick: () => { p.needles.push(blankNeedle()); drawNeedles(); } }, '+ Pinne'),
      h('h2', {}, 'Mål (valfritt)'), lists.measures,
      h('button', { type: 'button', class: 'link', onclick: () => { p.measures.push(blankMeasure()); drawMeasures(); } }, '+ Mål'),
      h('h2', {}, 'Delar'),
      h('p', { class: 'muted small' }, 'Delane du strikkar, t.d. bol, ermar, bærestykke, montering. Tekst er valfritt – med PDF-en ved treng du berre namna. Skriv tala for alle storleikane slik mønsteret gjer («160 (176) 192 (208)» eller «160-176-192-208»), så blir talet for storleiken din utheva.'),
      lists.sections,
      h('button', { type: 'button', class: 'link', onclick: () => { p.sections.push(blankSection()); drawSections(); } }, '+ Del'),
      field('Om mønsteret (valfritt)', h('textarea', { rows: 3, placeholder: 'Kva som er spesielt, vanskegrad …', oninput: (e) => { p.notes = e.target.value; } }, p.notes || '')),
      h('div', { class: 'actions' },
        orig ? h('button', { type: 'button', class: 'danger', onclick: del }, 'Slett') : null,
        h('span', { class: 'spacer' }),
        h('a', { class: 'button', href: back }, 'Avbryt'),
        h('button', { type: 'button', class: 'primary', onclick: () => save().catch((err) => { console.error(err); alertDialog(`Ikkje lagra: ${errText(err)}\n\nDet du skreiv, står her framleis.`); }) }, 'Lagre'))));
}
