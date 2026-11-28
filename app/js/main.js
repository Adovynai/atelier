import { h } from './ui.js';
import * as home from './views/home.js';
import * as beads from './views/beads.js';
import * as journal from './views/journal.js';
import * as recipes from './views/recipes.js';
import * as plan from './views/plan.js';
import * as settings from './views/settings.js';
import * as work from './views/work.js';

// Routes: #/ (home), #/journal, #/recipes, #/plan, #/beads, #/arbeid, #/settings.
// Append /new (e.g. #/plan/new) to open the "new" form straight away.
const routes = { home, beads, journal, recipes, plan, settings, arbeid: work };

async function route() {
  const [name, arg, ...rest] = location.hash.replace(/^#\/?/, '').split('/');
  const view = routes[name] || home;
  const root = document.getElementById('view');
  try {
    await view.render(root, arg, rest);
  } catch (err) {
    console.error(err);
    root.replaceChildren(h('p', { class: 'error' }, 'Noe gikk galt: ' + err.message));
  }
  window.scrollTo(0, 0);
}

addEventListener('hashchange', route);
route();

// Ask the browser not to evict our data under storage pressure.
navigator.storage?.persist?.();

// Offline support. Skipped on localhost so caching doesn't interfere with development.
const isLocal = ['localhost', '127.0.0.1'].includes(location.hostname);
if ('serviceWorker' in navigator && !isLocal) navigator.serviceWorker.register('sw.js');
