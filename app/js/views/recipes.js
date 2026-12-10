import { h, mount, pageHeader, richText, safeUrl, swatchStyle, fold, toast, alertDialog, confirmDialog, errText, shareLink } from '../ui.js';
import { videoPlayer } from '../video.js';
import { db } from '../db.js';
import { photoImg } from '../photos.js';
import {
  materialsOf, componentsOf, beadFor, num, fmtLen, calibration, snapshotFor,
  libraryContext, recipeReadiness, readinessLists, READY,
} from '../model.js';
import { getSettings, toggleFavorite, pushRecent, setReadPos, cycleTextSize, TEXT_SIZES } from '../store.js';
import { projectFromRecipe } from './plan.js';
import { inspirationFromRecipe } from './inspiration.js';
import { mountedPhoto, sortedEntries } from './journal.js';
import { renderEditor } from './recipe-edit.js';
import { isTechnique } from '../techniques.js';
import { attachmentFor, attachPdf, detach, openPdf, sharePdf, canSharePdf, mb, firstPage } from '../attachments.js';
import { importSheet } from '../knit-import.js';
import { BEAD_PROMPT, beadPlanFromText } from '../bead-import.js';
import { confirmBundle } from './settings.js';

export const RECIPE_LEVELS = { '': '–', beginner: 'Nybyrjar', intermediate: 'Middels', advanced: 'Avansert' };
const NO_COLLECTION = 'Eigne oppskrifter';
const recipeHref = (r) => `#/recipes/${r.id}`;
const SINGULAR = { blomar: 'blome', greiner: 'grein', stilkar: 'stilk', bukettar: 'bukett', 'stilkar (liten)': 'liten stilk',
  blomster: 'blome', grener: 'grein', stilker: 'stilk', buketter: 'bukett' }; // older Bokmål packs
const perUnit = (y) => (y ? `Perler per ${SINGULAR[y] || 'stk'}` : 'Perler');

export async function render(root, arg, rest = []) {
  if (arg === 'new' || arg === 'ny') return renderEditor(root, null);
  if (arg === 'ny-teknikk') return renderEditor(root, null, { technique: true });
  if (arg && rest[0] === 'rediger') return renderEditor(root, arg);
  if (arg === 'sok') return renderList(root, decodeURIComponent(rest[0] || ''));
  if (arg) return renderRecipe(root, arg);
  return renderList(root);
}

/** Small «Aa» button that cycles instruction text size (Normal / Stor / Ekstra stor). */
export function textSizeButton(current) {
  const btn = h('button', { class: 'link small text-size', 'aria-label': `Tekststorleik: ${TEXT_SIZES[current] || 'Normal'}` }, 'Aa');
  btn.addEventListener('click', async () => {
    const label = await cycleTextSize();
    btn.setAttribute('aria-label', `Tekststorleik: ${label}`);
    btn.dataset.label = label;
  });
  btn.dataset.label = TEXT_SIZES[current] || 'Normal';
  return btn;
}

// ---------- «+ Ny»: recipes from a file or pasted text (usual) or typed in ----------

/**
 * Same sheet as «+ Nytt mønster» in strikkestova: from a file (a recipe pack or a file made by
 * ChatGPT/Claude), pasted text, or typed in – with «Korleis lagar eg fila?» and the instruction to copy.
 * A backup is refused with a pointer to Innstillingar, so adding recipes can never replace her data.
 */
