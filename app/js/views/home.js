import { h, mount, fmtDate } from '../ui.js';
import { shoppingHref } from '../shopping-core.js';
import { db, getAtelier } from '../db.js';
import { backupOverdue, getSettings, saveSettings, switchAtelier } from '../store.js';
import { ATELIERS } from '../ateliers.js';
import { motif, band, yarnBall } from '../motifs.js';
import { editEntry, sortedEntries, entryHref, plateNo, mountedPhoto, shortDate, firstPhoto } from './journal.js';
import { ensureSnapshot, progressOf } from '../model.js';
import { photoImg } from '../photos.js';
import { seasonSprig } from '../seasons.js';

const THUMBS = 3; // smaller plates under the featured entry

// Words that differ between the rooms (both in Nynorsk).
const T = {
  perler: {
    active: 'Pågåande prosjekt', kicker: 'PÅGÅR', untitled: 'Utan namn', next: 'Neste: ', allDone: 'Alt er ferdig', noParts: 'Ingen delar enno',
    parts: (f, c) => `${f} av ${c} delar ferdige`, cont: 'Hald fram', more: (n) => `+ ${n} til pågår`,
    no: 'Pl.', plate: 'Plansje', diary: 'Dagbok', write: '+ Skriv', all: (n) => `SJÅ HEILE DAGBOKA (${n}) →`,
    first: 'Den første plansjen', firstHint: 'Trykk for å skrive det første innlegget',
    backup: 'Tid for ein tryggleikskopi – trykk for å eksportere.',
    settings: 'Innstillingar og tryggleikskopi', inspiration: 'Inspirasjon', shopping: 'Handleliste',
  },
  strikk: {
    active: 'Prosjekt i arbeid', kicker: 'I ARBEID', untitled: 'Utan namn', next: 'Neste: ', allDone: 'Alt er ferdig', noParts: 'Ingen delar enno',
    parts: (f, c) => `${f} av ${c} delar ferdige`, cont: 'Hald fram', more: (n) => `+ ${n} til i arbeid`,
    no: 'Nr.', plate: 'Nummer', diary: 'Strikkeboka', write: '+ Skriv', all: (n) => `SJÅ HEILE STRIKKEBOKA (${n}) →`,
    first: 'Den første sida', firstHint: 'Trykk for å skrive det første innlegget',
    backup: 'Tid for ein tryggleikskopi – trykk for å eksportere.',
    settings: 'Innstillingar og tryggleikskopi', inspiration: 'Inspirasjon', shopping: 'Handleliste',
  },
};
const t = () => T[getAtelier()];

/** Compact card for the project in progress that was touched last. */
function activeCard(active, entries) {
  if (!active.length) return null;
  const p = active[0];
  const pr = progressOf(p);
  const cover = entries.find((e) => e.projectId === p.id && firstPhoto(e));
  const nextText = p.kind === 'knit'
    ? pr.next && `${pr.next.name}${p.rows?.[pr.next.id] ? ` · omgang ${p.rows[pr.next.id]}` : ''}`
    : pr.next ? `${pr.next.name} (${pr.next.done}/${pr.next.total})` : pr.nextItem?.text;
  const w = t();
  return h('section', { class: 'active-project', 'aria-label': w.active },
    h('div', { class: 'active-card' },
      h('a', { class: 'active-link', href: `#/plan/${p.id}` },
        cover ? photoImg(firstPhoto(cover)) : h('span', { class: 'active-icon', 'aria-hidden': 'true' }, `${pr.finished}/${pr.count}`),
        h('span', { class: 'active-main' },
          h('span', { class: 'active-kicker' }, w.kicker),
          h('strong', {}, p.name || w.untitled),
          nextText ? h('span', { class: 'small' }, w.next, nextText) : h('span', { class: 'small muted' }, pr.count ? w.allDone : w.noParts),
          pr.count ? h('span', { class: 'small muted' }, w.parts(pr.finished, pr.count)) : null)),
      // Knitting: work mode is useful even without sections (the row counter); beads need parts to count.
      p.kind === 'knit' || p.snapshot?.components?.length ? h('a', { class: 'button primary continue', href: `#/arbeid/${p.id}` }, w.cont) : null),
    active.length > 1 ? h('a', { class: 'small active-more', href: '#/plan' }, w.more(active.length - 1)) : null);
}

