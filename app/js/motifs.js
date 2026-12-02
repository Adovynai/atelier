// Knitting-chart ornaments for Britas strikkestove. Every motif is drawn as
// square stitch cells, exactly as it would be knitted, and coloured with
// currentColor so the theme decides the colour. All SVG here is generated
// from the fixed charts in this file, never from user data.
const NS = 'http://www.w3.org/2000/svg';

/** Eight-petal rose (Selburose), 17 × 17 stitches. */
function roseChart() {
  const N = 8, rows = [];
  for (let y = -N; y <= N; y++) {
    let r = '';
    for (let x = -N; x <= N; x++) {
      const a = Math.abs(x), b = Math.abs(y);
      const on = (a >= 1 && a <= 4 && a < b && b - a <= 4) || (b >= 1 && b <= 4 && b < a && a - b <= 4) || (a === 0 && b === 0);
      r += on ? '#' : '.';
    }
    rows.push(r);
  }
  return rows;
}

const CHARTS = {
  rose: roseChart(),
  // Border bands: one repeat each, tiled horizontally.
  zigzag: ['#.....', '.#...#', '..#.#.', '...#..'],
  diamond: ['...#....', '..#.#...', '.#...#..', '#..#..#.', '.#...#..', '..#.#...', '...#....'],
  wave: ['##......##......', '..##..##..##..##', '....##......##..'],
  lus: ['#...', '....', '..#.', '....'],
  // Small star for list bullets and the season mark.
  star: ['..#.#..', '...#...', '#.###.#', '.#####.', '#.###.#', '...#...', '..#.#..'],
};

function cells(chart, cell, ox = 0, oy = 0) {
  let d = '';
  chart.forEach((row, y) => [...row].forEach((c, x) => { if (c === '#') d += `M${ox + x * cell} ${oy + y * cell}h${cell}v${cell}h${-cell}z`; }));
  return d;
}

/** A single motif as an <svg> element. */
export function motif(name, { cell = 4, className = '', label = '' } = {}) {
  const chart = CHARTS[name];
  const w = chart[0].length * cell, hgt = chart.length * cell;
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${w} ${hgt}`);
  svg.setAttribute('width', w);
  svg.setAttribute('height', hgt);
  svg.setAttribute('class', `motif motif-${name} ${className}`.trim());
  if (label) { svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', label); } else svg.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS(NS, 'path');
  p.setAttribute('d', cells(chart, cell));
  p.setAttribute('fill', 'currentColor');
  svg.append(p);
  return svg;
}

/** A border band that repeats across the full width (CSS background), as a data URI with the given colour. */
export function bandStyle(name, color, cell = 3) {
  const chart = CHARTS[name];
  const w = chart[0].length * cell, hgt = chart.length * cell;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${hgt}" viewBox="0 0 ${w} ${hgt}"><path fill="${color}" d="${cells(chart, cell)}"/></svg>`;
  return `background-image:url("data:image/svg+xml,${encodeURIComponent(svg)}");background-repeat:repeat-x;height:${hgt}px`;
}

/** A divider element: a knitted border band. */
export function band(name = 'zigzag', { color = 'var(--band)', cell = 3, className = '' } = {}) {
  const el = document.createElement('div');
  el.className = `band band-${name} ${className}`.trim();
  el.setAttribute('aria-hidden', 'true');
  // CSS can't feed a custom property into a data URI, so read the computed colour.
  const resolved = color.startsWith('var(') ? getComputedStyle(document.documentElement).getPropertyValue(color.slice(4, -1)).trim() || '#893E36' : color;
  el.setAttribute('style', bandStyle(name, resolved, cell));
  return el;
}

/** Engraving-style ball of yarn with two crossed needles (for the bookplate and empty states). */
export function yarnBall({ size = 120, className = '' } = {}) {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 120 100');
  svg.setAttribute('width', size);
  svg.setAttribute('height', Math.round(size * 100 / 120));
  svg.setAttribute('class', `yarn-ball ${className}`.trim());
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = `
    <g fill="none" stroke="currentColor" stroke-linecap="round">
      <line x1="14" y1="88" x2="104" y2="14" stroke-width="2.4"/><circle cx="104" cy="14" r="3.6" fill="currentColor"/>
      <line x1="106" y1="88" x2="16" y2="14" stroke-width="2.4"/><circle cx="16" cy="14" r="3.6" fill="currentColor"/>
      <circle cx="60" cy="58" r="26" fill="var(--card)" stroke-width="1.6"/>
      <path d="M36 50c14-10 34-12 48-4M35 60c16-12 36-13 50-3M38 70c14-10 30-11 44-4" stroke-width="1"/>
      <path d="M48 34c-6 14-6 34 2 48M62 32c-8 16-7 36 2 52M75 37c-6 13-5 30 1 44" stroke-width="1"/>
      <path d="M84 68c8 4 12 10 18 12" stroke-width="1.2"/>
    </g>`; // fixed drawing from this file
  return svg;
}
