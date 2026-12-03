import { h, mount, richText, formDialog, swatchStyle, toast, askNumber, shareLink, safeUrl } from '../ui.js';
import { db } from '../db.js';
import { snapshotFor, ensureSnapshot, progressOf, totalOf, beadFor, convertFact, calibration, materialsOf } from '../model.js';
import { projectFromRecipe, finishProject } from './plan.js';
import { getSettings, setReadPos } from '../store.js';
import { textSizeButton } from './recipes.js';
import { isTechnique } from '../techniques.js';
import { attachmentFor, openPdf, firstPage } from '../attachments.js';
import { editEntry } from './journal.js';

// Counters when working straight from a recipe (no project): kept while the app is open.
const sessionCounts = new Map(); // recipeId -> { counts, index }

// ---------- Screen wake lock (optional) ----------
let wakeWanted = false, wakeLock = null;
async function acquireWake() {
  try { wakeLock = await navigator.wakeLock.request('screen'); wakeLock.addEventListener?.('release', () => { wakeLock = null; }); } catch { wakeLock = null; }
}
document.addEventListener('visibilitychange', () => { if (wakeWanted && document.visibilityState === 'visible' && !wakeLock) acquireWake(); });
addEventListener('hashchange', () => {
  if (!location.hash.startsWith('#/arbeid')) { wakeWanted = false; wakeLock?.release?.(); wakeLock = null; document.body.classList.remove('working'); }
});

