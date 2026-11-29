// «Herbarium»: the journal as a printable botanical collection (A4). Printed by
// the browser itself (Skriv ut → Lagre som PDF), or saved as one self-contained
// HTML file that opens anywhere without the app.
import { h, mount, fmtDate, download } from '../ui.js';
import { db, getAtelier } from '../db.js';
import { photoURL } from '../photos.js';
import { sortedEntries, plateNo, firstPhoto } from './journal.js';
import { DEDICATION, DEDICATIONS } from '../dedication.js';
import { motif, yarnBall, bandStyle } from '../motifs.js';

const esc = (s = '') => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const longDate = (iso) => (iso ? new Date(iso + 'T12:00:00').toLocaleDateString(['nn-NO', 'nb-NO'], { day: 'numeric', month: 'long', year: 'numeric' }) : '');

// A neutral sprig for the cover (fixed colours, so it also works in the saved file).
const SPRIG = `<svg class="sprig" viewBox="0 0 120 160" aria-hidden="true"><g fill="none" stroke="#7A5C3A" stroke-width="1.3">
<path d="M60 156 C60 118 58 80 62 30"/>
<path d="M60 128 C46 122 38 112 36 100 C48 104 56 114 60 128Z" fill="#E8E1C9"/>
<path d="M60 128 C74 122 82 112 84 100 C72 104 64 114 60 128Z" fill="#E8E1C9"/>
<path d="M60 98 C47 92 40 82 39 71 C50 75 57 85 60 98Z" fill="#E8E1C9"/>
<path d="M61 98 C74 92 81 82 82 71 C71 75 64 85 61 98Z" fill="#E8E1C9"/>
<path d="M61 68 C50 62 45 54 45 45 C54 49 59 57 61 68Z" fill="#E8E1C9"/>
<path d="M62 68 C73 62 78 54 78 45 C69 49 64 57 62 68Z" fill="#E8E1C9"/>
<circle cx="62" cy="24" r="6" fill="#C9A9A0"/></g></svg>`;

