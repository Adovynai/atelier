// Small botanical line drawings, one per season (drawn for this app; no external
// assets). Restrained on purpose: a sprig beside the title, nothing that moves.
const NS = 'http://www.w3.org/2000/svg';
const DRAWINGS = {
  // Snowdrop: arching stem, three drooping petals, two narrow leaves.
  spring: `<path d="M30 92 C30 70 31 48 36 30 C39 20 45 16 50 18" fill="none" stroke="var(--season)" stroke-width="1.6"/>
    <path d="M30 92 C24 76 20 62 22 46" fill="none" stroke="var(--season)" stroke-width="1.4"/>
    <path d="M31 92 C36 78 40 66 40 54" fill="none" stroke="var(--season)" stroke-width="1.4"/>
    <path d="M50 18 C47 24 46 32 49 38 C52 32 52 24 50 18Z" fill="#FFFDF6" stroke="var(--sepia)" stroke-width="1"/>
    <path d="M50 18 C44 22 41 30 43 36 C47 32 49 25 50 18Z" fill="#FFFDF6" stroke="var(--sepia)" stroke-width="1"/>
    <path d="M50 18 C56 22 58 30 55 36 C52 32 51 25 50 18Z" fill="#FFFDF6" stroke="var(--sepia)" stroke-width="1"/>
    <path d="M48.5 37 C49 39 50 39 50.5 37" fill="none" stroke="var(--season)" stroke-width="1.2"/>`,
  // Cornflower: stem with slender leaves and a ragged blue head.
  summer: `<path d="M34 94 C34 74 36 52 40 30" fill="none" stroke="#5E7046" stroke-width="1.6"/>
    <path d="M35 70 C28 62 25 56 24 50" fill="none" stroke="#5E7046" stroke-width="1.3"/>
    <path d="M37 56 C44 50 47 44 48 38" fill="none" stroke="#5E7046" stroke-width="1.3"/>
    <path d="M40 30 C37 28 36 24 38 22 L40 25 L41 20 L43 24 L46 21 L46 25 L50 24 L47 28 C45 31 42 31 40 30Z" fill="var(--season)" stroke="var(--sepia)" stroke-width=".8"/>
    <path d="M38 31 C39 34 42 34 43 31" fill="#7C8A5A" stroke="var(--sepia)" stroke-width=".8"/>`,
  // Rose hips: woody branch with two oval hips and small leaves.
  autumn: `<path d="M20 92 C30 76 38 62 52 40" fill="none" stroke="var(--sepia)" stroke-width="1.6"/>
    <path d="M36 66 C42 64 46 60 48 56" fill="none" stroke="var(--sepia)" stroke-width="1.2"/>
    <ellipse cx="54" cy="34" rx="5" ry="7" transform="rotate(25 54 34)" fill="var(--season)" stroke="var(--sepia)" stroke-width=".8"/>
    <ellipse cx="50" cy="54" rx="4.4" ry="6.2" transform="rotate(40 50 54)" fill="var(--season)" stroke="var(--sepia)" stroke-width=".8"/>
    <path d="M56 27 L58 23 M55 27 L54 23 M57 28 L61 26" stroke="var(--sepia)" stroke-width=".8"/>
    <path d="M28 78 C22 74 21 68 24 64 C28 68 29 73 28 78Z" fill="#9A8A4A" stroke="var(--sepia)" stroke-width=".7"/>
    <path d="M42 54 C36 52 34 47 36 43 C40 46 42 50 42 54Z" fill="#9A8A4A" stroke="var(--sepia)" stroke-width=".7"/>`,
  // Hellebore with an evergreen sprig.
  winter: `<path d="M34 94 C34 76 36 58 42 40" fill="none" stroke="#4F6A4E" stroke-width="1.6"/>
    <path d="M30 94 C26 84 22 76 16 70 M22 80 L17 80 M21 84 L15 86 M25 78 L22 74" fill="none" stroke="#3F5A44" stroke-width="1.2"/>
    <g transform="translate(43 33)" stroke="var(--sepia)" stroke-width=".8" fill="#F3EEE6">
      <path d="M0 0 C-3 -9 3 -11 4 -3Z"/><path d="M0 0 C8 -6 11 1 4 4Z"/><path d="M0 0 C5 8 -1 11 -3 4Z"/>
      <path d="M0 0 C-9 5 -11 -2 -4 -4Z"/><path d="M0 0 C-7 -4 -6 -10 -1 -6Z"/>
      <circle r="2.2" fill="var(--season)"/>
    </g>`,
};

/** The sprig for the current season (as set on <html data-season>), or null when switched off. */
export function seasonSprig() {
  const season = document.documentElement.dataset.season;
  if (!DRAWINGS[season]) return null;
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 70 100');
  svg.setAttribute('class', 'season-sprig');
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = DRAWINGS[season]; // fixed strings from this file, never user data
  return svg;
}
