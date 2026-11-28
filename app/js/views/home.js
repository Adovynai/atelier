import { h, mount, fmtDate } from '../ui.js';
import { db } from '../db.js';
import { backupOverdue } from '../store.js';
import { editEntry, sortedEntries, entryHref, plateNo, mountedPhoto, shortDate, firstPhoto } from './journal.js';
import { ensureSnapshot, progressOf } from '../model.js';
import { photoImg } from '../photos.js';
import { seasonSprig } from '../seasons.js';

const THUMBS = 3; // smaller plates under the featured entry

/** Compact card for the project in progress that was touched last. */
function activeCard(active, entries) {
  if (!active.length) return null;
  const p = active[0];
  const pr = progressOf(p);
  const cover = entries.find((e) => e.projectId === p.id && firstPhoto(e));
  const nextText = pr.next ? `${pr.next.name} (${pr.next.done}/${pr.next.total})` : pr.nextItem?.text;
  return h('section', { class: 'active-project', 'aria-label': 'Pågående prosjekt' },
    h('div', { class: 'active-card' },
      h('a', { class: 'active-link', href: `#/plan/${p.id}` },
        cover ? photoImg(firstPhoto(cover)) : h('span', { class: 'active-icon', 'aria-hidden': 'true' }, `${pr.finished}/${pr.count}`),
        h('span', { class: 'active-main' },
          h('span', { class: 'active-kicker' }, 'PÅGÅR'),
          h('strong', {}, p.name || 'Uten navn'),
          nextText ? h('span', { class: 'small' }, 'Neste: ', nextText) : h('span', { class: 'small muted' }, pr.count ? 'Alt er ferdig' : 'Ingen deler ennå'),
          pr.count ? h('span', { class: 'small muted' }, `${pr.finished} av ${pr.count} deler ferdige`) : null)),
      p.snapshot?.components?.length ? h('a', { class: 'button primary continue', href: `#/arbeid/${p.id}` }, 'Fortsett arbeidet') : null),
    active.length > 1 ? h('a', { class: 'small active-more', href: '#/plan' }, `+ ${active.length - 1} til pågår`) : null);
}

function feature(e, no) {
  return h('a', { class: 'plate feature', href: entryHref(e) },
    mountedPhoto(e),
    h('div', { class: 'label' },
      h('div', { class: 'label-head' }, h('span', {}, `Pl. ${no}`), h('span', {}, shortDate(e.date))),
      h('span', { class: 'label-title' }, e.title || 'Uten tittel')));
}

function thumb(e, no) {
  return h('a', { class: 'thumb', href: entryHref(e), 'aria-label': `Plansje ${no}: ${e.title || 'uten tittel'}, ${fmtDate(e.date)}` },
    mountedPhoto(e, false),
    h('span', { class: 'caption' }, `Pl. ${no}${e.title ? ' · ' + e.title : ''}`));
}

export async function render(root) {
  const [entries, projects, recipes, tubes] = await Promise.all([
    sortedEntries(), db.all('projects'), db.all('recipes'), db.all('beads')]);

  const create = async () => { if (await editEntry()) render(root); };
  const hasData = entries.length || projects.length || recipes.length || tubes.length;
  const no = (i) => plateNo(i, entries.length);
  const active = projects.filter((p) => p.status === 'active').sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  if (active[0]) await ensureSnapshot(active[0]);

  mount(root,
    h('header', { class: 'hero' },
      seasonSprig(),
      h('p', { class: 'catalogue' }, 'HERBARIUM · SAMLING I'),
      h('h1', {}, h('a', { class: 'title-link', href: '#/exlibris' }, "L'atelier de Bia")),
      h('div', { class: 'subtitle-row' }, h('p', { class: 'subtitle' }, 'Fleurs de perles'))),

    hasData && (await backupOverdue())
      ? h('a', { class: 'notice', href: '#/settings' }, 'På tide med en sikkerhetskopi – trykk for å eksportere.')
      : null,

    activeCard(active, entries),

    h('section', { class: 'journal-preview' },
      h('div', { class: 'title-row' },
        h('h2', {}, 'Dagbok'),
        h('button', { class: 'link', onclick: create }, '+ Skriv')),
      entries.length
        ? [
            feature(entries[0], no(0)),
            entries.length > 1 ? h('div', { class: 'thumbs' }, entries.slice(1, 1 + THUMBS).map((e, i) => thumb(e, no(i + 1)))) : null,
            h('a', { class: 'button wide', href: '#/journal' }, `SE HELE DAGBOKEN (${entries.length}) →`),
          ]
        : h('button', { class: 'empty-feature', onclick: create },
            h('span', {}, 'Den første plansjen', h('br'), h('small', {}, 'Trykk for å skrive det første innlegget'))),
    ),

    h('nav', { class: 'actions-grid', 'aria-label': 'Hovedvalg' },
      h('a', { class: 'tile index-card', href: '#/plan/new' }, 'Nytt prosjekt'),
      h('a', { class: 'tile index-card', href: '#/recipes/new' }, 'Ny oppskrift'),
      h('a', { class: 'tile drawer', href: '#/beads' },
        h('span', { class: 'drawer-label' }, h('strong', {}, 'Bibliotek'), h('span', { class: 'small' }, 'perler · tråd · utstyr')),
        h('span', { class: 'drawer-handle', 'aria-hidden': 'true' }))),

    h('p', { class: 'quick-links' },
      h('a', { href: '#/plan' }, `Prosjekter (${projects.length})`),
      ' · ',
      h('a', { href: '#/recipes' }, `Oppskrifter (${recipes.length})`),
      ' · ',
      h('a', { href: '#/beads/handleliste' }, 'Handleliste')),

    h('footer', { class: 'home-footer' },
      h('a', { href: '#/settings' }, 'Innstillinger og sikkerhetskopi'),
      ' · ',
      h('a', { href: '#/exlibris' }, 'Ex libris'),
      h('div', { class: 'ruler', 'aria-hidden': 'true' })),
  );
}
