// Every file the app needs. Used by the service worker (offline cache) and by
// "Last ned en kopi av appen". Classic script so both can load it.
self.APP_ASSETS = [
  './', 'index.html', 'manifest.webmanifest', 'icons/icon-32.png', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png', 'css/style.css', 'sw.js',
  'illustrations/garden-bloom.png', 'illustrations/knitting-watercolor.png', 'illustrations/garden-flourish.png', 'illustrations/knitting-flourish.png',
  'illustrations/bead-recipes.png', 'illustrations/bead-projects.png', 'illustrations/bead-library.png', 'illustrations/knit-patterns.png', 'illustrations/knit-projects.png', 'illustrations/knit-library.png',
  'illustrations/bead-inspiration.png', 'illustrations/bead-shopping.png', 'illustrations/knit-inspiration.png', 'illustrations/knit-shopping.png',
  'fonts/im-fell-english-latin-400-normal.woff2', 'fonts/alegreya-latin-400-normal.woff2', 'fonts/alegreya-latin-400-italic.woff2', 'fonts/alegreya-latin-700-normal.woff2', 'fonts/alegreya-sans-latin-400-normal.woff2', 'fonts/alegreya-sans-latin-400-italic.woff2', 'fonts/alegreya-sans-latin-700-normal.woff2', 'fonts/alegreya-sc-latin-400-normal.woff2', 'fonts/im-fell-english-latin-400-italic.woff2',
  'fonts/courier-prime-latin-400-normal.woff2', 'fonts/courier-prime-latin-400-italic.woff2', 'fonts/courier-prime-latin-700-normal.woff2',
  'fonts/LICENSE-IM-Fell-English.txt', 'fonts/LICENSE-Courier-Prime.txt', 'fonts/LICENSE-Alegreya.txt',
  'js/assets.js', 'js/main.js', 'js/selftest.js', 'js/bead-import.js', 'js/sync.js', 'js/video.js', 'js/wake.js', 'js/db.js', 'js/ui.js', 'js/store.js', 'js/model.js', 'js/photos.js',
  'js/zip.js', 'js/attachments.js', 'js/techniques.js', 'js/dedication.js', 'js/seasons.js', 'js/ateliers.js', 'js/motifs.js', 'js/sanitize.js', 'js/backup.js',
  'js/views/home.js', 'js/views/journal.js', 'js/views/recipes.js', 'js/views/recipe-edit.js',
  'js/views/plan.js', 'js/views/work.js', 'js/views/inspiration.js', 'js/views/exlibris.js', 'js/views/herbarium.js', 'js/views/garn.js', 'js/views/knit-patterns.js', 'js/views/knit-projects.js', 'js/knit.js', 'js/knit-import.js', 'js/shopping-core.js', 'js/used.js', 'js/views/beads.js', 'js/views/supplies.js',
  'js/views/shopping.js', 'js/views/calc.js', 'js/views/settings.js',
];
