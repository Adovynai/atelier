// «Hald skjermen på» in work mode, shared by both rooms. What she asked for and what the browser
// actually granted are kept apart: the button only says the screen stays on while a lock is held.
// iOS drops the lock when the app goes to the background (camera, another app, locked phone); it is
// asked for again when the app is visible, and the button follows along.
import { h } from './ui.js';

let wanted = false, lock = null;
const buttons = new Set();
const label = () => (!wanted ? 'Hald skjermen på' : lock ? 'Skjermen held seg på' : 'Kunne ikkje halde skjermen på');
function redraw() {
  for (const b of buttons) {
    if (!b.isConnected) { buttons.delete(b); continue; }
    b.textContent = label();
    b.setAttribute('aria-pressed', String(wanted && !!lock));
  }
}

async function acquire() {
  try {
    const l = await navigator.wakeLock.request('screen');
    // Turned off again while the request was on its way (a quick double tap): let it go.
    if (!wanted) { l.release?.(); lock = null; redraw(); return; }
    lock = l;
    l.addEventListener?.('release', () => { if (lock === l) lock = null; redraw(); });
  } catch { lock = null; }
  redraw();
}
async function release() { const l = lock; lock = null; try { await l?.release?.(); } catch { /* already gone */ } redraw(); }

document.addEventListener('visibilitychange', () => { if (wanted && document.visibilityState === 'visible' && !lock) acquire(); });
// Leaving work mode lets the screen sleep again.
addEventListener('hashchange', () => { if (!location.hash.startsWith('#/arbeid')) { wanted = false; release(); } });

/** The button for the work-mode top bar, or null where the browser has no wake lock. */
export function wakeButton() {
  if (!('wakeLock' in navigator)) return null;
  const b = h('button', { class: 'link small wake', onclick: async () => { wanted = !wanted; if (wanted) await acquire(); else await release(); } });
  b.textContent = label();
  b.setAttribute('aria-pressed', String(wanted && !!lock));
  buttons.add(b);
  return b;
}