const BOOK_CSS = `
.book { --ink:#2B2A26; --muted:#5A4C3A; --sepia:#7A5C3A; --line:#C9B793; --paper:#F6F0E1; --card:#FFFDF6;
  font-family: "Courier Prime", "Courier New", monospace; color: var(--ink); }
.book .page { width:210mm; height:297mm; box-sizing:border-box; padding:16mm 18mm 14mm; background:var(--paper);
  position:relative; overflow:hidden; display:flex; flex-direction:column; break-after:page; page-break-after:always; }
.book .page:last-child { break-after:auto; page-break-after:auto; }
.book .serif { font-family: "IM Fell English", Georgia, serif; }
.book .running { display:flex; justify-content:space-between; font-size:8pt; letter-spacing:.14em; color:var(--muted);
  border-bottom:.3mm solid var(--line); padding-bottom:2mm; margin-bottom:8mm; }
.book .mount { background:var(--card); padding:6mm; box-shadow:0 .4mm 1.2mm rgba(80,60,30,.18); position:relative;
  align-self:center; max-width:100%; display:flex; justify-content:center; }
.book .mount img { display:block; max-width:100%; max-height:var(--ph,165mm); width:auto; height:auto; }
.book .corner { position:absolute; width:0; height:0; }
.book .c1 { left:3mm; top:3mm; border-top:5mm solid var(--sepia); border-right:5mm solid transparent; }
.book .c2 { right:3mm; top:3mm; border-top:5mm solid var(--sepia); border-left:5mm solid transparent; }
.book .c3 { left:3mm; bottom:3mm; border-bottom:5mm solid var(--sepia); border-right:5mm solid transparent; }
.book .c4 { right:3mm; bottom:3mm; border-bottom:5mm solid var(--sepia); border-left:5mm solid transparent; }
.book .extra { display:flex; gap:4mm; justify-content:center; margin-top:4mm; }
.book .extra img { height:28mm; width:auto; border:2mm solid var(--card); box-shadow:0 .3mm 1mm rgba(80,60,30,.18); }
.book .label { align-self:flex-end; margin-top:8mm; background:var(--card); border:.3mm solid var(--line); padding:3mm 4mm;
  min-width:88mm; max-width:120mm; transform:rotate(-.8deg); }
.book .label .head span { white-space:nowrap; }
.book .label .head { display:flex; justify-content:space-between; gap:4mm; font-size:8.5pt; border-bottom:.3mm solid var(--line); padding-bottom:1mm; margin-bottom:1.5mm; }
.book .label .name { font-family:"IM Fell English", Georgia, serif; font-style:italic; font-size:19pt; line-height:1.1; }
.book .label .sub { font-size:8pt; color:var(--muted); margin-top:1mm; }
.book .notes { font-family:"IM Fell English", Georgia, serif; font-size:11.5pt; line-height:1.45; margin-top:7mm; white-space:pre-wrap; overflow:hidden; }
.book .text-only .label { align-self:flex-start; margin-top:20mm; transform:none; }
.book .foot { margin-top:auto; padding-top:4mm; font-size:7.5pt; color:var(--muted); letter-spacing:.12em; text-align:center; }
.book .cover { justify-content:center; align-items:center; text-align:center; }
.book .cover .kicker { font-size:9pt; letter-spacing:.3em; color:var(--muted); }
.book .cover h1 { font-family:"IM Fell English", Georgia, serif; font-style:italic; font-weight:400; font-size:44pt; margin:6mm 0 2mm; }
.book .cover .subtitle { font-family:"IM Fell English", Georgia, serif; font-size:18pt; color:#4E5B3D; }
.book .cover .rule { width:70mm; border-top:.3mm solid var(--sepia); margin:8mm auto; }
.book .cover .sprig { width:42mm; height:auto; margin:6mm auto; display:block; }
.book .cover .range { font-size:10pt; }
.book .toc h2, .book .exlibris h2 { font-family:"IM Fell English", Georgia, serif; font-weight:400; font-size:22pt; margin:0 0 6mm; }
.book .toc table { width:100%; border-collapse:collapse; font-size:9.5pt; }
.book .toc td { padding:1.6mm 0; border-bottom:.2mm dotted var(--line); vertical-align:top; }
.book .toc td.no { width:16mm; } .book .toc td.date { width:36mm; text-align:right; }
.book .toc td.name { font-family:"IM Fell English", Georgia, serif; font-size:11.5pt; }
.book .exlibris { justify-content:center; align-items:center; }
.book .plate-ex { border:.4mm solid var(--sepia); outline:.2mm solid var(--sepia); outline-offset:1.6mm; padding:12mm 14mm; text-align:center; max-width:120mm; background:var(--card); }
.book .plate-ex .h { font-size:9pt; letter-spacing:.35em; }
.book .plate-ex .t { font-family:"IM Fell English", Georgia, serif; font-style:italic; font-size:22pt; margin:4mm 0 6mm; }
.book .plate-ex .l { font-family:"IM Fell English", Georgia, serif; font-size:13pt; margin:1mm 0; }
.book .plate-ex .s { font-size:9pt; margin-top:6mm; letter-spacing:.12em; }
@page { size: A4; margin: 0; }
@media print { html, body { background:#F6F0E1 !important; } .book .page { box-shadow:none !important; margin:0 !important; } }
`;