/** #/arbeid/<projectId> or #/arbeid/r-<recipeId> */
export async function render(root, arg) {
  const fromRecipe = arg?.startsWith('r-');
  let project = null, recipe = null, snap, qty = 1, counts, index = 0;

  if (fromRecipe) {
    recipe = await db.get('recipes', arg.slice(2));
    if (!recipe) return notFound(root);
    snap = await snapshotFor(recipe);
    const s = sessionCounts.get(recipe.id) || { counts: {}, index: null };
    sessionCounts.set(recipe.id, s);
    counts = s.counts; index = s.index;
    if (index == null) { // after a restart: the part she was reading last
      const pos = (await getSettings()).readPos[`w-${recipe.id}`];
      index = Math.max(0, (snap.components || []).findIndex((c) => c.id === pos));
    }
  } else {
    project = await db.get('projects', arg);
    if (!project) return notFound(root);
    project = await ensureSnapshot(project);
    snap = project.snapshot;
    qty = project.qty || 1;
    counts = project.counts || {};
    // Stable part id first (survives reordering), the old index as fallback.
    const byId = project.workComp ? (snap?.components || []).findIndex((c) => c.id === project.workComp) : -1;
    index = byId >= 0 ? byId : project.workIndex || 0;
    recipe = project.recipeId ? await db.get('recipes', project.recipeId) : null;
  }
  const comps = snap?.components || [];
  if (!comps.length) {
    mount(root, h('a', { class: 'back', href: backHref() }, '‹ Tilbake'), h('p', { class: 'empty' }, 'Denne oppskrifta har ingen delar å telje.'));
    return;
  }
  index = Math.min(Math.max(0, index), comps.length - 1);
  const recipeId = recipe?.id || project?.recipeId;
  const [beads, cal, allNotes, settings, allRecipes, att] = await Promise.all([db.all('beads'), calibration(), db.all('notes'), getSettings(), db.all('recipes'), recipeId ? attachmentFor(recipeId) : null]);
  const techById = new Map(allRecipes.filter(isTechnique).map((t) => [t.id, t]));
  const notes = allNotes.filter((n) => n.recipeId === recipeId);
  const materials = snap.materials?.length ? snap.materials : materialsOf(recipe);
  document.body.classList.add('working');

  function backHref() { return project ? `#/plan/${project.id}` : `#/recipes/${recipe?.id}`; }

  async function persist() {
    if (project) {
      project.counts = counts; project.workIndex = index; project.workComp = comps[index]?.id; project.updatedAt = Date.now();
      await db.put('projects', project);
    } else {
      sessionCounts.set(recipe.id, { counts, index });
    }
  }

  // Set a counter; «Angre» restores the previous value (always a valid number for that part).
  async function setCount(c, value, undoable = true) {
    const total = totalOf(c, qty);
    const prev = counts[c.id] || 0;
    const next = Math.max(0, Math.min(total, value));
    if (next === prev) return;
    const wasDone = project ? progressOf(project).allDone : false;
    counts[c.id] = next;
    await persist();
    if (project && project.status === 'active' && !wasDone && progressOf(project).allDone) {
      if (await finishProject(project)) return;
    }
    draw();
    if (undoable) toast(`${c.name}: ${next}/${total}`, 'Angre', () => { if (location.hash === here) setCount(c, prev, false); }, 4500);
  }
  // «Angre» only where a slip matters: a typed number, or a tap that completes the part.
  const bump = (c, delta) => {
    const next = (counts[c.id] || 0) + delta;
    setCount(c, next, delta > 0 && next >= totalOf(c, qty));
  };
  const addPhoto = async () => { // a diary entry (photo optional) without leaving work mode
    const r = await editEntry(project ? { projectId: project.id, title: project.name } : { title: recipe?.name || '' });
    if (r === 'saved') toast('Lagt i dagboka.');
  };
  const typeCount = async (c) => {
    const total = totalOf(c, qty);
    const n = await askNumber({ title: c.name, label: 'Ferdige', value: Math.min(counts[c.id] || 0, total), max: total, intro: 'Har du laga fleire utan å telje? Skriv inn kor mange som er ferdige.' });
    if (n != null) setCount(c, n);
  };
  const here = location.hash;
  async function go(i) {
    index = Math.min(Math.max(0, i), comps.length - 1);
    await persist();
    if (recipeId) setReadPos(`w-${recipeId}`, comps[index].id);
    draw(); window.scrollTo(0, 0);
  }

  async function addNote(c) {
    const nid = `n-${recipeId}-${c.id}`;
    const cur = notes.find((n) => n.id === nid);
    const v = await formDialog({
      title: `Notat: ${c.name}`,
      intro: 'Blir vist her og på oppskrifta neste gong du lagar den. Endrar ikkje sjølve oppskrifta.',
      fields: [{ name: 'text', label: 'Notat', type: 'textarea', rows: 4, value: cur?.text, placeholder: 't.d. To rader ekstra gav rundare kronblad' }],
      onDelete: !!cur,
    });
    if (!v) return;
    if (v === 'delete' || !v.text) { await db.del('notes', nid); notes.splice(notes.indexOf(cur), 1); }
    else {
      const rec = { id: nid, recipeId, componentId: c.id, text: v.text, updatedAt: Date.now() };
      await db.put('notes', rec);
      if (cur) Object.assign(cur, rec); else notes.push(rec);
    }
    draw();
  }

  async function toggleWake(btn) {
    wakeWanted = !wakeWanted;
    if (wakeWanted) await acquireWake(); else { await wakeLock?.release?.(); wakeLock = null; }
    btn.textContent = wakeWanted ? (wakeLock ? 'Skjermen blir halden på' : 'Skjermen kan ikkje haldast på her') : 'Hald skjermen på';
    btn.setAttribute('aria-pressed', String(wakeWanted && !!wakeLock));
  }

  function draw() {
    const c = comps[index];
    const total = totalOf(c, qty);
    const done = Math.min(counts[c.id] || 0, total);
    const complete = done >= total;
    const roleMats = c.roles?.length ? materials.filter((m) => c.roles.includes(m.role)) : [];
    const chips = (roleMats.length ? roleMats : materials).map((m) => {
      const b = beadFor(project, m, beads);
      return h('span', { class: 'chip big' }, h('span', { class: 'swatch', style: swatchStyle(b?.color) }),
        h('strong', {}, b?.location || '–'), ` ${m.label}`);
    });
    const compNotes = notes.filter((n) => n.componentId === c.id);
    const allComplete = comps.every((x) => (counts[x.id] || 0) >= totalOf(x, qty));
    const wakeBtn = h('button', { class: 'link small', 'aria-pressed': String(wakeWanted && !!wakeLock), onclick: (e) => toggleWake(e.currentTarget) },
      wakeWanted ? (wakeLock ? 'Skjermen blir halden på' : 'Skjermen kan ikkje haldast på her') : 'Hald skjermen på');

    mount(root,
      h('div', { class: 'work-top' },
        h('a', { class: 'back', href: backHref(), title: project?.name || recipe?.name || '' }, project ? '‹ Prosjektet' : '‹ Oppskrifta'),
        h('span', {}, 'wakeLock' in navigator ? wakeBtn : null, textSizeButton(settings.textSize))),
      // While her hands are busy: the video on the Mac's big screen, the counters here.
      safeUrl(recipe?.video) ? h('p', { class: 'work-video small' },
        h('a', { href: safeUrl(recipe.video), target: '_blank', rel: 'noopener noreferrer' }, '▶ Video'), ' · ',
        h('button', { class: 'link small', onclick: () => shareLink(safeUrl(recipe.video), `${recipe.name} – video`) }, 'Send til Mac-en')) : null,
      !project ? h('p', { class: 'notice small' }, 'Du jobbar rett frå oppskrifta – teljarane blir lagra berre mens appen er open. ',
        h('button', {
          class: 'link', onclick: async () => {
            const pid = await projectFromRecipe(recipe);
            if (!pid) return;
            const p = await db.get('projects', pid);
            p.counts = { ...counts }; p.workIndex = index;
            await db.put('projects', p);
            sessionCounts.delete(recipe.id);
            location.hash = `#/arbeid/${pid}`;
          },
        }, 'Lagre som prosjekt')) : null,

      h('nav', { class: 'work-nav', 'aria-label': 'Delar' },
        h('button', { class: 'nav-btn', onclick: () => go(index - 1), disabled: index === 0, 'aria-label': 'Førre del' }, '‹'),
        h('span', {}, `Del ${index + 1} av ${comps.length}`),
        h('button', { class: `nav-btn ${complete && index < comps.length - 1 ? 'ready' : ''}`, onclick: () => go(index + 1), disabled: index === comps.length - 1, 'aria-label': 'Neste del' }, '›')),

      h('section', { class: `work-card ${complete ? 'complete' : ''}` },
        h('h1', {}, c.name),
        h('div', { class: 'big-counter' },
          h('button', { class: 'step big', 'aria-label': `Én mindre ${c.name}`, onclick: () => bump(c, -1), disabled: done <= 0 }, '−'),
          h('button', { class: 'count-display', 'aria-live': 'polite', 'aria-label': `${done} av ${total} – trykk for å skrive inn`, onclick: () => typeCount(c) }, h('span', { class: 'n' }, done), h('span', { class: 'of' }, `av ${total}`)),
          h('button', { class: 'step big', 'aria-label': `Én til ${c.name}`, onclick: () => bump(c, 1), disabled: complete }, '+')),
        complete ? h('p', { class: 'done-msg' }, index < comps.length - 1 ? 'Ferdig! Trykk › for neste del.' : 'Ferdig!') : null,
        c.recipeId ? h('a', { class: 'button', href: `#/arbeid/r-${c.recipeId}` }, `Arbeidsmodus for ${c.name}`) : null,
        c.facts?.length ? h('ul', { class: 'work-facts' }, c.facts.map((f) => {
          const conv = convertFact(f, cal);
          return h('li', {}, f, conv ? h('span', { class: 'conv' }, conv) : null);
        })) : null,
        chips.length ? h('div', { class: 'chips work-chips' }, chips) : null,
        chips.length ? h('a', { class: 'link small', href: project ? `#/beads/finn/p-${project.id}` : `#/beads/finn/r-${recipe.id}` }, 'Finn perlene i stasjonen ›') : null,
        c.warning ? h('p', { class: 'warning' }, h('strong', {}, 'Må kontrollerast: '), c.warning) : null,
        compNotes.map((n) => h('p', { class: 'my-note' }, h('strong', {}, 'Notatet mitt: '), n.text)),
        h('div', { class: 'row work-links' },
          recipeId ? h('button', { class: 'link small', onclick: () => addNote(c) }, compNotes.length ? 'Endre notat' : '+ Notat til denne delen') : null,
          h('button', { class: 'link small write-diary', onclick: addPhoto }, 'Skriv i dagboka'))),

      c.instructions || c.techniques?.length || c.pages ? h('section', { class: 'work-instructions' },
        c.instructions ? [h('h2', {}, 'Framgangsmåte'), richText(c.instructions)] : null,
        (c.techniques || []).map((t) => techById.get(t)).filter(Boolean).length
          ? h('p', { class: 'small tech-links' }, 'Teknikk: ', (c.techniques || []).map((t) => techById.get(t)).filter(Boolean).map((t, i) => [i ? ', ' : '', h('a', { href: `#/recipes/${t.id}` }, t.name)])) : null,
        c.pages ? (att?.blob && firstPage(c.pages)
          ? h('button', { class: 'link small', onclick: () => openPdf(att, firstPage(c.pages)) }, `Mønsteret s. ${c.pages} ›`)
          : h('p', { class: 'muted small' }, `Mønsteret s. ${c.pages}`)) : null) : null,

      h('details', { class: 'work-overview' },
        h('summary', {}, 'Alle delar'),
        h('ul', { class: 'plain' }, comps.map((x, i) => {
          const t = totalOf(x, qty), d = Math.min(counts[x.id] || 0, t);
          return h('li', {}, h('button', { class: `link-row ${i === index ? 'current' : ''}`, onclick: () => go(i) }, `${d >= t ? '✓ ' : ''}${x.name}`, h('span', { class: 'muted small' }, ` ${d}/${t}`)));
        }))),

      project && project.status === 'active' && allComplete ? h('button', { class: 'primary wide', onclick: () => finishProject(project) }, 'Merk prosjektet som ferdig') : null,
      h('a', { class: 'button wide back-to', href: backHref() }, project ? `Til prosjektsida – ${project.name}` : 'Til oppskrifta'),
    );
  }

  draw();
}

function notFound(root) {
  mount(root, h('a', { class: 'back', href: '#/' }, '‹ Heim'), h('p', { class: 'empty' }, 'Fann ikkje det du ville jobbe med.'));
}
