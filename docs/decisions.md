# Decisions log

## Decided
- Companion is a small custom web app, not Notion or no-code. Notion felt like a fancy spreadsheet.
- The NFC tag in the box opens the app URL on her phone.
- Requirements: phone-first, aesthetic, low-maintenance, private, usable without AI, not dependent on Mathieu after setup.
- Name: **L'atelier de Bia**, subtitle **Fleurs de perles**.
- UI language: Norwegian (Bokmål). Journal is called «Dagbok».
- **Visual theme: Herbarium** (chosen 28.11.2026 from five mockups in `docs/design/themes/`): squared paper, journal entries as numbered mounted plates (Pl. 1 = oldest) with photo corners and typed labels, index-card buttons, card-catalogue drawer for the library, cm ruler footer. Fonts IM Fell English + Courier Prime, self-hosted in `app/fonts/` (OFL) so they work offline. The other four mockups are kept so she can pick another later.
- Home page journal is photo-led; notes are shown only in the diary and on the individual post.
- Navigation: home page instead of tab bar. It shows the latest journal entries plus a button to the full journal, and buttons for new project, new recipe and the bead library.

- **v4 plan after ChatGPT review** (28.11, «Go ahead»): phases 1–3 implemented – data safety (ZIP backup, transactional restore, photos as Blobs, sanitized import, bundle revisions that never overwrite her edits), bead identity separate from tube position, project snapshots with per-component counters, and Arbeidsmodus.

## Proposed (implemented with a default, confirm with Bia)
- **Backup as ZIP** (data.json + bilder/) instead of one JSON file. Reminder when something has changed and the last export is more than 14 days old (was 30 days).
- **Arbeidsmodus** (`#/arbeid/<project>` or straight from a recipe): one component at a time, big counter, key figures with cm → g/beads, colour chips with tube positions, «Må kontrolleres» warnings, her note per component, «Hold skjermen på» (Wake Lock). Counters live only here and on the project page; no timers, no step-by-step checklist.
- **Readiness wording** is advisory: «Ingen kjente mangler» / «Bør sjekkes» / «Mangler noe», always with «Bare et råd – du kan begynne uansett».
- **Bead amounts are estimates**: a weight counts only until the level changes; otherwise «Et fullt rør rommer ca. X g» × level. Status texts say «trolig nok / trolig for lite», never «nok».
- **Shopping suggestions only from projects in progress** (not ideas); she adds what she actually wants to buy. Uncertain items (unregistered supplies, beads without amount) are folded under «Bør sjekkes».
- **Home buttons kept** as «Nytt prosjekt» / «Ny oppskrift» / «Bibliotek»; the «Pågår» card gets «Fortsett arbeidet».
- **Recipe editor** in the app (name, photo, colours with g per piece, components with key figures/instructions/pages/warnings). Editing a bundle recipe marks it as hers.
- **Finished project**: chooser «Ferdig – legg i dagboken» / «Ferdig – ikke nå»; «Lag en til» reuses snapshot and bead choices.
- Using up beads automatically when a project is finished (subtract recipe grams from tubes) – deferred until she has tried registering weights.
- **Stack**: static PWA, vanilla ES modules, no build step or dependencies. Rationale: nothing to maintain and nothing breaks if left alone for years.
- **Storage**: IndexedDB on the device only. Backup by exporting JSON from Settings, with a reminder after 30 days without an export.
  - Trade-off: no sync between devices. If she wants phone + tablet, revisit (options: file-based sync, or a tiny backend; both add maintenance).
