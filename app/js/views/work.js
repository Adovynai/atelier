import { h, mount, richText, formDialog, swatchStyle } from '../ui.js';
import { db } from '../db.js';
import { snapshotFor, ensureSnapshot, progressOf, totalOf, beadFor, convertFact, calibration, materialsOf } from '../model.js';
import { projectFromRecipe, finishProject } from './plan.js';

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
    const s = sessionCounts.get(recipe.id) || { counts: {}, index: 0 };
    sessionCounts.set(recipe.id, s);
    counts = s.counts; index = s.index;
  } else {
    project = await db.get('projects', arg);
    if (!project) return notFound(root);
    project = await ensureSnapshot(project);
    snap = project.snapshot;
    qty = project.qty || 1;
    counts = project.counts || {};
    index = project.workIndex || 0;
    recipe = project.recipeId ? await db.get('recipes', project.recipeId) : null;
  }
  const comps = snap?.components || [];
  if (!comps.length) {
    mount(root, h('a', { class: 'back', href: backHref() }, '‹ Tilbake'), h('p', { class: 'empty' }, 'Denne oppskriften har ingen deler å telle.'));
    return;
  }
  index = Math.min(Math.max(0, index), comps.length - 1);
  const [beads, cal, allNotes] = await Promise.all([db.all('beads'), calibration(), db.all('notes')]);
  const recipeId = recipe?.id || project?.recipeId;
  const notes = allNotes.filter((n) => n.recipeId === recipeId);
  const materials = snap.materials?.length ? snap.materials : materialsOf(recipe);
  document.body.classList.add('working');

  function backHref() { return project ? `#/plan/${project.id}` : `#/recipes/${recipe?.id}`; }

  async function persist() {
    if (project) {
      project.counts = counts; project.workIndex = index; project.updatedAt = Date.now();
      await db.put('projects', project);
    } else {
      sessionCounts.set(recipe.id, { counts, index });
    }
  }

  async function bump(c, delta) {
    const total = totalOf(c, qty);
    const wasDone = project ? progressOf(project).allDone : false;
    counts[c.id] = Math.max(0, Math.min(total, (counts[c.id] || 0) + delta));
    await persist();
    if (project && project.status === 'active' && !wasDone && progressOf(project).allDone) {
      if (await finishProject(project)) return;
    }
    draw();
  }
  async function go(i) { index = Math.min(Math.max(0, i), comps.length - 1); await persist(); draw(); window.scrollTo(0, 0); }

  async function addNote(c) {
    const nid = `n-${recipeId}-${c.id}`;
    const cur = notes.find((n) => n.id === nid);
    const v = await formDialog({
      title: `Notat: ${c.name}`,
      intro: 'Vises her og på oppskriften neste gang du lager den. Endrer ikke selve oppskriften.',
      fields: [{ name: 'text', label: 'Notat', type: 'textarea', rows: 4, value: cur?.text, placeholder: 'f.eks. To rader ekstra ga rundere kronblader' }],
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
    btn.textContent = wakeWanted ? (wakeLock ? 'Skjermen holdes på' : 'Skjermen kan ikke holdes på her') : 'Hold skjermen på';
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
      wakeWanted ? (wakeLock ? 'Skjermen holdes på' : 'Skjermen kan ikke holdes på her') : 'Hold skjermen på');

    mount(root,
      h('div', { class: 'work-top' },
        h('a', { class: 'back', href: backHref() }, `‹ ${project?.name || recipe?.name || 'Tilbake'}`),
        'wakeLock' in navigator ? wakeBtn : null),
      !project ? h('p', { class: 'notice small' }, 'Du jobber rett fra oppskriften – tellerne lagres bare mens appen er åpen. ',
        h('button', {
          class: 'link', onclick: async () => {
            const pid = await projectFromRecipe(recipe, 'active');
            if (!pid) return;
            const p = await db.get('projects', pid);
            p.counts = { ...counts }; p.workIndex = index;
            await db.put('projects', p);
            sessionCounts.delete(recipe.id);
            location.hash = `#/arbeid/${pid}`;
          },
        }, 'Lagre som prosjekt')) : null,

      h('nav', { class: 'work-nav', 'aria-label': 'Deler' },
        h('button', { class: 'nav-btn', onclick: () => go(index - 1), disabled: index === 0, 'aria-label': 'Forrige del' }, '‹'),
        h('span', {}, `Del ${index + 1} av ${comps.length}`),
        h('button', { class: `nav-btn ${complete && index < comps.length - 1 ? 'ready' : ''}`, onclick: () => go(index + 1), disabled: index === comps.length - 1, 'aria-label': 'Neste del' }, '›')),

      h('section', { class: `work-card ${complete ? 'complete' : ''}` },
        h('h1', {}, c.name),
        h('div', { class: 'big-counter' },
          h('button', { class: 'step big', 'aria-label': `Én mindre ${c.name}`, onclick: () => bump(c, -1), disabled: done <= 0 }, '−'),
          h('div', { class: 'count-display', 'aria-live': 'polite' }, h('span', { class: 'n' }, done), h('span', { class: 'of' }, `av ${total}`)),
          h('button', { class: 'step big', 'aria-label': `Én til ${c.name}`, onclick: () => bump(c, 1), disabled: complete }, '+')),
        complete ? h('p', { class: 'done-msg' }, index < comps.length - 1 ? 'Ferdig! Trykk › for neste del.' : 'Ferdig!') : null,
        c.recipeId ? h('a', { class: 'button', href: `#/arbeid/r-${c.recipeId}` }, `Arbeidsmodus for ${c.name}`) : null,
        c.facts?.length ? h('ul', { class: 'work-facts' }, c.facts.map((f) => {
          const conv = convertFact(f, cal);
          return h('li', {}, f, conv ? h('span', { class: 'conv' }, conv) : null);
        })) : null,
        chips.length ? h('div', { class: 'chips work-chips' }, chips) : null,
        chips.length ? h('a', { class: 'link small', href: project ? `#/beads/finn/p-${project.id}` : `#/beads/finn/r-${recipe.id}` }, 'Finn perlene i stasjonen ›') : null,
        c.warning ? h('p', { class: 'warning' }, h('strong', {}, 'Må kontrolleres: '), c.warning) : null,
        compNotes.map((n) => h('p', { class: 'my-note' }, h('strong', {}, 'Mitt notat: '), n.text)),
        recipeId ? h('button', { class: 'link small', onclick: () => addNote(c) }, compNotes.length ? 'Endre notat' : '+ Notat til denne delen') : null),

      c.instructions ? h('section', { class: 'work-instructions' }, h('h2', {}, 'Fremgangsmåte'), richText(c.instructions),
        c.pages ? h('p', { class: 'muted small' }, `Mønsteret s. ${c.pages}`) : null) : null,

      h('details', { class: 'work-overview' },
        h('summary', {}, 'Alle deler'),
        h('ul', { class: 'plain' }, comps.map((x, i) => {
          const t = totalOf(x, qty), d = Math.min(counts[x.id] || 0, t);
          return h('li', {}, h('button', { class: `link-row ${i === index ? 'current' : ''}`, onclick: () => go(i) }, `${d >= t ? '✓ ' : ''}${x.name}`, h('span', { class: 'muted small' }, ` ${d}/${t}`)));
        }))),

      project && project.status === 'active' && allComplete ? h('button', { class: 'primary wide', onclick: () => finishProject(project) }, 'Marker prosjektet som ferdig') : null,
    );
  }

  draw();
}

function notFound(root) {
  mount(root, h('a', { class: 'back', href: '#/' }, '‹ Hjem'), h('p', { class: 'empty' }, 'Fant ikke det du ville jobbe med.'));
}