// ---------- Strikkeboka: the knitting room's journal as a cabin book («hyttebok») ----------
// Linen-coloured pages, photos held by strips of tape, notes on ruled lines, Selbu rose and
// knitted border bands. Same page size and print logic as the herbarium.
const KNIT_CSS = `
.book.knit { --ink:#2E2723; --muted:#6B5A4B; --red:#893E36; --line:#D6C7AE; --paper:#F3ECDD; --card:#FFFCF4; --tape:rgba(214,196,160,.78);
  font-family: "Alegreya Sans", "Helvetica Neue", Arial, sans-serif; }
.book.knit .page { background:var(--paper); padding:14mm 17mm 12mm; }
.book.knit .serif, .book.knit h1, .book.knit h2 { font-family:"Alegreya", Georgia, serif; }
.book.knit .band { height:5mm; background-size:auto 5mm; background-repeat:repeat-x; margin:0 -3mm; }
.book.knit .running { border-bottom:none; margin-bottom:4mm; color:var(--muted); font-size:8pt; letter-spacing:.18em; }
.book.knit .snap { align-self:center; background:var(--card); padding:4mm 4mm 9mm; box-shadow:0 .5mm 1.6mm rgba(60,40,20,.2);
  position:relative; transform:rotate(-1deg); max-width:100%; margin-top:6mm; }
.book.knit .snap img { display:block; max-width:100%; max-height:var(--ph,160mm); width:auto; height:auto; }
.book.knit .tape { position:absolute; width:30mm; height:8mm; background:var(--tape); top:-4mm; }
.book.knit .tape.l { left:-6mm; transform:rotate(-28deg); } .book.knit .tape.r { right:-6mm; transform:rotate(26deg); }
.book.knit .extra { margin-top:6mm; } .book.knit .extra img { border:2mm solid var(--card); transform:rotate(1.2deg); }
.book.knit .entry-head { margin-top:8mm; display:flex; align-items:baseline; gap:4mm; border-bottom:.3mm solid var(--red); padding-bottom:1.5mm; }
.book.knit .entry-head .no { font-family:"Alegreya SC", Georgia, serif; color:var(--red); font-size:11pt; letter-spacing:.08em; }
.book.knit .entry-head .name { font-family:"Alegreya", Georgia, serif; font-style:italic; font-size:21pt; line-height:1.1; flex:1; }
.book.knit .entry-head .date { font-size:9pt; color:var(--muted); white-space:nowrap; }
.book.knit .sub { font-size:9pt; color:var(--muted); margin:2mm 0 0; }
.book.knit .notes { font-family:"Alegreya", Georgia, serif; font-size:12pt; line-height:8mm; margin-top:3mm; white-space:pre-wrap; overflow:hidden;
  background-image:repeating-linear-gradient(to bottom, transparent 0 7.7mm, var(--line) 7.7mm 8mm); padding-top:.6mm; }
.book.knit .text-only .notes { min-height:120mm; }
.book.knit .foot { color:var(--red); }
.book.knit .cover { justify-content:center; align-items:center; text-align:center; }
.book.knit .cover .kicker { font-family:"Alegreya SC", Georgia, serif; letter-spacing:.3em; color:var(--muted); font-size:10pt; }
.book.knit .cover h1 { font-style:normal; font-weight:700; font-size:40pt; margin:6mm 0 2mm; color:var(--ink); }
.book.knit .cover .subtitle { font-family:"Alegreya", Georgia, serif; font-style:italic; font-size:17pt; color:var(--red); }
.book.knit .cover .motif { color:var(--red); width:52mm; height:auto; margin:10mm auto; display:block; }
.book.knit .cover .band { width:150mm; margin:0 auto; }
.book.knit .cover .range { font-size:10pt; margin-top:8mm; }
.book.knit .toc h2, .book.knit .exlibris h2 { font-weight:400; font-size:22pt; }
.book.knit .toc td { border-bottom:.2mm solid var(--line); } .book.knit .toc td.name { font-family:"Alegreya", Georgia, serif; font-style:italic; }
.book.knit .toc td.no { font-family:"Alegreya SC", Georgia, serif; color:var(--red); }
.book.knit .plate-ex { border:.5mm solid var(--red); outline:.25mm solid var(--red); outline-offset:1.8mm; background:var(--card); padding:12mm 14mm; text-align:center; max-width:125mm; }
.book.knit .plate-ex .h { font-family:"Alegreya SC", Georgia, serif; letter-spacing:.3em; font-size:9pt; }
.book.knit .plate-ex .t { font-family:"Alegreya", Georgia, serif; font-weight:700; font-size:22pt; margin:3mm 0 5mm; }
.book.knit .plate-ex .l { font-family:"Alegreya", Georgia, serif; font-style:italic; font-size:13.5pt; }
.book.knit .plate-ex .s { font-family:"Alegreya SC", Georgia, serif; letter-spacing:.12em; margin-top:5mm; }
.book.knit .plate-ex .motif { color:var(--red); width:30mm; height:auto; display:block; margin:5mm auto; }
.book.knit .plate-ex .yarn { width:30mm; height:auto; display:block; margin:5mm auto 0; color:var(--ink); }
@media print { html, body { background:#F3ECDD !important; } }
`;
const svgOf = (el) => el.outerHTML;
const bandDiv = (name) => `<div class="band" style='${bandStyle(name, '#893E36', 3).replace(/height:\d+px/, '')}'></div>`;

