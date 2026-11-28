// Garn og pinnar (the knitting room's library). Placeholder until phase 2.
import { h, mount } from '../ui.js';
import { yarnBall, band } from '../motifs.js';

export async function render(root) {
  mount(root,
    h('a', { class: 'back', href: '#/' }, '‹ Heim'),
    h('h1', {}, 'Garn og pinnar'),
    band('wave'),
    h('div', { class: 'empty empty-yarn' }, yarnBall({ size: 120 }),
      h('p', {}, 'Her kjem garnhylla og pinnane dine.')));
}