export function newRecipeSheet(onImported) {
  const finish = async (plan) => {
    if (!await confirmBundle(plan)) return;
    await plan.apply();
    const n = plan.summary.added.length + plan.summary.updated.length;
    if (plan.ids?.length === 1) { toast('Oppskrifta er lagd inn. Legg ved PDF-en nedst på sida.'); location.hash = `#/recipes/${plan.ids[0]}`; }
    else { toast(`${n} ${n === 1 ? 'oppskrift' : 'oppskrifter'} lagde til eller oppdaterte.`); onImported?.(); }
  };
  importSheet({
    title: 'Ny oppskrift',
    fileHint: 'Ei oppskriftspakke, eller ei fil frå ChatGPT eller Claude (.json)',
    pasteHint: 'Lim inn heile svaret frå ChatGPT eller Claude.',
    manualLabel: 'Skriv inn oppskrifta sjølv', manualHint: 'Namn, bilete, fargar og delar',
    onManual: () => { location.hash = '#/recipes/ny'; },
    prompt: BEAD_PROMPT,
    promptHint: 'Opne ChatGPT eller Claude, last opp oppskrifts-PDF-en (eller bilete av sidene), lim inn instruksjonen og send. Lagre svaret som fil, eller kopier det og vel «Lim inn tekst». Legg ved PDF-en på oppskriftssida etterpå – har fleire oppskrifter same PDF, blir dei kopla saman.',
    accept: '.json,application/json,text/plain,.txt,.zip,application/zip',
    onFile: async (f) => {
      const head = new Uint8Array(await f.slice(0, 2).arrayBuffer());
      if (head[0] === 0x50 && head[1] === 0x4b) throw new Error('Dette er ein tryggleikskopi, ikkje oppskrifter. Tryggleikskopiar blir henta fram under Innstillingar.');
      await finish(await beadPlanFromText(await f.text()));
    },
    onText: async (text) => finish(await beadPlanFromText(text)),
  });
}

// ---------- Personal-notes search ----------

/** Everything she has written herself, as searchable rows with a link to the source. */
async function personalTexts(recipes) {
  const [notes, entries, projects, inspo] = await Promise.all([db.all('notes'), sortedEntries(), db.all('projects'), db.all('inspiration')]);
  const name = (id) => recipes.find((r) => r.id === id)?.name || 'oppskrift';
  const rows = [];
  for (const n of notes) {
    const comp = n.componentId ? recipes.find((r) => r.id === n.recipeId)?.components?.find((c) => c.id === n.componentId)?.name : null;
    rows.push({ source: `Notat · ${name(n.recipeId)}${comp ? ` – ${comp}` : ''}`, text: n.text, href: `#/recipes/${n.recipeId}` });
  }
  for (const e of entries) rows.push({ source: `Dagbok · ${e.title || 'utan tittel'}`, text: `${e.title || ''}\n${e.text || ''}`, href: `#/journal/${e.id}` });
  for (const p of projects) {
    const t = [p.notes, ...(p.items || []).map((i) => i.text)].filter(Boolean).join('\n');
    if (t) rows.push({ source: `Prosjekt · ${p.name}`, text: t, href: `#/plan/${p.id}` });
  }
  for (const i of inspo) rows.push({ source: `Inspirasjon · ${i.title}`, text: `${i.title}\n${i.note || ''}`, href: `#/plan/inspirasjon/${i.id}` });
  return rows.map((r) => ({ ...r, folded: fold(r.text) }));
}

function snippet(text, q) {
  const f = fold(text);
  const i = f.indexOf(q);
  if (i < 0) return text.slice(0, 120);
  const start = Math.max(0, i - 40);
  return (start ? '…' : '') + text.slice(start, i + q.length + 70).replace(/\s+/g, ' ') + (i + q.length + 70 < text.length ? '…' : '');
}

// ---------- List ----------