/** What the knitting project behind an entry was: pattern, size and yarn. */
function knitSub(project, recipe) {
  if (!project) return '';
  const parts = [];
  parts.push(recipe ? `Mønster: ${esc(recipe.name)}` : project.snapshot?.recipeName ? `Mønster: ${esc(project.snapshot.recipeName)}` : `Prosjekt: ${esc(project.name)}`);
  if (project.sizeLabel) parts.push(`storleik ${esc(project.sizeLabel)}`);
  const yarns = (project.used?.yarns || []).map((y) => [y.yarn ? [y.yarn.brand, y.yarn.name].filter(Boolean).join(' ') : y.patternYarn, y.colour && [y.colour.colourName, y.colour.colourCode].filter(Boolean).join(' ')].filter(Boolean).join(', ')).filter(Boolean);
  if (yarns.length) parts.push(`garn: ${esc(yarns.join(' · '))}`);
  return `<p class="sub">${parts.join(' · ')}</p>`;
}

async function buildKnitBook(items, opts, imgSrc, recipesById, projectsById) {
  const pages = [];
  const nos = items.map((x) => x.no);
  const dates = items.map((x) => x.e.date).filter(Boolean).sort();
  const years = dates.length ? [...new Set([dates[0].slice(0, 4), dates[dates.length - 1].slice(0, 4)])].join('–') : '';
  pages.push(`<section class="page cover">${bandDiv('zigzag')}<p class="kicker" style="margin-top:14mm">STRIKKEBOKA · BAND I</p><h1>Britas strikkestugu</h1>
    <p class="subtitle">Garn, pinnar og minne</p>${svgOf(motif('rose', { cell: 4 }))}
    <p class="range">${items.length === 1 ? `Nr. ${nos[0]}` : `Nr. ${Math.min(...nos)}–${Math.max(...nos)}`}${years ? ` · ${esc(years)}` : ''}</p>
    <div style="margin-top:14mm">${bandDiv('diamond')}</div></section>`);
  if (opts.exlibris) {
    const D = DEDICATIONS.strikk;
    pages.push(`<section class="page exlibris"><div class="plate-ex"><p class="h">${esc(D.heading)}</p>${svgOf(motif('rose', { cell: 3 }))}<p class="t">${esc(D.title)}</p>
      ${D.lines.map((l) => `<p class="l">${esc(l)}</p>`).join('')}${svgOf(yarnBall({ size: 110, className: 'yarn' }))}${D.signature ? `<p class="s">${esc(D.signature)}</p>` : ''}</div></section>`);
  }
  if (opts.toc) {
    const per = 30;
    for (let i = 0; i < items.length; i += per) {
      const rows = items.slice(i, i + per).map((x) => `<tr><td class="no">Nr. ${x.no}</td><td class="name">${esc(x.e.title || 'Utan tittel')}</td><td class="date">${esc(longDate(x.e.date))}</td></tr>`).join('');
      pages.push(`<section class="page toc">${i === 0 ? '<h2>Innhald</h2>' : ''}<table>${rows}</table></section>`);
    }
  }
  for (const { e, no } of items) {
    const ids = e.photoIds || [];
    const main = ids[0] ? await imgSrc(ids[0]) : null;
    const extras = [];
    for (const pid of ids.slice(1, 4)) { const u = await imgSrc(pid); if (u) extras.push(u); }
    const project = e.projectId ? projectsById.get(e.projectId) : null;
    const recipe = project?.recipeId ? recipesById.get(project.recipeId) : null;
    const notes = opts.notes && e.text ? e.text : '';
    const ph = notes.length > 600 ? '110mm' : notes.length > 250 ? '135mm' : '160mm';
    pages.push(`<section class="page plate${main ? '' : ' text-only'}" style="--ph:${ph}">
      <div class="running"><span>STRIKKEBOKA · BRITAS STRIKKESTUGU</span><span>NR. ${no}</span></div>
      ${main ? `<div class="snap"><span class="tape l"></span><span class="tape r"></span><img src="${main}" alt=""></div>` : ''}
      ${extras.length ? `<div class="extra">${extras.map((u) => `<img src="${u}" alt="">`).join('')}</div>` : ''}
      <div class="entry-head"><span class="no">Nr. ${no}</span><span class="name">${esc(e.title || 'Utan tittel')}</span><span class="date">${esc(longDate(e.date))}</span></div>
      ${opts.recipe ? knitSub(project, recipe) : ''}
      ${notes ? `<div class="notes">${esc(notes)}</div>` : ''}
      <div class="foot">${bandDiv('zigzag')}</div></section>`);
  }
  return `<div class="book knit">${pages.join('\n')}</div>`;
}

