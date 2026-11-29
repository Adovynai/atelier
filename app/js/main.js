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
import { clearToast } from './ui.js';
import { setAtelier, getAtelier } from './db.js';
import { ensureTechniques } from './techniques.js';
import { loadColourChoices } from './model.js';

// Routes: #/ (home), #/journal, #/recipes, #/plan, #/beads, #/arbeid, #/settings.
// Append /new (e.g. #/plan/new) to open the "new" form straight away.
const routes = { home, beads, journal, recipes, plan, settings, arbeid: work, exlibris, herbarium, garn };
// In Britas strikkestugu the same addresses open the knitting pages (so diary links, home cards etc. just work).
const knitRoutes = { recipes: knitPatterns, plan: knitProjects, arbeid: { render: (root, arg) => knitProjects.renderWork(root, arg) } };

async function route() {
  clearToast(); // a message belongs to the page it was shown on
  const [name, arg, ...rest] = location.hash.replace(/^#\/?/, '').split('/');
  const view = (getAtelier() === 'strikk' && knitRoutes[name]) || routes[name] || home;
  const root = document.getElementById('view');
  try {
    await view.render(root, arg, rest);
  } catch (err) {
    console.error(err);
    root.replaceChildren(h('p', { class: 'error' }, 'Noko gjekk gale: ' + err.message));
  }
  window.scrollTo(0, 0);
}

addEventListener('hashchange', route);
// Text size and season first, then the empty technique pages (once), then the page.
// «?rom=perler» (the NFC tag on the bead station) always opens that room.
const askedRoom = new URLSearchParams(location.search).get('rom');
getSettings()
  .then(async (s) => {
    if (askedRoom === 'perler' || askedRoom === 'strikk') {
      s = await saveSettings({ lastAtelier: askedRoom });
      history.replaceState(null, '', location.pathname + location.hash);
    }
    setAtelier(s.lastAtelier); applyLook(s);
  }).catch(() => {})
  .then(() => ensureTechniques().catch((e) => console.warn(e)))
  .then(() => loadColourChoices().catch(() => {}))
  .then(route);

// Ask the browser not to evict our data under storage pressure.
navigator.storage?.persist?.();

// Offline support. Skipped on localhost so caching doesn't interfere with development.
const isLocal = ['localhost', '127.0.0.1'].includes(location.hostname);
// Android/Chrome: keep the install prompt so the home page can offer its own «Installer» button.
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); window.__installPrompt = e; });
window.addEventListener('appinstalled', () => { window.__installPrompt = null; });

if ('serviceWorker' in navigator && !isLocal) {
  // updateViaCache 'none': always check the server for a new sw.js and assets.js.
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' });
  // When a new version takes over, reload once so old and new files are never mixed.
  let reloaded = false;
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (hadController && !reloaded) { reloaded = true; location.reload(); }
  });
}