async function renderList(root, initialQuery = '') {
  const [recipes, settings, beadCount] = await Promise.all([db.all('recipes'), getSettings(), db.count('beads')]);
  recipes.sort((a, b) => (a.name || '').localeCompare(b.name || '', 'nb'));
  const techniques = recipes.filter(isTechnique);
  const regular = recipes.filter((r) => !isTechnique(r));
  let filter = initialQuery, useMine = false, personal = null, readyCache = null;
  const list = h('div', {});

  const card = (r, extra = null) => h('a', { class: 'card recipe-row', href: recipeHref(r) },
    r.photoId ? photoImg(r.photoId) : h('div', { class: 'nophoto thumb-sm' }),
    h('span', {},
      h('strong', {}, settings.favorites.includes(r.id) ? '★ ' : '', r.name || 'Utan namn'),
      h('span', { class: 'muted small' }, [RECIPE_LEVELS[r.level] !== '–' ? RECIPE_LEVELS[r.level] : null, r.technique].filter(Boolean).join(' · ')),
      extra));

  const grouped = (rs) => {
    const groups = new Map();
    for (const r of rs) {
      const c = r.collection || NO_COLLECTION;
      if (!groups.has(c)) groups.set(c, []);
      groups.get(c).push(r);
    }
    return [...groups.keys()].sort((a, b) => (a === NO_COLLECTION) - (b === NO_COLLECTION) || a.localeCompare(b, 'nb'))
      .map((c) => h('section', { class: 'recipe-group' }, h('h2', {}, c), groups.get(c).map((r) => card(r))));
  };

  const techniqueBook = () => h('section', { class: 'technique-book card' },
    h('h2', {}, 'Teknikkheftet'),
    h('p', { class: 'muted small' }, 'Teknikkane du brukar om og om att, med dine eigne notat.'),
    techniques.length ? h('ul', { class: 'plain technique-list' }, techniques.map((t) => h('li', {},
      h('a', { href: recipeHref(t) }, t.name), t.placeholder && !t.steps ? h('span', { class: 'muted small' }, ' – ikkje skriven enno') : null))) : null,
    h('a', { class: 'link', href: '#/recipes/ny-teknikk' }, '+ Ny teknikk'));

  async function drawUseMine() {
    mount(list, h('p', { class: 'muted small' }, 'Sjekkar mot biblioteket …'));
    if (!readyCache) {
      const [ctx, projects] = await Promise.all([libraryContext(), db.all('projects')]);
      readyCache = [];
      for (const r of regular) readyCache.push({ r, rd: await recipeReadiness(r, ctx, projects) });
      readyCache.registered = ctx.beads.length;
    }
    const groups = { ok: [], check: [], short: [] };
    for (const x of readyCache) (groups[x.rd.state] || groups.check).push(x);
    const why = ({ rd }) => {
      const { short, check } = readinessLists(rd);
      const parts = [];
      if (short.length) parts.push('Manglar: ' + short.map((s) => s.label).join(', '));
      if (check.length) parts.push('Sjekk: ' + check.slice(0, 4).map((s) => s.label + (s.hint ? ` (brukt ${s.hint.name} før)` : '')).join(', ') + (check.length > 4 ? ' …' : ''));
      return parts.length ? h('span', { class: 'small why' }, parts.join(' · ')) : null;
    };
    const titles = { ok: 'Ingen kjente manglar', check: 'Bør sjekkast', short: 'Manglar noko' };
    mount(list,
      h('p', { class: 'muted small' }, 'Ut frå det som er registrert i biblioteket, for eitt stk. «Ikkje registrert» betyr ikkje at du ikkje har det.'),
      ['ok', 'check', 'short'].map((k) => (groups[k].length ? h('section', { class: `recipe-group ready-group ${k}` },
        h('h2', {}, `${titles[k]} (${groups[k].length})`), groups[k].map((x) => card(x.r, why(x)))) : null)));
  }

  async function draw() {
    if (useMine && !filter) return drawUseMine();
    if (!filter) {
      const favs = settings.favorites.map((id) => regular.find((r) => r.id === id)).filter(Boolean);
      const recent = settings.recent.map((id) => recipes.find((r) => r.id === id)).filter((r) => r && !settings.favorites.includes(r.id)).slice(0, 4);
      mount(list,
        favs.length ? h('section', { class: 'recipe-group' }, h('h2', {}, '★ Favoritter'), favs.map((r) => card(r))) : null,
        recent.length ? h('p', { class: 'recent-row small' }, 'Sist opna: ', recent.map((r, i) => [i ? ' · ' : '', h('a', { href: recipeHref(r) }, r.name)])) : null,
        regular.length ? grouped(regular) : h('p', { class: 'empty empty-art', 'data-empty-art': 'recipes' }, 'Ingen oppskrifter enno. Trykk «+ Ny» → «Hent frå fil» for ei oppskriftspakke eller ei oppskrift du har fått laga om til JSON, eller «Skriv inn sjølv».'),
        techniqueBook());
      return;
    }
    const q = fold(filter);
    const shown = recipes.filter((r) => fold([r.name, r.collection, r.technique, r.source, r.steps, r.beads, r.materialsText,
      ...(r.components || []).map((c) => `${c.name} ${(c.facts || []).join(' ')} ${c.instructions || ''}`)].join(' ')).includes(q));
    if (!personal) personal = await personalTexts(recipes);
    const mine = personal.filter((x) => x.folded.includes(q)).slice(0, 30);
    mount(list,
      shown.length ? grouped(shown) : null,
      mine.length ? h('section', { class: 'recipe-group note-hits' }, h('h2', {}, 'I notata dine'),
        mine.map((x) => h('a', { class: 'card note-hit', href: x.href }, h('span', { class: 'small muted' }, x.source), h('span', {}, snippet(x.text, q))))) : null,
      !shown.length && !mine.length ? h('p', { class: 'empty' }, 'Ingen treff.') : null);
  }

  const useBtn = h('button', { class: 'chip-toggle', 'aria-pressed': 'false' }, 'Bruk det eg har');
  useBtn.addEventListener('click', () => { useMine = !useMine; useBtn.setAttribute('aria-pressed', String(useMine)); draw(); });

  mount(root,
    pageHeader('Oppskrifter', h('button', { class: 'primary', onclick: () => newRecipeSheet(() => renderList(root)) }, '+ Ny')),
    recipes.length ? h('input', { type: 'search', value: initialQuery, placeholder: 'Søk i oppskrifter og eigne notat …', 'aria-label': 'Søk i oppskriftene', oninput: (e) => { filter = e.target.value.trim(); draw(); } }) : null,
    regular.length && beadCount ? h('div', { class: 'filter-row' }, useBtn) : null,
    list,
  );
  draw();
}