/** Build the book as HTML. imgSrc(photoId) resolves to a URL (blob: in the app, data: in the file). */
async function buildBook(items, opts, imgSrc, recipesById, projectsById) {
  const pages = [];
  const nos = items.map((x) => x.no);
  const dates = items.map((x) => x.e.date).filter(Boolean).sort();
  const years = dates.length ? [...new Set([dates[0].slice(0, 4), dates[dates.length - 1].slice(0, 4)])].join('–') : '';
  pages.push(`<section class="page cover"><p class="kicker">HERBARIUM · SAMLING I</p><h1>L'atelier de Bia</h1>
    <p class="subtitle">Fleurs de perles</p><div class="rule"></div>${SPRIG}
    <p class="range">${items.length === 1 ? `Plansje ${nos[0]}` : `Plansjer ${Math.min(...nos)}–${Math.max(...nos)}`}${years ? ` · ${esc(years)}` : ''}</p></section>`);
  if (opts.exlibris) {
    const D = DEDICATION;
    pages.push(`<section class="page exlibris"><div class="plate-ex"><p class="h">${esc(D.heading)}</p><p class="t">${esc(D.title)}</p>
      ${D.lines.map((l) => `<p class="l">${esc(l)}</p>`).join('')}<p class="s">${esc(D.signature)}</p></div></section>`);
  }
  if (opts.toc) {
    const per = 30;
    for (let i = 0; i < items.length; i += per) {
      const rows = items.slice(i, i + per).map((x) => `<tr><td class="no">Pl. ${x.no}</td><td class="name">${esc(x.e.title || 'Utan tittel')}</td><td class="date">${esc(longDate(x.e.date))}</td></tr>`).join('');
      pages.push(`<section class="page toc">${i === 0 ? '<h2>Innhald</h2>' : ''}<table>${rows}</table></section>`);
    }
  }
  for (const { e, no } of items) {
    const ids = e.photoIds || [];
    const main = ids[0] ? await imgSrc(ids[0]) : null;
    const extras = [];
    for (const pid of ids.slice(1, 4)) { const u = await imgSrc(pid); if (u) extras.push(u); }
    const project = e.projectId ? projectsById.get(e.projectId) : null;
    const recipe = project?.recipeId ? recipesById.get(project.recipeId) : null;
    const sub = opts.recipe && (recipe || project) ? `<p class="sub">${recipe ? `Oppskrift: ${esc(recipe.name)}${recipe.collection ? ` · ${esc(recipe.collection)}` : ''}` : `Prosjekt: ${esc(project.name)}`}</p>` : '';
    const notes = opts.notes && e.text ? e.text : '';
    const ph = notes.length > 700 ? '120mm' : notes.length > 300 ? '145mm' : '165mm';
    pages.push(`<section class="page plate${main ? '' : ' text-only'}" style="--ph:${ph}">
      <div class="running"><span>HERBARIUM · L'ATELIER DE BIA</span><span>PL. ${no}</span></div>
      ${main ? `<div class="mount"><span class="corner c1"></span><span class="corner c2"></span><span class="corner c3"></span><span class="corner c4"></span><img src="${main}" alt=""></div>` : ''}
      ${extras.length ? `<div class="extra">${extras.map((u) => `<img src="${u}" alt="">`).join('')}</div>` : ''}
      <div class="label"><div class="head"><span>Pl. ${no}</span><span>${esc(longDate(e.date))}</span></div>
        <div class="name">${esc(e.title || 'Utan tittel')}</div>${sub}</div>
      ${notes ? `<div class="notes">${esc(notes)}</div>` : ''}
      <p class="foot">FLEURS DE PERLES</p></section>`);
  }
  return `<div class="book">${pages.join('\n')}</div>`;
}

const blobToDataUrl = (blob) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(blob); });

