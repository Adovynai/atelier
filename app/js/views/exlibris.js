// The inside cover: a bookplate with the dedication. Reached by tapping the
// title on the home page or the small «Ex libris» link at the bottom.
import { h, mount } from '../ui.js';
import { DEDICATION as D } from '../dedication.js';

export function bookplate() {
  return h('div', { class: 'bookplate' },
    h('p', { class: 'bp-heading' }, D.heading),
    h('div', { class: 'bp-rule', 'aria-hidden': 'true' }),
    h('p', { class: 'bp-title' }, D.title),
    D.lines.map((l) => h('p', { class: 'bp-line' }, l)),
    h('p', { class: 'bp-sign' }, D.signature));
}

export async function render(root) {
  mount(root,
    h('a', { class: 'back', href: '#/' }, '‹ Hjem'),
    h('section', { class: 'inside-cover' }, bookplate()));
}
