import { h, mount } from '../ui.js';
import { calibration, num } from '../model.js';
import { saveSettings } from '../store.js';

const CAL_DEFAULTS = { cmPerGram: 13, beadsPerCm: 8 };
import { libraryHeader } from './beads.js';

/** cm of strung beads ↔ grams ↔ number of beads, with editable calibration. */
export async function renderCalc(root) {
  let cal = await calibration();

  const field = (label, unit) => {
    const input = h('input', { type: 'number', min: 0, step: 'any', inputmode: 'decimal', placeholder: '0' });
    return { input, el: h('label', { class: 'calc-field' }, h('span', {}, label), h('div', { class: 'with-unit' }, input, h('em', {}, unit))) };
  };
  const cm = field('Lengde på tråden', 'cm');
  const g = field('Vekt', 'g');
  const n = field('Antall perler', 'stk');

  // Convert from whichever field was edited last.
  let source = 'cm';
  function update() {
    const val = (f) => parseFloat(String(f.input.value).replace(',', '.'));
    let lenCm;
    if (source === 'cm') lenCm = val(cm);
    else if (source === 'g') lenCm = val(g) * cal.cmPerGram;
    else lenCm = val(n) / cal.beadsPerCm;
    const set = (f, v, d) => { if (f.input !== document.activeElement) f.input.value = Number.isFinite(v) ? num(v, d).replace(',', '.') : ''; };
    set(cm, lenCm, 1);
    set(g, lenCm / cal.cmPerGram, 1);
    set(n, lenCm * cal.beadsPerCm, 0);
    meters.textContent = Number.isFinite(lenCm) && lenCm >= 100 ? `= ${num(lenCm / 100, 2)} m` : '';
  }
  for (const [key, f] of [['cm', cm], ['g', g], ['n', n]]) {
    f.input.addEventListener('input', () => { source = key; update(); });
  }
  const meters = h('p', { class: 'muted small calc-m' });

  const cpg = h('input', { type: 'number', min: 1, step: 'any', inputmode: 'decimal', value: cal.cmPerGram });
  const bpc = h('input', { type: 'number', min: 1, step: 'any', inputmode: 'decimal', value: cal.beadsPerCm });
  const saveCal = async () => {
    const c = parseFloat(cpg.value), b = parseFloat(bpc.value);
    await saveSettings({ cmPerGram: c > 0 ? c : CAL_DEFAULTS.cmPerGram, beadsPerCm: b > 0 ? b : CAL_DEFAULTS.beadsPerCm });
    cal = await calibration();
    update();
    savedNote.textContent = 'Lagret.';
    setTimeout(() => { savedNote.textContent = ''; }, 1500);
  };
  const savedNote = h('span', { class: 'muted small' });

  mount(root,
    libraryHeader('calc'),
    h('section', { class: 'card' },
      h('h2', {}, 'Omregning'),
      h('p', { class: 'muted small' }, 'Mønstrene måler i cm perler på tråden, men oppgir mengder i gram. Skriv inn én verdi.'),
      cm.el, g.el, n.el, meters),
    h('section', { class: 'card' },
      h('h2', {}, 'Kalibrering'),
      h('p', { class: 'muted small' },
        `Standard for 2 mm (11/0): ${CAL_DEFAULTS.cmPerGram} cm per gram og ${CAL_DEFAULTS.beadsPerCm} perler per cm – et grovt anslag ut fra mengdene i Henri Purnell-mønstrene (tilsvarer ca. 104 perler per gram). Perler varierer mellom merker, så tallene er omtrentlige. `,
        'Mer nøyaktig: tre 50 cm perler på tråden, vei dem og del 50 på vekten. Tell perlene på 5 cm og del på 5.'),
      h('div', { class: 'row' },
        h('label', {}, h('span', {}, 'cm per gram'), cpg),
        h('label', {}, h('span', {}, 'perler per cm'), bpc)),
      h('div', { class: 'row' }, h('button', { class: 'primary', onclick: saveCal }, 'Lagre kalibrering'), savedNote)),
  );
}
