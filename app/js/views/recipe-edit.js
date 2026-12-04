import { h, mount, pageHeader, downscale, hasFile, safeUrl, confirmDialog, errText } from '../ui.js';
import { db, uid, slugRole } from '../db.js';
import { savePhoto, deletePhotos, photoImg, photoChange } from '../photos.js';
import { materialsOf, componentsOf } from '../model.js';
import { isTechnique } from '../techniques.js';
import { detach } from '../attachments.js';

const LEVELS = { '': '–', beginner: 'Nybyrjar', intermediate: 'Middels', advanced: 'Avansert' };

/**
 * Recipe editor: ordinary fields, plus lists of materials and components that
 * can be added, removed and reordered. No JSON or Markdown needed.
 */
export async function renderEditor(root, id, { technique: asTechnique = false } = {}) {
  const existing = id ? await db.get('recipes', id) : null;
  if (id && !existing) { mount(root, pageHeader('Fann ikkje oppskrifta', null, { href: '#/recipes', label: 'Oppskrifter' })); return; }
  const r = existing || (asTechnique ? { kind: 'technique', collection: 'Teknikkheftet' } : {});
  if (isTechnique(r)) return renderTechniqueEditor(root, r, !!existing);
  const isBouquet = !!r.parts?.length;
  const techniques = (await db.all('recipes')).filter(isTechnique).sort((a, b) => (a.name || '').localeCompare(b.name || '', 'nb'));

  // Working copies.
  const mats = materialsOf(r).map((m) => ({ label: m.label, grams: m.gramsPerUnit ? String(m.gramsPerUnit).replace('.', ',') : '' }));
  const comps = (r.components?.length ? r.components : (r.steps ? [] : componentsOf(r))).filter((c) => !c.recipeId)
    .map((c) => ({ id: c.id, name: c.name, qty: String(c.qtyPerUnit || 1), facts: (c.facts || []).join('\n'), instructions: c.instructions || '', pages: c.pages || '', warning: c.warning || '', roles: c.roles || [], techniques: [...(c.techniques || [])] }));

  const field = (label, input, hint) => h('label', {}, h('span', {}, label), input, hint ? h('small', { class: 'muted' }, hint) : null);
  const inp = (value, attrs = {}) => h('input', { type: 'text', value: value ?? '', ...attrs });
  const area = (value, rows = 3, attrs = {}) => h('textarea', { rows, ...attrs }, value ?? '');

  const name = inp(r.name, { placeholder: 't.d. Liljekonvall', required: true });
  const collection = inp(r.collection, { placeholder: 't.d. Eigne design' });
  const level = h('select', {}, Object.entries(LEVELS).map(([k, l]) => h('option', { value: k, selected: k === (r.level || '') }, l)));
  const yields = inp(r.yields, { placeholder: 't.d. blomar' });
  const photo = h('input', { type: 'file', accept: 'image/*' });
  const technique = inp(r.technique, { placeholder: 'løkker, perlespissar, grunnramme …' });
  const supplies = area(r.materialsText || (r.supplyNeeds || []).map((n) => n.label).join(', '), 2, { placeholder: 't.d. 0,4 mm tråd, 1,2 mm stilktråd, floristtape' });
  const video = inp(r.video, { type: 'url', placeholder: 'https://…' });
  const source = inp(r.source, { placeholder: 'bok, mønster med sidetal, eige design' });
  const steps = area(r.steps, 8);

  const matList = h('div', { class: 'edit-list' });
  const compList = h('div', { class: 'edit-list' });

  function drawMats() {
    mount(matList, mats.map((m, i) => h('div', { class: 'edit-row mat' },
      h('input', { type: 'text', value: m.label, placeholder: 'Farge / bruk', 'aria-label': 'Farge', oninput: (e) => { m.label = e.target.value; } }),
      h('input', { type: 'text', inputmode: 'decimal', value: m.grams, placeholder: 'g', 'aria-label': 'Gram per stk', class: 'grams', oninput: (e) => { m.grams = e.target.value; } }),
      h('button', { type: 'button', class: 'link', 'aria-label': `Fjern ${m.label || 'rad'}`, onclick: () => { mats.splice(i, 1); drawMats(); } }, '×'))),
    h('button', { type: 'button', class: 'link', onclick: () => { mats.push({ label: '', grams: '' }); drawMats(); } }, '+ Legg til farge'));
  }

  function drawComps() {
    mount(compList, comps.map((c, i) => h('fieldset', { class: 'edit-comp' },
      h('legend', {}, `Del ${i + 1}`),
      h('div', { class: 'edit-row' },
        field('Namn', h('input', { type: 'text', value: c.name, placeholder: 't.d. Kronblad', oninput: (e) => { c.name = e.target.value; } })),
        field('Antal per stk', h('input', { type: 'number', min: 1, value: c.qty, class: 'qty', inputmode: 'numeric', oninput: (e) => { c.qty = e.target.value; } }))),
      field('Nøkkeltal (eitt per linje)', h('textarea', { rows: 3, placeholder: '0,4 mm tråd\n7 løkker à 6 cm\nCa. 55 cm perler', oninput: (e) => { c.facts = e.target.value; } }, c.facts)),
      field('Framgangsmåte', h('textarea', { rows: 4, oninput: (e) => { c.instructions = e.target.value; } }, c.instructions), 'Linjer som startar med • blir punkt.'),
      h('div', { class: 'edit-row' },
        field('Sider i mønsteret', h('input', { type: 'text', value: c.pages, placeholder: 't.d. 12–13', oninput: (e) => { c.pages = e.target.value; } })),
        field('Må kontrollerast', h('input', { type: 'text', value: c.warning, placeholder: 'valfritt', oninput: (e) => { c.warning = e.target.value; } }))),
      techniques.length ? h('details', { class: 'tech-pick', open: c.techniques.length > 0 },
        h('summary', {}, `Teknikkar${c.techniques.length ? ` (${c.techniques.length})` : ''}`),
        techniques.map((t) => h('label', { class: 'check-field' },
          h('input', { type: 'checkbox', checked: c.techniques.includes(t.id), onchange: (e) => { c.techniques = e.target.checked ? [...c.techniques, t.id] : c.techniques.filter((x) => x !== t.id); } }),
          h('span', {}, t.name)))) : null,
      h('div', { class: 'row' },
        i > 0 ? h('button', { type: 'button', class: 'link', onclick: () => { comps.splice(i - 1, 0, comps.splice(i, 1)[0]); drawComps(); } }, '↑ Flytt opp') : null,
        i < comps.length - 1 ? h('button', { type: 'button', class: 'link', onclick: () => { comps.splice(i + 1, 0, comps.splice(i, 1)[0]); drawComps(); } }, '↓ Flytt ned') : null,
        h('span', { class: 'spacer' }),
        h('button', { type: 'button', class: 'link danger', onclick: async () => { if (!c.name || await confirmDialog(`Fjerne «${c.name}»?`, { ok: 'Fjern', cancel: 'Behald', danger: true })) { comps.splice(i, 1); drawComps(); } } }, 'Fjern'))),
    ),
    h('button', { type: 'button', onclick: () => { comps.push({ id: '', name: '', qty: '1', facts: '', instructions: '', pages: '', warning: '', roles: [], techniques: [] }); drawComps(); } }, '+ Legg til del'));
  }

  const status = h('p', { class: 'error', role: 'alert' });

  async function save() {
    if (!name.value.trim()) { status.textContent = 'Oppskrifta må ha eit namn.'; name.focus(); return; }
    const used = new Set();
    const components = comps.filter((c) => c.name.trim()).map((c) => {
      let cid = c.id || slugRole(c.name) || 'del';
      while (used.has(cid)) cid += '-2';
      used.add(cid);
      return {
        id: cid, name: c.name.trim(), qtyPerUnit: Math.max(1, Math.round(+c.qty || 1)),
        facts: c.facts.split('\n').map((x) => x.trim()).filter(Boolean), roles: c.roles || [], techniques: c.techniques || [],
        instructions: c.instructions.trim(), pages: c.pages.trim(), warning: c.warning.trim(),
      };
    });
    const materials = mats.filter((m) => m.label.trim()).map((m) => ({
      role: slugRole(m.label), label: m.label.trim(), color: m.label.trim(), gramsPerUnit: parseFloat(String(m.grams).replace(',', '.')) || 0,
    }));
    const rid = r.id || `r-${uid()}`;
    const ch = photoChange(hasFile(photo.files[0]) ? await downscale(photo.files[0]) : null, hasFile(photo.files[0]) ? [r.photoId] : []);
    const photoId = ch.id || r.photoId;
    const rec = {
      ...r, id: rid, name: name.value.trim(), collection: collection.value.trim(), level: level.value, yields: yields.value.trim(),
      technique: technique.value.trim(), materialsText: supplies.value.trim(), video: safeUrl(video.value) || '', source: source.value.trim(),
      materials, components: isBouquet ? r.components : components, photoId, updatedAt: Date.now(),
      steps: isBouquet ? r.steps : steps.value,
      editedByUser: r.origin ? true : r.editedByUser, beadList: undefined, beads: materials.length ? '' : r.beads,
    };
    // If structured components now carry the instructions, the old free-text steps are kept only as fallback.
    if (components.length && !isBouquet) rec.steps = '';
    await db.put('recipes', rec, ch);
    location.hash = `#/recipes/${rid}`;
  }

  async function remove() {
    if (!await confirmDialog(`Slette «${r.name}»? Prosjekt som er laga frå den beheld kopien sin.`, { ok: 'Slett', cancel: 'Behald', danger: true })) return;
    await db.del('recipes', r.id);
    if (r.photoId) await deletePhotos([r.photoId]);
    await detach(r.id);
    location.replace('#/recipes');
  }

  const hasLegacySteps = !!r.steps && !r.components?.length && !isBouquet;
  mount(root,
    h('a', { class: 'back', href: existing ? `#/recipes/${r.id}` : '#/recipes' }, existing ? `‹ ${r.name}` : '‹ Oppskrifter'),
    h('h1', {}, existing ? 'Rediger oppskrift' : 'Ny oppskrift'),
    r.origin ? h('p', { class: 'notice' }, 'Denne oppskrifta kom frå ein oppskriftspakke. Når du lagrar endringar, blir seinare oppdateringar av pakken hoppa over for den – så endringane dine aldri blir skrivne over.') : null,
    h('form', { class: 'editor', onsubmit: (e) => { e.preventDefault(); save().catch((err) => { console.error(err); status.textContent = `Ikkje lagra: ${errText(err)} Det du skreiv, står her framleis.`; }); } },
      field('Namn', name),
      r.photoId ? h('div', { class: 'edit-photo' }, photoImg(r.photoId)) : null,
      field(r.photoId ? 'Bytt bilete' : 'Bilete', photo),
      h('div', { class: 'edit-row' }, field('Samling', collection), field('Nivå', level)),
      field('Eining', yields, 'Kva éi oppskrift gjev, i fleirtal: blomar, stilkar, greiner …'),
      field('Teknikk', technique),
      h('h2', {}, 'Perler per stk'),
      h('p', { class: 'muted small' }, 'Éi rad per farge, med omtrent kor mange gram éin blome brukar. Blir brukt til å rekne ut og sjekke mengder i prosjekt.'),
      matList,
      field('Tråd og utstyr', supplies),
      isBouquet ? h('p', { class: 'muted small' }, 'Buketten er sett saman av andre oppskrifter og blir ikkje redigert her.') : [
        h('h2', {}, 'Delar'),
        h('p', { class: 'muted small' }, 'Delane du lagar, t.d. kronblad, blad og montering. Antal per stk blir gonga med kor mange du lagar, og blir talt i arbeidsmodus.'),
        compList,
        hasLegacySteps ? h('details', { open: !comps.length },
          h('summary', {}, 'Framgangsmåte som fritekst'),
          h('p', { class: 'muted small' }, 'Blir brukt berre når oppskrifta ikkje har delar. Linjer som startar med «## » blir eigne delar i arbeidsmodus.'),
          steps) : null,
      ],
      field('Videolenke', video),
      field('Kjelde', source),
      status,
      h('div', { class: 'row editor-actions' },
        existing ? h('button', { type: 'button', class: 'danger', onclick: remove }, 'Slett') : null,
        h('span', { class: 'spacer' }),
        h('a', { class: 'button', href: existing ? `#/recipes/${r.id}` : '#/recipes' }, 'Avbryt'),
        h('button', { type: 'submit', class: 'primary' }, 'Lagre'))),
  );
  drawMats();
  if (!isBouquet) drawComps();
}

