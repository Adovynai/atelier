import { h } from './ui.js';
import * as home from './views/home.js';
import * as beads from './views/beads.js';
import * as journal from './views/journal.js';
import * as recipes from './views/recipes.js';
import * as plan from './views/plan.js';
import * as settings from './views/settings.js';
import * as work from './views/work.js';
import * as exlibris from './views/exlibris.js';
import * as herbarium from './views/herbarium.js';
import * as garn from './views/garn.js';
import * as knitPatterns from './views/knit-patterns.js';
import * as knitProjects from './views/knit-projects.js';
import { getSettings, saveSettings, applyLook } from './store.js';
import { clearToast, showSaveError } from './ui.js';
import { setAtelier, getAtelier } from './db.js';
import { ensureTechniques } from './techniques.js';
import { loadColourChoices } from './model.js';

// Routes: #/ (home), #/journal, #/recipes, #/plan, #/beads, #/arbeid, #/settings.
// Append /new (e.g. #/plan/new) to open the "new" form straight away.
const routes = { home, beads, journal, recipes, plan, settings, arbeid: work, exlibris, herbarium, garn };
// In Britas strikkestove the same addresses open the knitting pages (so diary links, home cards etc. just work).
const knitRoutes = { recipes: knitPatterns, plan: knitProjects, arbeid: { render: (root, arg) => knitProjects.renderWork(root, arg) } };

async function route() {
  clearToast(); // a message belongs to the page it was shown on
  const [name, arg, ...rest] = location.hash.replace(/^#\/?/, '').split('/');
  const view = (getAtelier() === 'strikk' && knitRoutes[name]) || routes[name] || home;
  const root = document.getElementById('view');
  let y = 0;
  try {
    // A view may ask to come back to a scroll position (the diary after an entry); otherwise the top.
    const r = await view.render(root, arg, rest);
    y = typeof r?.scrollY === 'number' ? r.scrollY : 0;
  } catch (err) {
    console.error(err);
    root.replaceChildren(h('section', { class: 'card error-card' },
      h('h1', {}, 'Noko gjekk gale'),
      h('p', {}, 'Sida kunne ikkje visast. Dataa dine er ikkje sletta.'),
      h('p', { class: 'small muted' }, String(err?.message || err)),
      h('div', { class: 'row' }, h('a', { class: 'button primary', href: '#/' }, 'Til framsida'), h('button', { onclick: () => location.reload() }, 'Prøv att'))));
  }
  window.scrollTo(0, y);
}

addEventListener('hashchange', route);
// Text size and season first, then the empty technique pages (once), then the page.
// «?rom=perler» (the NFC tag on the bead station) always opens that room.
const askedRoom = new URLSearchParams(location.search).get('rom');
const isIos = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const standalone = window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone === true;

/**
 * iPhone: the NFC tag always opens Safari, and Safari keeps its own, separate storage – her
 * library lives in the app on the home screen. So a tap on the tag in Safari shows the way there
 * instead of an empty app. («?handoff» shows this screen anywhere, for testing.)
 */
function nfcHandoff() {
  const room = askedRoom === 'strikk' ? 'Britas strikkestove' : "L'atelier de Bia";
  document.getElementById('view').replaceChildren(h('section', { class: 'handoff' },
    h('h1', {}, room),
    h('p', {}, 'Merket opnar Safari, men alt ditt ligg i appen på heimeskjermen.'),
    h('p', { class: 'handoff-step' }, 'Gå til heimeskjermen og trykk på ikonet «L\'atelier de Bia».'),
    h('p', { class: 'small muted' }, 'Har du ikkje lagt appen på heimeskjermen enno? Trykk «Bruk her likevel», så får du forklaringa på framsida.'),
    h('button', { onclick: () => { sessionStorage.setItem('safari-ok', '1'); startApp(); } }, 'Bruk her likevel')));
}

if (askedRoom && ((isIos && !standalone) || new URLSearchParams(location.search).has('handoff')) && !sessionStorage.getItem('safari-ok')) nfcHandoff();
else startApp();

function startApp() {
getSettings()
  .then(async (s) => {
    if (askedRoom === 'perler' || askedRoom === 'strikk') {
      s = await saveSettings({ lastAtelier: askedRoom });
      history.replaceState(null, '', location.pathname + location.hash);
    }
    setAtelier(s.lastAtelier); applyLook(s);
  })
  .then(() => ensureTechniques().catch((e) => console.warn(e)))
  .then(() => loadColourChoices().catch(() => {}))
  .then(route, storageTrouble);
}

/**
 * The phone's storage could not be opened. Never clear anything: explain, and offer to try again.
 * (Typical causes: private browsing, the phone is full, the app open in another tab during an update.)
 */
function storageTrouble(err) {
  console.error(err);
  document.getElementById('view').replaceChildren(h('section', { class: 'card error-card' },
    h('h1', {}, 'Appen får ikkje opna lageret sitt'),
    h('p', {}, 'Dataa dine er ikkje sletta – appen får berre ikkje tak i dei akkurat no.'),
    h('ul', {},
      h('li', {}, 'Lukk appen heilt (sveip han bort) og opne han att.'),
      h('li', {}, 'Er appen open fleire stader, til dømes i Safari og på heimeskjermen? Lukk den eine.'),
      h('li', {}, 'Er telefonen full? Frigjer litt plass og prøv att.')),
    h('p', { class: 'small muted' }, String(err?.message || err)),
    h('button', { class: 'primary', onclick: () => location.reload() }, 'Prøv att')));
}

// A save that fails (most often: the phone is full) must never pass unnoticed.
addEventListener('unhandledrejection', (e) => {
  const err = e.reason;
  if (!err || !/QuotaExceeded|UnknownError|AbortError|InvalidStateError|TransactionInactive/.test(`${err?.name} ${err?.message}`)) return;
  showSaveError(err);
});


// Ask the browser not to evict our data under storage pressure.
navigator.storage?.persist?.();

// Offline support. Skipped on localhost so caching doesn't interfere with development.
const isLocal = ['localhost', '127.0.0.1'].includes(location.hostname);
// Android/Chrome: keep the install prompt so the home page can offer its own «Installer» button.
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); window.__installPrompt = e; });
window.addEventListener('appinstalled', () => { window.__installPrompt = null; });