- **Photos**: downscaled to max 1280 px JPEG and stored inline so the JSON backup stays self-contained. Each photo is roughly 150–300 kB.
- **Tube addressing**: rows A, B, C…, columns 1, 2, 3… (e.g. `C7`). Default grid is 6 × 10 = 60 tubes, adjustable in Settings.
- **Home layout**: latest entry as a large 4:5 photo with date/title overlay, next 3 as square thumbnails, entries without photo get a soft placeholder with the title. Tapping opens the post view (photo + notes; «Rediger» opens the form). Photo field is first in the entry form; small links to all projects / all recipes; settings + backup in the footer. Backup reminder appears 30 days after first use or last export.
- **Library** (home tile «Bibliotek»): two tabs, «Perler» (tube grid) and «Tråd og utstyr» (supplies list grouped by type: smykketråd, perletråd, floristtape, nåler, smykkedeler, verktøy, annet; each with thickness, colour, amount, level, storage). Recipes get a free-text «Tråd og annet utstyr» field rather than structured links to supplies.
- **Recipes**: grouped by collection, own detail page (photo, facts, video button, formatted steps). Pattern recipes are condensed in Norwegian with page references to the PDF; imported as a private bundle (`private/`, gitignored) because the patterns are licensed for personal use only.
- **Project from recipe**: «Lag prosjekt» on a recipe asks for quantity; checklist = the recipe's «##» sections (bouquet: one line per linked flower). The project shows bead needs (grams × quantity) per colour, matched to a tube (auto by name, changeable), compared with the tube's optional gram value; shortfalls can be added to the checklist.
- **Converter** (Bibliotek → Omregning): cm ↔ g ↔ bead count. Default 13 cm/g and 8 beads/cm for 2 mm (11/0), estimated from the Henri Purnell amounts; user-calibratable.
- **Starter supplies**: one tap adds the beginner guide's general materials with level «Ikke sjekket», so nothing shows as in stock until checked.
- **Supplies by type** (28.11): «+ Ny» first asks for the type; each type has its own fields. Tools: «Har» checkbox (Har / Mangler / Ikke sjekket) + storage, no amount or colour. Needles and findings: count instead of amount.
- **New project** (28.11): picker with recipes (recently used first, search, grouped by collection) as the default; «Start uten oppskrift» as the alternative. New projects from recipes start as «Idé».
- **Project views by status** (28.11): Prosjekter has tabs Pågår / Idéer / Ferdige. Idea page leads with readiness (Klar til å starte / Sjekk før start / Mangler noe) for beads and supplies, and a «Start prosjektet» button. Active page leads with progress, next step, checklist and linked journal photos; supplies are folded away. Finished projects are plates with the latest linked photo as cover, with «Gjenåpne».
- **Journal ↔ project link** (28.11): an entry can belong to a project («Hører til prosjekt», preset to the active project touched last). Ticking the last step offers to finish the project and opens a new journal entry linked to it.
- **Home: «Pågår» card** (28.11) between title and journal: project in progress touched last, next step, progress, latest linked photo; «+ N til pågår». Hidden when nothing is in progress. The photo-led journal stays.
- **Handleliste** (28.11), a library tab: own items (checklist) + live shortages derived from ideas and active projects (beads with grams missing, supplies not registered/low/empty, tools missing) + «Bør sjekkes» for tubes without a weight. Derived items clear themselves when the library is updated (no duplicate bookkeeping).
- **Recipes have structured supply needs** (`supplyNeeds`: type + thickness), matched against supplies so that «2 mm» never matches «1,2 mm». Added to the Henri Purnell bundle; her own recipes are checked on beads only until supplies are added.
- **Hosting**: GitHub Pages or Cloudflare Pages (free, HTTPS, no server).

## Open
- **Her phone (iPhone or Android)** – decides how the NFC tag should behave (see `nfc-and-hosting.md`).
- **Hosting address** (`<user>.github.io/…` vs own domain). Changing it later loses the data on the phone unless she exports and re-imports, so pick once.
- Confirm the defaults under «Proposed» with Bia: ZIP backup, Arbeidsmodus scope, home buttons, ideas excluded from shopping.
- Pattern ambiguities to check against the videos: lavender bud bead count (15 strung vs 10 per bud), wild grass tip (5 spikes vs 4 measurements), Garden Bouquet poppies (4 vs 5), anemone leaves (green beads not in materials list).
- Icon (Mathieu has his own `icons/icon.svg`; may want to match the Herbarium palette).
- Final tube layout and tube dimensions (drives both the grid default and the CAD model).
- NFC tag type and where it goes in the box (see `nfc-and-hosting.md`).

## Tested
- 28.11 (headless Chrome, 390 × 844): v3 → v4 migration with data; bundle import, re-import («ingenting nytt»), higher revision skips an edited recipe; `javascript:` video link and bad colour stripped; beads via grid with «Lagre og neste», weight cleared on level change; «Begynn å lage» → Arbeidsmodus counters, conversions, notes; work from recipe → «Lagre som prosjekt»; finish → journal; Finn perlene; shopping suggestions; ZIP export → restore in a fresh browser (all store counts match, photos shown); corrupt file leaves data unchanged; legacy v3 JSON import; app-copy download.
- Not yet tested on a real phone: install, offline, NFC, wake lock, storage persistence.

## Rejected
- Typed technique schema for recipes (loops, rows, frames as structured data): too heavy to enter by hand; components with free-text key figures cover it.
- Removing journal thumbnails from home or removing the «Regn om» tab (review suggestions): both are cheap and she uses the photos.
- «Recipe without project» as its own concept: working straight from a recipe in Arbeidsmodus covers it, with «Lagre som prosjekt».
- Corrections to the earlier description: links were not validated, restore was not transactional and all photos were loaded at once – all three fixed in v4.
- Opening the camera directly from «+ Skriv» (`capture`): on Android it removes the option to pick an existing photo. The default chooser already offers camera or gallery.
- Active project replacing the featured journal photo on the home page, or projects mixed into the journal list: rejected in favour of the compact card + journal link.
- Notion: works, but felt like a spreadsheet; not phone-first.
