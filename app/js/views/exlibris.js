// The inside cover: a bookplate with the dedication of the current room.
// Reached by tapping the title on the home page or the «Ex libris» link.
import { h, mount } from '../ui.js';
import { getAtelier } from '../db.js';
import { DEDICATIONS } from '../dedication.js';
import { motif, yarnBall } from '../motifs.js';

export function bookplate(room = getAtelier()) {
  const D = DEDICATIONS[room];
  if (room === 'strikk') {
    return h('div', { class: 'bookplate bookplate-strikk' },
      h('p', { class: 'bp-heading' }, D.heading),
      motif('rose', { cell: 4, className: 'bp-rose' }),
      h('p', { class: 'bp-title' }, D.title),
      D.lines.map((l) => h('p', { class: 'bp-line' }, l)),
      yarnBall({ size: 92, className: 'bp-yarn' }),
      D.signature ? h('p', { class: 'bp-sign' }, D.signature) : null);
  }
  return h('div', { class: 'bookplate' },
    h('p', { class: 'bp-heading' }, D.heading),
    h('div', { class: 'bp-rule', 'aria-hidden': 'true' }),
    h('p', { class: 'bp-title' }, D.title),
    D.lines.map((l) => h('p', { class: 'bp-line' }, l)),
    h('p', { class: 'bp-sign' }, D.signature));
}

export async function render(root) {
  mount(root,
    h('a', { class: 'back', href: '#/' }, getAtelier() === 'strikk' ? '‹ Heim' : '‹ Heim'),
    h('section', { class: 'inside-cover' }, bookplate()));
}
