import { h, mount, copyText, toast } from '../ui.js';
import { db, uid } from '../db.js';
import { libraryContext, shoppingSuggestions, ensureSnapshot, num } from '../model.js';
import { libraryHeader } from './beads.js';

/**
 * Shopping list in three parts:
 *  - «Skal kjøpes»: what she has decided to buy (her own list)
 *  - «Forslag fra pågående prosjekter»: computed shortages; each can be added to the list
 *  - «Bør sjekkes»: uncertain needs, folded away
 * Ticking off a bought item doesn't require updating the library.
 */
export async function renderShopping(root) {
  const [ctx, projectsRaw, own] = await Promise.all([libraryContext(), db.all('projects'), db.all('shopping')]);
  const projects = [];
  for (const p of projectsRaw) projects.push(p.status === 'active' ? await ensureSnapshot(p) : p);
  const sug = shoppingSuggestions(projects, ctx);

  own.sort((a, b) => (a.done - b.done) || (a.createdAt || 0) - (b.createdAt || 0));
  const onList = new Set(own.filter((i) => !i.done).map((i) => i.text.toLowerCase()));
  const addItem = async (text) => {
    if (!text || onList.has(text.toLowerCase())) return;
    await db.put('shopping', { id: uid(), text, done: false, createdAt: Date.now() });
    renderShopping(root);
  };

  const input = h('input', { type: 'text', placeholder: 'Legg til noe å kjøpe …', enterkeyhint: 'done' });
  const addTyped = () => addItem(input.value.trim());
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); addTyped(); } });
  const bought = own.filter((i) => i.done);

  const forProjects = (set) => `til ${[...set].join(', ')}`;
  const sugPlain = [];
  const suggestion = (text, detail) => {
    sugPlain.push(text);
    const listed = onList.has(text.toLowerCase());
    return h('li', { class: 'shop-auto' },
      h('span', {}, h('strong', {}, text), detail ? h('span', { class: 'muted small' }, ' ', detail) : null),
      listed ? h('span', { class: 'muted small' }, 'På listen')
        : h('button', { class: 'link small', onclick: () => addItem(text) }, '+ Legg til'));
  };

  const beadRows = sug.beads.sort((a, b) => (b.missing || 0) - (a.missing || 0)).map((x) =>
    suggestion(`${x.label} perler, ca. ${num(Math.ceil(x.missing || x.grams), 0)} g`, `${x.status.toLowerCase()} – ${forProjects(x.projects)}`));
  const supplyRows = [
    ...sug.supplies.filter((x) => x.cls !== 'check').map((x) => suggestion(x.label, `– ${x.status.toLowerCase()}, ${forProjects(x.projects)}`)),
    ...sug.lowSupplies.map((s) => suggestion([s.name, s.spec, s.colorName].filter(Boolean).join(' '), s.level === 'empty' ? '– tomt' : '– lite igjen')),
    ...sug.missingTools.map((s) => suggestion(s.name || 'Verktøy', '– mangler')),
  ];
  const checkRows = sug.check.map((x) => h('li', {}, h('strong', {}, `${x.label} perler`),
    h('span', { class: 'muted small' }, ` trengs ca. ${num(Math.ceil(x.grams), 0)} g ${forProjects(x.projects)} – ${x.status.toLowerCase()}`, x.bead?.location ? ` (${x.bead.location})` : '')))
    .concat(sug.supplies.filter((x) => x.cls === 'check').map((x) => h('li', {}, h('strong', {}, x.label),
      h('span', { class: 'muted small' }, ` ${forProjects(x.projects)} – ${x.status.toLowerCase()}`))));

  // Plain text for messages or another list app: her own unchecked items; suggestions only
  // when her list is empty, and then clearly marked as unconfirmed.
  const listText = () => {
    const mine = own.filter((i) => !i.done).map((i) => `- ${i.text}`);
    const lines = ["Handleliste – L'atelier de Bia", ''];
    if (mine.length) lines.push(...mine);
    else if (sugPlain.length) lines.push('Forslag (ikke bekreftet):', ...sugPlain.map((t) => `- ${t}`));
    else return null;
    return lines.join('\n');
  };
  const copyList = async () => {
    const t = listText();
    if (!t) { toast('Listen er tom.'); return; }
    if (await copyText(t, 'Handleliste')) toast('Handlelisten er kopiert.');
  };
  const shareList = async () => {
    const t = listText();
    if (!t) { toast('Listen er tom.'); return; }
    try { await navigator.share({ title: 'Handleliste', text: t }); } catch (e) { if (e?.name !== 'AbortError') copyList(); }
  };

  mount(root,
    libraryHeader('shopping'),
    h('section', { class: 'card shop' },
      h('h2', {}, 'Skal kjøpes'),
      own.length ? h('ul', { class: 'checklist' }, own.map((it) => h('li', { class: it.done ? 'done' : '' },
        h('label', {},
          h('input', { type: 'checkbox', checked: it.done, onchange: async (e) => { await db.put('shopping', { ...it, done: e.target.checked }); renderShopping(root); } }),
          h('span', {}, it.text)),
        h('button', { class: 'link', 'aria-label': `Fjern ${it.text}`, onclick: async () => { await db.del('shopping', it.id); renderShopping(root); } }, '×')))) : h('p', { class: 'muted small' }, 'Listen er tom.'),
      h('div', { class: 'row' }, input, h('button', { onclick: addTyped }, 'Legg til')),
      bought.length ? h('div', { class: 'row bought' },
        h('a', { class: 'link small', href: '#/beads' }, 'Oppdater beholdningen'),
        h('span', { class: 'spacer' }),
        h('button', { class: 'link small', onclick: async () => { for (const it of bought) await db.del('shopping', it.id); renderShopping(root); } }, `Fjern kjøpte (${bought.length})`)) : null,
      h('div', { class: 'row share-row' },
        h('button', { class: 'link small', onclick: copyList }, 'Kopier handleliste'),
        navigator.share ? h('button', { class: 'link small', onclick: shareList }, 'Del handleliste') : null)),

    h('section', { class: 'card shop' },
      h('h2', {}, 'Forslag fra pågående prosjekter'),
      h('p', { class: 'muted small' }, 'Regnes ut fra prosjekter som pågår og det som er registrert i biblioteket. Legg til det du faktisk vil kjøpe.'),
      beadRows.length || supplyRows.length
        ? h('ul', { class: 'plain shop-list' }, beadRows, supplyRows)
        : h('p', { class: 'muted' }, 'Ingen kjente mangler.')),

    checkRows.length ? h('details', { class: 'card shop' },
      h('summary', {}, `Bør sjekkes (${checkRows.length})`),
      h('p', { class: 'muted small' }, 'Perler der appen ikke vet mengden. Det kan godt være nok.'),
      h('ul', { class: 'plain shop-list' }, checkRows)) : null,
  );
}
