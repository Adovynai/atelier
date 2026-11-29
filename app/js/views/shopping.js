// Handleliste – the same list in both rooms, grouped:
//   one group per project in progress (with «Sjekk på nytt»),
//   inspiration entries (folded away),
//   «Anna» – what she types in herself,
//   «Utstyr som manglar» – from the library, each can be put on the list.
// Ticking off yarn, needles or beads asks whether to update the library.
import { h, mount, copyText, toast } from '../ui.js';
import { db, uid, getAtelier } from '../db.js';
import { libraryContext, shoppingSuggestions } from '../model.js';
import { recheck, onBought } from '../shopping-core.js';

const ROOM_TITLE = { perler: "L'atelier de Bia", strikk: 'Britas strikkestugu' };

export async function renderShopping(root, header) {
  const room = getAtelier();
  let [lines, projects, inspiration, supplies] = await Promise.all([db.all('shopping'), db.all('projects'), db.all('inspiration'), db.all('supplies')]);
  // Bought lines tidy themselves away after a day (time enough to undo a mis-tap).
  const DAY = 86400000;
  for (const l of lines.filter((x) => x.done && x.doneAt && Date.now() - x.doneAt > DAY)) await db.del('shopping', l.id);
  lines = lines.filter((x) => !(x.done && x.doneAt && Date.now() - x.doneAt > DAY));
  const rerender = () => renderShopping(root, header);
  const active = projects.filter((p) => p.status === 'active').sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  lines.sort((a, b) => (a.done - b.done) || (a.createdAt || 0) - (b.createdAt || 0));
  const activeIds = new Set(active.map((p) => p.id));
  const inspoIds = new Set(inspiration.map((i) => i.id));
  const byProject = (id) => lines.filter((l) => l.projectId === id);
  const byInspo = (id) => lines.filter((l) => l.inspirationId === id);
  // Lines whose project is finished/gone, or whose entry is gone, fall into «Anna».
  const loose = lines.filter((l) => !(l.projectId && activeIds.has(l.projectId)) && !(l.inspirationId && inspoIds.has(l.inspirationId)));

  const tick = async (l, done) => {
    if (done && l.kind && l.kind !== 'other') await onBought(l);
    await db.put('shopping', { ...l, done, doneAt: done ? Date.now() : undefined });
    rerender();
  };
  const lineRow = (l) => h('li', { class: l.done ? 'done' : '' },
    h('label', {},
      h('input', { type: 'checkbox', checked: l.done, onchange: (e) => tick(l, e.target.checked) }),
      h('span', {}, l.text, l.data?.lot && !l.text.includes(l.data.lot) ? h('span', { class: 'muted small' }, ` · helst parti ${l.data.lot}`) : null)),
    h('button', { class: 'link', 'aria-label': `Fjern ${l.text}`, onclick: async () => { await db.del('shopping', l.id); rerender(); } }, '×'));
  const list = (ls) => (ls.length ? h('ul', { class: 'checklist' }, ls.map(lineRow)) : null);
  const clearBought = (ls) => {
    const done = ls.filter((l) => l.done);
    return done.length ? h('button', { class: 'link small', onclick: async () => { for (const l of done) await db.del('shopping', l.id); rerender(); } }, `Fjern kjøpte (${done.length})`) : null;
  };

  const input = h('input', { type: 'text', placeholder: 'Legg til noko å kjøpe …', enterkeyhint: 'done' });
  const addTyped = async () => {
    const text = input.value.trim();
    if (!text) return;
    await db.put('shopping', { id: uid(), text, done: false, createdAt: Date.now(), kind: 'other', projectId: null, inspirationId: null });
    rerender();
  };
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); addTyped(); } });

  // Projects in progress are always shown, so «Sjekk på nytt» is there before anything is listed.
  const projectGroups = active.map((p) => {
    const ls = byProject(p.id);
    return h('section', { class: 'card shop shop-group' },
      h('div', { class: 'title-row' },
        h('h2', {}, h('a', { href: `#/plan/${p.id}` }, p.name || 'Utan namn')),
        h('button', { class: 'link small', onclick: async () => { await recheck({ projectId: p.id }); rerender(); } }, 'Sjekk på nytt')),
      list(ls) || h('p', { class: 'muted small' }, 'Ingenting på lista. «Sjekk på nytt» samanliknar med det som er registrert i biblioteket.'),
      ls.length && ls.every((l) => l.done) ? h('p', { class: 'muted small' }, 'Alt er kjøpt.') : null,
      clearBought(ls));
  });

  const inspoGroups = inspiration.filter((i) => byInspo(i.id).length).map((i) => {
    const ls = byInspo(i.id);
    const open = ls.filter((l) => !l.done).length;
    return h('details', { class: 'card shop shop-group' },
      h('summary', {}, `${i.title || 'Inspirasjon'} – ${open} ting`),
      list(ls),
      h('div', { class: 'row' },
        h('a', { class: 'link small', href: `#/plan/inspirasjon/${i.id}` }, 'Opne'),
        i.recipeId ? h('button', { class: 'link small', onclick: async () => { await recheck({ inspirationId: i.id }); rerender(); } }, 'Sjekk på nytt') : null,
        clearBought(ls)));
  });

  // Equipment the library says is missing (or running out, for bead supplies).
  let equipment;
  if (room === 'strikk') equipment = supplies.filter((s) => s.have === false).map((s) => ({ s, text: [s.name, s.spec].filter(Boolean).join(' '), note: 'manglar' }));
  else {
    const sug = shoppingSuggestions([], await libraryContext());
    equipment = [
      ...sug.lowSupplies.map((s) => ({ s, text: [s.name, s.spec, s.colorName].filter(Boolean).join(' '), note: s.level === 'empty' ? 'tomt' : 'lite att' })),
      ...sug.missingTools.map((s) => ({ s, text: s.name || 'Verktøy', note: 'manglar' })),
    ];
  }
  const listed = new Set(lines.filter((l) => !l.done && l.kind === 'supply').map((l) => l.data?.supplyId));
  const equipmentRows = equipment.map(({ s, text, note }) => h('li', { class: 'shop-auto' },
    h('span', {}, h('strong', {}, text), h('span', { class: 'muted small' }, ` – ${note}`)),
    listed.has(s.id) ? h('span', { class: 'muted small' }, 'På lista')
      : h('button', { class: 'link small', onclick: async () => {
        await db.put('shopping', { id: uid(), text, done: false, createdAt: Date.now(), kind: 'supply', key: `supply:${s.id}`, data: { supplyId: s.id }, projectId: null, inspirationId: null });
        rerender();
      } }, '+ Legg til')));

  const bought = lines.filter((l) => l.done);
  const listText = () => {
    const out = [`Handleliste – ${ROOM_TITLE[room]}`];
    const section = (title, ls) => {
      const open = ls.filter((l) => !l.done);
      if (open.length) out.push('', `${title}:`, ...open.map((l) => `- ${l.text}${l.data?.lot && !l.text.includes(l.data.lot) ? ` (helst parti ${l.data.lot})` : ''}`));
    };
    for (const p of active) section(p.name || 'Prosjekt', byProject(p.id));
    for (const i of inspiration) section(`${i.title || 'Inspirasjon'} (inspirasjon)`, byInspo(i.id));
    section('Anna', loose);
    return out.length > 1 ? out.join('\n') : null;
  };
  const copyList = async () => { const t = listText(); if (!t) { toast('Lista er tom.'); return; } if (await copyText(t, 'Handleliste')) toast('Handlelista er kopiert.'); };
  const shareList = async () => {
    const t = listText(); if (!t) { toast('Lista er tom.'); return; }
    try { await navigator.share({ title: 'Handleliste', text: t }); } catch (e) { if (e?.name !== 'AbortError') copyList(); }
  };

  mount(root,
    header,
    projectGroups.length ? projectGroups : h('p', { class: 'muted small' }, 'Når du byrjar på eit prosjekt, spør appen om noko manglar og legg det her.'),
    inspoGroups.length ? [h('h3', { class: 'group-title' }, 'Inspirasjon'), inspoGroups] : null,
    h('section', { class: 'card shop shop-group' },
      h('h2', {}, 'Anna'),
      list(loose),
      h('div', { class: 'row' }, input, h('button', { onclick: addTyped }, 'Legg til')),
      clearBought(loose)),
    equipmentRows.length ? h('section', { class: 'card shop' },
      h('h2', {}, 'Utstyr som manglar'),
      h('p', { class: 'muted small' }, room === 'strikk' ? 'Det du har merkt «Manglar» under Utstyr.' : 'Frå biblioteket: tomt, lite att eller manglar.'),
      h('ul', { class: 'plain shop-list' }, equipmentRows)) : null,
    h('div', { class: 'row share-row' },
      h('button', { class: 'link small', onclick: copyList }, 'Kopier handlelista'),
      navigator.share ? h('button', { class: 'link small', onclick: shareList }, 'Del handlelista') : null,
      h('span', { class: 'spacer' }),
      bought.length ? h('button', { class: 'link small', onclick: async () => { for (const l of bought) await db.del('shopping', l.id); rerender(); } }, `Fjern alle kjøpte (${bought.length})`) : null),
    bought.length ? h('p', { class: 'muted small' }, 'Det du har kryssa av, forsvinn av seg sjølv etter eit døgn.') : null);
}