function feature(e, no) {
  return h('a', { class: 'plate feature', href: entryHref(e) },
    mountedPhoto(e),
    h('div', { class: 'label' },
      h('div', { class: 'label-head' }, h('span', {}, `${t().no} ${no}`), h('span', {}, shortDate(e.date))),
      h('span', { class: 'label-title' }, e.title || t().untitled)));
}

function thumb(e, no) {
  return h('a', { class: 'thumb', href: entryHref(e), 'aria-label': `${t().plate} ${no}: ${e.title || t().untitled}, ${fmtDate(e.date)}` },
    mountedPhoto(e, false),
    h('span', { class: 'caption' }, `${t().no} ${no}${e.title ? ' · ' + e.title : ''}`));
}

// ---------- install hint ----------

const isStandalone = () => window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone === true;
const isIos = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

/** Shown in a browser tab only: how to put the app on the home screen, and why it matters. */
function installCard(settings, hasData, rerender) {
  if (isStandalone() || (settings.dismissed || []).includes('install')) return null;
  if (navigator.webdriver && !window.__showInstall) return null; // keeps automated screenshots stable
  const hide = async () => { await saveSettings({ dismissed: [...(settings.dismissed || []), 'install'] }); rerender(); };
  const prompt = window.__installPrompt;
  const body = isIos()
    ? [
        h('p', {}, 'Trykk på Del-knappen (firkanten med pil) nedst i Safari, og vel «Legg til på Hjem-skjerm».'),
        h('p', { class: 'small' }, hasData
          ? 'Merk: det du har lagt inn her i Safari, blir ikkje med over til appen på heimeskjermen. Ta ein tryggleikskopi under Innstillingar først, og hent han fram i appen etterpå.'
          : 'Gjer det før du legg inn noko: det du skriv inn her i Safari, blir ikkje med over til appen på heimeskjermen.'),
      ]
    : [
        h('p', {}, prompt ? 'Då opnar ho seg som ein eigen app, utan adresselinje.' : 'Opne menyen (⋮) i Chrome og vel «Installer app» eller «Legg til på startsida».'),
        prompt ? h('button', { class: 'primary', onclick: async () => { prompt.prompt(); await prompt.userChoice.catch(() => null); window.__installPrompt = null; rerender(); } }, 'Installer') : null,
      ];
  return h('section', { class: 'install-card', 'aria-label': 'Legg appen på heimeskjermen' },
    h('div', { class: 'title-row' }, h('h2', {}, 'Legg appen på heimeskjermen'), h('button', { class: 'link small', onclick: hide }, 'Skjul')),
    body);
}