async function fontFaces() {
  const files = [
    ['IM Fell English', 'normal', 400, 'fonts/im-fell-english-latin-400-normal.woff2'],
    ['IM Fell English', 'italic', 400, 'fonts/im-fell-english-latin-400-italic.woff2'],
    ['Courier Prime', 'normal', 400, 'fonts/courier-prime-latin-400-normal.woff2'],
    ['Alegreya', 'normal', 400, 'fonts/alegreya-latin-400-normal.woff2'],
    ['Alegreya', 'italic', 400, 'fonts/alegreya-latin-400-italic.woff2'],
    ['Alegreya', 'normal', 700, 'fonts/alegreya-latin-700-normal.woff2'],
    ['Alegreya Sans', 'normal', 400, 'fonts/alegreya-sans-latin-400-normal.woff2'],
    ['Alegreya SC', 'normal', 400, 'fonts/alegreya-sc-latin-400-normal.woff2'],
  ].filter(([fam]) => (knitRoom() ? !/Fell|Courier/.test(fam) : /Fell|Courier/.test(fam)));
  let css = '';
  for (const [fam, style, weight, url] of files) {
    try {
      const data = await blobToDataUrl(await (await fetch(url)).blob());
      css += `@font-face{font-family:"${fam}";font-style:${style};font-weight:${weight};src:url(${data}) format("woff2");}\n`;
    } catch { /* fall back to system fonts */ }
  }
  return css;
}

/** Entries chosen in the form, oldest first, with their plate numbers from the whole journal. */
function selectEntries(all, f) {
  const numbered = all.map((e, i) => ({ e, no: plateNo(i, all.length) }));
  let picked = numbered;
  if (f.scope === 'year') picked = numbered.filter((x) => (x.e.date || '').startsWith(f.year));
  else if (f.scope === 'range') picked = numbered.filter((x) => (!f.from || x.e.date >= f.from) && (!f.to || x.e.date <= f.to));
  else if (f.scope === 'pick') picked = numbered.filter((x) => f.picked.has(x.e.id));
  return picked.sort((a, b) => a.no - b.no);
}

const knitRoom = () => getAtelier() === 'strikk';
const build = (...a) => (knitRoom() ? buildKnitBook(...a) : buildBook(...a));