// «?sw=1» turns the offline cache on locally too, for the service-worker test.
const swWanted = !isLocal || new URLSearchParams(location.search).has('sw') || sessionStorage.getItem('sw') === '1';
if (new URLSearchParams(location.search).has('sw')) sessionStorage.setItem('sw', '1');
if ('serviceWorker' in navigator && swWanted) startUpdates();

/**
 * Updates never interrupt her. A new version is downloaded whole in the background and then
 * waits. It is switched in (one reload) only at a safe moment: no sheet open, not in work
 * mode, and either on the home page or when the app comes back after a while away.
 * Closing and reopening the app also switches it in.
 */
function startUpdates() {
  // updateViaCache 'none': always check the server for a new sw.js and assets.js.
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then((reg) => {
    let hiddenAt = 0;
    const safe = (cameBack) => {
      if (document.querySelector('dialog[open]')) return false;
      const name = location.hash.replace(/^#\/?/, '').split('/')[0];
      if (name === 'arbeid') return false;
      // The recipe and pattern editors are full pages, not sheets: never reload under them.
      if (/^#\/recipes\/(ny|ny-teknikk|new|[^/]+\/rediger)$/.test(location.hash)) return false;
      return cameBack || name === '' || name === 'home';
    };
    // A waiting worker that was asleep does not always get the first message: repeat a few
    // times while it is still waiting and the moment is still safe.
    let tries = 0;
    const tryActivate = (cameBack = false) => {
      if (!reg.waiting || !navigator.serviceWorker.controller || !safe(cameBack)) return;
      reg.waiting.postMessage({ type: 'activate-now' });
      if (tries++ < 8) setTimeout(() => tryActivate(cameBack), 1000); else tries = 0;
    };
    reg.addEventListener('updatefound', () => {
      const w = reg.installing;
      w?.addEventListener('statechange', () => { if (w.state === 'installed') tryActivate(); });
    });
    addEventListener('hashchange', () => tryActivate());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) { hiddenAt = Date.now(); return; }
      const away = hiddenAt && Date.now() - hiddenAt > 10 * 60 * 1000;
      reg.update().catch(() => {}); // look for a new version whenever she comes back
      tryActivate(away);
    });
    tryActivate();
    window.__swReg = reg; // for the test
  }).catch(() => {});
  // When a new version takes over, reload once so old and new files are never mixed.
  let reloaded = false;
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (hadController && !reloaded) { reloaded = true; location.reload(); }
  });
}