// ---------- One recipe or technique ----------

async function renderRecipe(root, id) {
  const r = await db.get('recipes', id);
  if (!r) { mount(root, pageHeader('Fann ikkje oppskrifta', null, { href: '#/recipes', label: 'Oppskrifter' })); return; }
  pushRecent(r.id);
  const [beads, cal, notes, settings, allRecipes, att] = await Promise.all([db.all('beads'), calibration(), db.all('notes'), getSettings(), db.all('recipes'), attachmentFor(r.id)]);
  const technique = isTechnique(r);
  const myNotes = notes.filter((n) => n.recipeId === r.id);
  const recipeNote = myNotes.find((n) => !n.componentId);
  const materials = materialsOf(r);
  const comps = componentsOf(r);
  const structured = !!r.components?.length || !!r.parts?.length;
  const techById = new Map(allRecipes.filter(isTechnique).map((t) => [t.id, t]));
  const rerender = () => renderRecipe(root, id);

  const start = async () => {
    const pid = await projectFromRecipe(r);
    if (pid) location.hash = comps.length ? `#/arbeid/${pid}` : `#/plan/${pid}`;
  };

  // Bouquets: totals summed from the flowers.
  let totals = null;
  if (r.parts?.length) {
    const snap = await snapshotFor(r);
    const total = snap.materials.reduce((a, m) => a + (m.gramsPerUnit || 0), 0);
    if (snap.materials.length) {
      totals = h('details', { class: 'totals' },
        h('summary', {}, `Perler i alt (ca. ${num(total, 0)} g)`),
        h('ul', { class: 'plain' }, snap.materials.sort((a, b) => b.gramsPerUnit - a.gramsPerUnit)
          .map((m) => h('li', {}, `${m.label}: ${num(m.gramsPerUnit)} g · ≈ ${fmtLen(m.gramsPerUnit * cal.cmPerGram)}`))));
    }
  }

  // Readiness for one piece (a hint, never a gate).
  let readyLine = null;
  const lib = technique ? null : await libraryContext();
  if (!technique && lib.beads.length && (materials.length || r.supplyNeeds?.length || r.parts?.length)) {
    const rd = await recipeReadiness(r, lib, await db.all('projects'));
    if (rd.state !== 'none') {
      const { short, check } = readinessLists(rd);
      readyLine = h('p', { class: `ready-line ${READY[rd.state][1]}` }, h('strong', {}, READY[rd.state][0]),
        short.length ? ` – manglar ${short.map((x) => x.label).join(', ')}` : check.length ? ` – sjekk ${check.slice(0, 3).map((x) => x.label).join(', ')}${check.length > 3 ? ' …' : ''}` : '',
        h('span', { class: 'muted' }, ' (for eitt stk.)'));
    }
  }

  const fact = (label, value) => (value ? h('div', { class: 'fact' }, h('dt', {}, label), h('dd', {}, value)) : null);
  const materialChips = materials.length ? h('div', { class: 'chips' }, materials.map((m) => {
    const b = beadFor(null, m, beads);
    return h('span', { class: 'chip', title: b ? `${b.name} ${b.location || ''}` : 'ikkje registrert' },
      h('span', { class: 'swatch', style: swatchStyle(b?.color) }),
      `${m.label}${m.gramsPerUnit ? ` ${num(m.gramsPerUnit)} g` : ''}${b?.location ? ` · ${b.location}` : ''}`);
  })) : (r.beads || null);
  const supplies = r.supplyNeeds?.length ? r.supplyNeeds.map((n) => n.label).join(' · ') : r.materialsText;

  // Personal notes: stored apart from the recipe, so updated patterns never overwrite them.
  const noteBox = h('textarea', { rows: 3, placeholder: technique ? 'Det du har lært: knep, feil å unngå, kva som fungerer for deg …' : 'Det du vil hugse neste gong: endringar, fargar som fungerte …' }, recipeNote?.text || '');
  const noteStatus = h('span', { class: 'muted small', role: 'status' });
  const saveNote = async () => {
    const text = noteBox.value.trim();
    const nid = `n-${r.id}`;
    if (text) await db.put('notes', { id: nid, recipeId: r.id, componentId: '', text, updatedAt: Date.now() });
    else if (recipeNote) await db.del('notes', nid);
    noteStatus.textContent = 'Lagra.';
  };

  // Reading position: the component she opened last is opened again.
  const lastPos = settings.readPos[r.id];
  const resume = comps.find((c) => c.id === lastPos) || null;
  const compEls = new Map();
  const techLinks = (c) => {
    const ts = (c.techniques || []).map((t) => techById.get(t)).filter(Boolean);
    return ts.length ? h('p', { class: 'small tech-links' }, 'Teknikk: ', ts.map((t, i) => [i ? ', ' : '', h('a', { href: recipeHref(t) }, t.name)])) : null;
  };
  const pdfPageBtn = (pages) => (att?.blob && firstPage(pages)
    ? h('button', { class: 'link small', onclick: () => openPdf(att, firstPage(pages)) }, `Mønsteret s. ${pages} ›`)
    : h('p', { class: 'muted small' }, `Mønsteret s. ${pages}`));
  const compDetails = (c) => {
    const el = h('details', { class: 'component', open: c === resume },
      h('summary', {}, h('strong', {}, c.name), c.qtyPerUnit > 1 ? ` × ${c.qtyPerUnit}` : '', c.warning ? h('span', { class: 'warn-dot', title: 'Må kontrollerast' }, ' !') : null),
      c.recipeId ? h('a', { class: 'recipe-link small', href: `#/recipes/${c.recipeId}` }, 'Opne oppskrifta ›') : null,
      c.facts?.length ? h('ul', { class: 'facts-list' }, c.facts.map((f) => h('li', {}, f))) : null,
      c.warning ? h('p', { class: 'warning small' }, c.warning) : null,
      c.instructions ? richText(c.instructions) : null,
      techLinks(c),
      myNotes.filter((n) => n.componentId === c.id).map((n) => h('p', { class: 'my-note small' }, h('strong', {}, 'Notatet mitt: '), n.text)),
      c.pages ? pdfPageBtn(c.pages) : null);
    el.addEventListener('toggle', () => { if (el.open) setReadPos(r.id, c.id); });
    compEls.set(c.id, el);
    return el;
  };
  const toStart = () => {
    for (const el of compEls.values()) el.open = false;
    setReadPos(r.id, null);
    resumeNote?.remove();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  const resumeNote = resume ? h('p', { class: 'notice small resume' }, `Du var sist på «${resume.name}». `, h('button', { class: 'link', onclick: toStart }, '↑ Til start')) : null;

  // Original pattern (PDF), kept on the phone only.
  const pdfIn = h('input', { type: 'file', accept: 'application/pdf,.pdf', class: 'hidden' });
  pdfIn.addEventListener('change', async () => {
    const f = pdfIn.files[0];
    pdfIn.value = '';
    if (!f) return;
    try {
      const siblings = allRecipes.filter((x) => x.id !== r.id && !x.parts?.length && x.kind !== 'technique' &&
        ((r.sourceFile && x.sourceFile === r.sourceFile) || (!r.sourceFile && r.collection && x.collection === r.collection && !x.reference)));
      let ids = [r.id];
      if (siblings.length && await confirmDialog(`Bruke same PDF òg for ${siblings.length} andre oppskrifter frå same kjelde?\n\n${siblings.map((x) => x.name).join(', ')}`, { ok: 'Ja, bruk han', cancel: 'Berre denne' })) ids = ids.concat(siblings.map((x) => x.id));
      await attachPdf(f, ids);
      rerender();
    } catch (e) { await alertDialog('PDF-en vart ikkje lagd ved: ' + errText(e)); }
  });
  const pdfSection = technique && !att ? null : h('section', { class: 'pattern-pdf' },
    h('h2', {}, 'Originalmønster'),
    att?.blob ? [
      h('p', { class: 'small' }, `${att.name} · ${mb(att.size)}`),
      h('div', { class: 'row' },
        h('button', { onclick: () => openPdf(att) }, 'Opne PDF'),
        canSharePdf() ? h('button', { onclick: () => sharePdf(att) }, 'Send til Mac-en eller annan app') : null,
        h('button', { class: 'link', onclick: async () => { if (await confirmDialog('Fjerne PDF-en frå denne oppskrifta?', { ok: 'Fjern', cancel: 'Behald', danger: true })) { await detach(r.id); rerender(); } } }, 'Fjern')),
      h('p', { class: 'muted small' }, 'Ligg berre på denne telefonen. Blir brukt av: ', `${att.recipeIds.length} oppskrift${att.recipeIds.length > 1 ? 'er' : ''}.`),
    ] : att ? [
      h('p', { class: 'small' }, `«${att.name}» er ikkje på denne telefonen (tryggleikskopien var utan PDF-ar).`),
      h('button', { onclick: () => pdfIn.click() }, 'Legg til PDF-en att'),
    ] : [
      h('p', { class: 'muted small' }, 'Legg ved den originale PDF-en for å ha teikningar og bilete for handa. Den blir lagra berre på telefonen.'),
      h('button', { onclick: () => pdfIn.click() }, 'Legg ved PDF …'),
    ],
    pdfIn);

  // Technique pages: where they are used, derived from the recipes' components.
  const usedIn = technique ? allRecipes.filter((x) => (x.components || []).some((c) => (c.techniques || []).includes(r.id))) : [];
  const fav = settings.favorites.includes(r.id);
  const favBtn = technique ? null : h('button', { class: `link fav ${fav ? 'on' : ''}`, 'aria-pressed': String(fav), onclick: async () => { await toggleFavorite(r.id); rerender(); } }, fav ? '★ Favoritt' : '☆ Favoritt');

  const video = safeUrl(r.video);
  const player = video ? videoPlayer(video, `${r.name || 'Oppskrift'} – video`) : null;
  mount(root,
    h('div', { class: 'work-top' }, h('a', { class: 'back', href: '#/recipes' }, '‹ Oppskrifter'), h('span', {}, favBtn, textSizeButton(settings.textSize))),
    h('article', { class: 'post recipe-detail' },
      r.photoId ? h('div', { class: 'plate post-mount recipe-mount' }, mountedPhoto({ photoId: r.photoId, title: r.name }, true, 'post-photo')) : null,
      h('p', { class: 'eyebrow' }, technique ? 'Teknikkheftet' : (r.collection || '')),
      h('h1', {}, r.name || 'Utan namn'),
      technique && r.placeholder && !r.steps ? h('p', { class: 'notice' }, 'Ikkje skriven enno. Skriv inn sjølv med «Rediger», eller importer ein oppskriftspakke med teknikkane. Notata dine under blir verande uansett.') : null,
      (r.warnings || []).map((w) => h('p', { class: 'warning' }, h('strong', {}, 'Må kontrollerast: '), w)),
      technique ? null : h('dl', { class: 'facts' },
        fact('Nivå', RECIPE_LEVELS[r.level] !== '–' ? RECIPE_LEVELS[r.level] : null),
        fact('Teknikk', r.technique),
        fact(perUnit(r.yields), materialChips),
        fact('Utstyr', supplies)),
      readyLine,
      totals,
      technique ? null : h('div', { class: 'recipe-actions main' },
        h('button', { class: 'primary', onclick: start }, 'Byrj å lage')),
      // One obvious next step; the helpers beside it; the rarely used choices as quiet links.
      (materials.length && !technique) || (video && !player) ? h('div', { class: 'recipe-actions' },
        materials.length && !technique ? h('a', { class: 'button', href: `#/beads/finn/r-${r.id}` }, 'Finn perlene') : null,
        video && !player ? h('a', { class: 'button video', href: video, target: '_blank', rel: 'noopener noreferrer' }, '▶ Sjå videoen') : null,
        video && !player ? h('button', { class: 'video-mac', onclick: () => shareLink(video, `${r.name} – video`) }, 'Send videoen til Mac-en') : null) : null,
      // Plays here once tapped; «Opne» is for videos whose owner doesn't allow playing on other sites.
      player ? [player, h('p', { class: 'video-open small' },
        h('button', { class: 'link', onclick: () => shareLink(video, `${r.name} – video`) }, 'Send videoen til Mac-en'),
        h('span', { class: 'muted', 'aria-hidden': 'true' }, ' · '),
        h('a', { href: video, target: '_blank', rel: 'noopener noreferrer' }, 'Opne i nettlesaren'))] : null,
      technique ? null : h('p', { class: 'recipe-more small' },
        h('button', { class: 'link', onclick: async () => { const iid = await inspirationFromRecipe(r); if (iid) location.hash = `#/plan/inspirasjon/${iid}`; } }, 'Lagre til inspirasjon'),
        comps.length ? [h('span', { class: 'muted', 'aria-hidden': 'true' }, ' · '), h('a', { href: `#/arbeid/r-${r.id}` }, 'Prøv i arbeidsmodus utan prosjekt')] : null),
      resumeNote,

      structured
        ? h('section', { class: 'components' },
            h('h2', {}, r.parts?.length ? 'Blomar i buketten' : 'Delar'),
            comps.map(compDetails),
            r.parts?.length && r.steps ? richText(r.steps) : null)
        : (r.steps ? h('section', { class: 'components' }, richText(r.steps)) : null),

      usedIn.length ? h('p', { class: 'small' }, 'Blir brukt i: ', usedIn.map((x, i) => [i ? ', ' : '', h('a', { href: recipeHref(x) }, x.name)])) : null,

      h('section', { class: 'my-notes' },
        h('h2', {}, 'Mine notat'),
        noteBox,
        h('div', { class: 'row' }, h('button', { onclick: saveNote }, 'Lagre notat'), noteStatus)),

      pdfSection,
      r.source ? h('p', { class: 'muted small source' }, 'Kilde: ', r.source) : null,
      r.origin && r.origin.bundleId !== 'atelier' ? h('p', { class: 'muted small' }, `Frå oppskriftspakke, versjon ${r.revision || 1}${r.editedByUser ? ' – endra av deg (oppdateringar blir hoppa over)' : ''}.`) : null,
      h('a', { class: 'button', href: `#/recipes/${r.id}/rediger` }, technique ? 'Rediger teknikken' : 'Rediger oppskrifta')),
  );
  if (resume) setTimeout(() => compEls.get(resume.id)?.scrollIntoView({ block: 'start' }), 60);
}