export async function render(root) {
  const [entries, projects, recipes, tubes, yarns, needles] = await Promise.all([
    sortedEntries(), db.all('projects'), db.all('recipes'), db.all('beads'), db.all('yarns'), db.all('needles')]);

  const create = async () => { if (await editEntry()) render(root); };
  const hasData = entries.length || projects.length || recipes.length || tubes.length || yarns.length || needles.length;
  const no = (i) => plateNo(i, entries.length);
  const active = projects.filter((p) => p.status === 'active').sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  if (active[0]) await ensureSnapshot(active[0]);

  const room = getAtelier();
  const A = ATELIERS[room];
  const w = t();
  const settings = await getSettings();
  const go = async (id) => { if (id !== room) { await switchAtelier(id); render(root); window.scrollTo(0, 0); } };
  // The room switch sits where the catalogue line is: quiet, but always there.
  // Hidden until strikkestova is ready, except inside it (so there is always a way back).
  const catalogue = h('nav', { class: 'room-switch catalogue', 'aria-label': 'Rom' },
        Object.values(ATELIERS).map((x, i) => [i ? h('span', { class: 'sep', 'aria-hidden': 'true' }, ' · ') : null,
          h('button', { type: 'button', class: x.id === room ? 'on' : '', 'aria-current': x.id === room ? 'page' : null, onclick: () => go(x.id) }, x.short.toUpperCase())]));

  const tiles = room === 'strikk'
    ? h('nav', { class: 'actions-grid', 'aria-label': 'Hovudval' },
        h('a', { class: 'tile cloth', href: '#/recipes' }, motif('star', { cell: 3 }), 'Mønster'),
        h('a', { class: 'tile cloth', href: '#/plan' }, motif('star', { cell: 3 }), 'Prosjekt'),
        h('a', { class: 'tile shelf', href: '#/garn' }, yarnBall({ size: 64 }), h('span', { class: 'shelf-label' }, h('strong', {}, 'Garn og pinnar'), h('span', { class: 'small' }, 'garn · pinnar · utstyr'))))
    : h('nav', { class: 'actions-grid', 'aria-label': 'Hovudval' },
        h('a', { class: 'tile index-card', href: '#/recipes' }, 'Oppskrifter'),
        h('a', { class: 'tile index-card', href: '#/plan' }, 'Prosjekt'),
        h('a', { class: 'tile drawer', href: '#/beads' },
          h('span', { class: 'drawer-label' }, h('strong', {}, 'Bibliotek'), h('span', { class: 'small' }, 'perler · tråd · utstyr')),
          h('span', { class: 'drawer-handle', 'aria-hidden': 'true' })));

  mount(root,
    h('header', { class: 'hero' },
      room === 'strikk' ? motif('rose', { cell: 3, className: 'hero-rose' }) : seasonSprig(),
      catalogue,
      h('h1', {}, h('a', { class: 'title-link', href: '#/exlibris' }, A.title)),
      h('div', { class: 'subtitle-row' }, h('p', { class: 'subtitle' }, A.subtitle))),
    room === 'strikk' ? band('zigzag', { className: 'hero-band' }) : null,

    installCard(settings, hasData, () => render(root)),

    hasData && (await backupOverdue())
      ? h('a', { class: 'notice', href: '#/settings' }, w.backup)
      : null,

    activeCard(active, entries),


    h('section', { class: 'journal-preview' },
      h('div', { class: 'title-row' },
        h('h2', {}, w.diary),
        h('button', { class: 'link', onclick: create }, w.write)),
      entries.length
        ? [
            feature(entries[0], no(0)),
            entries.length > 1 ? h('div', { class: 'thumbs' }, entries.slice(1, 1 + THUMBS).map((e, i) => thumb(e, no(i + 1)))) : null,
            h('a', { class: 'button wide', href: '#/journal' }, w.all(entries.length)),
          ]
        : h('button', { class: 'empty-feature', onclick: create },
            room === 'strikk' ? yarnBall({ size: 90 }) : null,
            h('span', {}, w.first, h('br'), h('small', {}, w.firstHint))),
    ),

    tiles,

    h('p', { class: 'quick-links' },
      h('a', { href: '#/plan/inspirasjon', class: 'inspiration-link' }, w.inspiration),
      h('span', { class: 'quick-link-separator', 'aria-hidden': 'true' }, ' · '),
      h('a', { href: shoppingHref(), class: 'shopping-link' }, w.shopping)),

    h('footer', { class: 'home-footer' },
      h('a', { href: '#/settings' }, w.settings),
      ' · ',
      h('a', { href: '#/exlibris' }, 'Ex libris'),
      room === 'strikk' ? band('diamond', { className: 'foot-band' }) : h('div', { class: 'ruler', 'aria-hidden': 'true' })),
  );
}