export async function render(root) {
  const knit = knitRoom();
  const [all, recipes, projects] = await Promise.all([sortedEntries(), db.all('recipes'), db.all('projects')]);
  const recipesById = new Map(recipes.map((r) => [r.id, r]));
  const projectsById = new Map(projects.map((p) => [p.id, p]));
  const years = [...new Set(all.map((e) => (e.date || '').slice(0, 4)).filter(Boolean))].sort().reverse();
  const f = { scope: 'all', year: years[0] || '', from: '', to: '', picked: new Set(), toc: true, notes: true, exlibris: true, recipe: false };
  const status = h('p', { class: 'muted small', role: 'status' });

  const radio = (value, label, extra = null) => h('label', { class: 'check-field' },
    h('input', { type: 'radio', name: 'scope', value, checked: f.scope === value, onchange: () => { f.scope = value; drawPick(); } }), h('span', {}, label), extra);
  const check = (key, label) => h('label', { class: 'check-field' }, h('input', { type: 'checkbox', checked: f[key], onchange: (e) => { f[key] = e.target.checked; } }), h('span', {}, label));
  const yearSel = years.length > 1 ? h('select', { onchange: (e) => { f.year = e.target.value; } }, years.map((y) => h('option', { value: y }, y))) : null;
  const from = h('input', { type: 'date', onchange: (e) => { f.from = e.target.value; } });
  const to = h('input', { type: 'date', onchange: (e) => { f.to = e.target.value; } });
  const pickList = h('div', { class: 'pick-list' });
  function drawPick() {
    mount(pickList, f.scope !== 'pick' ? null : all.map((e, i) => h('label', { class: 'check-field' },
      h('input', { type: 'checkbox', checked: f.picked.has(e.id), onchange: (ev) => { if (ev.target.checked) f.picked.add(e.id); else f.picked.delete(e.id); } }),
      h('span', {}, `${knit ? 'Nr.' : 'Pl.'} ${plateNo(i, all.length)} · ${e.title || 'Utan tittel'} · ${fmtDate(e.date)}`))));
  }

  async function preview() {
    const items = selectEntries(all, f);
    if (!items.length) { status.textContent = 'Ingen innlegg vald.'; return; }
    status.textContent = 'Lagar førehandsvising …';
    const html = await build(items, f, (id) => photoURL(id), recipesById, projectsById);
    status.textContent = '';
    showPreview(html, items.length);
  }

  async function saveFile() {
    const items = selectEntries(all, f);
    if (!items.length) { status.textContent = 'Ingen innlegg vald.'; return; }
    status.textContent = 'Lagar fila …';
    const photos = new Map((await db.all('photos')).map((p) => [p.id, p.blob]));
    const html = await build(items, f, async (id) => (photos.get(id) ? blobToDataUrl(photos.get(id)) : null), recipesById, projectsById);
    const doc = `<!DOCTYPE html><html lang="nn"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${knit ? 'Britas strikkestugu – strikkeboka' : "L'atelier de Bia – herbarium"}</title><style>${await fontFaces()}${BOOK_CSS}${KNIT_CSS}
body{margin:0;background:#D9D0BC;} @media screen { .book .page { margin:8mm auto; box-shadow:0 1mm 4mm rgba(0,0,0,.2); } }</style></head>
<body>${html}</body></html>`;
    download(new Blob([doc], { type: 'text/html' }), `${knit ? 'strikkeboka' : 'herbarium'}-${new Date().toISOString().slice(0, 10)}.html`);
    status.textContent = 'Fila er lagra. Den kan opnast i kva som helst nettlesar og skrivast ut derifrå.';
  }

  mount(root,
    h('a', { class: 'back', href: '#/journal' }, '‹ Dagbok'),
    h('h1', {}, knit ? 'Strikkeboka' : 'Herbarium'),
    h('p', { class: 'muted' }, knit ? 'Dagboka som ei hyttebok i A4 – til å skrive ut, lagre som PDF eller ta vare på.' : 'Dagboka som ei samling plansjer i A4 – til å skrive ut, lagre som PDF eller ta vare på.'),
    all.length ? h('section', { class: 'card herb-form' },
      h('h2', {}, 'Kva skal vere med?'),
      radio('all', `Heile dagboka (${all.length})`),
      years.length ? radio('year', years.length > 1 ? 'Eitt år:' : `Året ${years[0]}`, yearSel) : null,
      radio('range', 'Frå – til:'), h('div', { class: 'row' }, from, to),
      radio('pick', 'Vel innlegg sjølv'), pickList,
      h('h2', {}, 'Innhald'),
      check('toc', 'Innhaldsliste'), check('notes', 'Notata'), check('exlibris', 'Ex libris-side'), check('recipe', knit ? 'Mønster, storleik og garn under namnet' : 'Oppskrift eller prosjekt under namnet'),
      h('div', { class: 'row' }, h('button', { class: 'primary', onclick: preview }, 'Førehandsvis og skriv ut'), h('button', { onclick: saveFile }, 'Lagre som fil')),
      status,
      h('p', { class: 'muted small' }, 'Skriv ut: vel «Lagre som PDF» som skrivar (Android), eller trykk del-knappen i utskriftsvinduet og «Arkiver i Filer» (iPhone). Verkar ikkje utskrift, bruk «Lagre som fil» – den kan opnast i kva som helst nettlesar.'))
      : h('p', { class: 'empty' }, 'Dagboka er tom enno.'),
  );
  drawPick();
}

/** Full-screen preview of the pages with print and close buttons. */
function showPreview(html, count) {
  if (!document.getElementById('book-css')) document.head.append(h('style', { id: 'book-css' }, BOOK_CSS + KNIT_CSS));
  const book = h('div', { class: 'book-preview' });
  book.innerHTML = html; // all user text is escaped in buildBook; images are blob: URLs
  const close = () => { overlay.remove(); document.body.classList.remove('printing'); removeEventListener('resize', fit); };
  const bar = h('div', { class: 'book-bar' },
    h('span', { class: 'small' }, knitRoom() ? `${count} ${count > 1 ? 'sider' : 'side'}` : `${count} plansje${count > 1 ? 'r' : ''}`),
    h('span', { class: 'spacer' }),
    h('button', { class: 'primary', onclick: () => window.print() }, 'Skriv ut / PDF'),
    h('button', { onclick: close }, 'Lukk'));
  const overlay = h('div', { class: 'book-overlay' }, bar, book);
  // Scale the A4 pages to the screen width (print is always 100 %).
  const fit = () => { const pg = book.querySelector('.page'); if (pg) book.style.setProperty('--zoom', String(Math.min(1, (book.clientWidth - 16) / pg.offsetWidth))); };
  document.body.append(overlay);
  document.body.classList.add('printing');
  fit();
  addEventListener('resize', fit);
}