/** Technique pages: name, photo, explanation, video, source. Her notes stay on the page itself. */
function renderTechniqueEditor(root, r, existing) {
  const field = (label, input, hint) => h('label', {}, h('span', {}, label), input, hint ? h('small', { class: 'muted' }, hint) : null);
  const name = h('input', { type: 'text', value: r.name || '', placeholder: 't.d. Perlespiss', required: true });
  const photo = h('input', { type: 'file', accept: 'image/*' });
  const text = h('textarea', { rows: 12, placeholder: '## Overskrift\n• Punkt\n1. Nummerert steg' }, r.steps || '');
  const video = h('input', { type: 'url', value: r.video || '', placeholder: 'https://…' });
  const source = h('input', { type: 'text', value: r.source || '', placeholder: 'bok, video, eigen erfaring' });
  const status = h('p', { class: 'error', role: 'alert' });
  async function save() {
    if (!name.value.trim()) { status.textContent = 'Teknikken må ha eit namn.'; return; }
    const rid = r.id || `tk-${uid()}`;
    const ch = photoChange(hasFile(photo.files[0]) ? await downscale(photo.files[0]) : null, hasFile(photo.files[0]) ? [r.photoId] : []);
    const photoId = ch.id || r.photoId;
    const steps = text.value;
    await db.put('recipes', {
      ...r, id: rid, kind: 'technique', name: name.value.trim(), steps, video: safeUrl(video.value) || '', source: source.value.trim(),
      photoId, collection: 'Teknikkheftet', placeholder: r.placeholder && !steps.trim() ? true : undefined,
      editedByUser: r.origin ? true : r.editedByUser, updatedAt: Date.now(),
    }, ch);
    location.hash = `#/recipes/${rid}`;
  }
  async function remove() {
    if (!await confirmDialog(`Slette «${r.name}»? Notata dine til teknikken blir ikkje sletta.`, { ok: 'Slett', cancel: 'Behald', danger: true })) return;
    await db.del('recipes', r.id);
    if (r.photoId) await deletePhotos([r.photoId]);
    location.replace('#/recipes');
  }
  mount(root,
    h('a', { class: 'back', href: existing ? `#/recipes/${r.id}` : '#/recipes' }, existing ? `‹ ${r.name}` : '‹ Oppskrifter'),
    h('h1', {}, existing ? 'Rediger teknikk' : 'Ny teknikk'),
    r.origin && r.origin.bundleId !== 'atelier' ? h('p', { class: 'notice' }, 'Denne teksten kom frå ein oppskriftspakke. Når du lagrar, blir seinare oppdateringar hoppa over for den.') : null,
    h('form', { class: 'editor', onsubmit: (e) => { e.preventDefault(); save().catch((err) => { console.error(err); status.textContent = `Ikkje lagra: ${errText(err)} Det du skreiv, står her framleis.`; }); } },
      field('Namn', name),
      r.photoId ? h('div', { class: 'edit-photo' }, photoImg(r.photoId)) : null,
      field(r.photoId ? 'Bytt bilete' : 'Bilete eller teikning', photo),
      field('Forklaring', text, 'Linjer som startar med «## » blir overskrifter, «• » punkt. Skriv berre det du veit stemmer.'),
      field('Videolenke', video),
      field('Kjelde', source),
      status,
      h('div', { class: 'row editor-actions' },
        existing ? h('button', { type: 'button', class: 'danger', onclick: remove }, 'Slett') : null,
        h('span', { class: 'spacer' }),
        h('a', { class: 'button', href: existing ? `#/recipes/${r.id}` : '#/recipes' }, 'Avbryt'),
        h('button', { type: 'submit', class: 'primary' }, 'Lagre'))));
}
