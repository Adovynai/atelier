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

- **Hosting** (28.11): GitHub Pages from the public repo `Adovynai/atelier`, published by `.github/workflows/pages.yml` (only `app/`, after `deploy-check.sh`). Address: **https://adovynai.github.io/atelier/**. A custom domain must be set up before Bia starts using the app, or her data stays behind on the old address.
- **v4 plan after ChatGPT review** (28.11, «Go ahead»): phases 1–3 implemented – data safety (ZIP backup, transactional restore, photos as Blobs, sanitized import, bundle revisions that never overwrite her edits), bead identity separate from tube position, project snapshots with per-component counters, and Arbeidsmodus.

- **Iteration 2** (28.11, second ChatGPT review, «assess before implementing»): implemented as described under «Proposed (iteration 2)». Schema v5.

- **Usability pass** (28.11, Mathieu's functional review, approved):
  - Home tiles are now **Oppskrifter · Prosjekter · Bibliotek**, with «Inspirasjon · Handleliste» as links. «Nytt prosjekt» and «Ny oppskrift» are gone from home: starting happens from a recipe («Begynn å lage»), Prosjekter «+ Ny» or an inspiration entry; recipes mostly arrive as files.
  - **Oppskrifter «+ Ny»** offers «Legg til oppskrifter fra fil» (default path) or «Skriv inn selv». That import accepts recipe files only and refuses backups. Innstillinger's button is now «Gjenopprett sikkerhetskopi» (still accepts recipe files, but no longer advertised for it).
  - **Readiness is hidden until there is something to compare with**: no readiness line, inspiration hint or «Bruk det jeg har» until at least one bead is registered; thread/tools are not checked until at least one supply is registered.
  - **Arbeidsmodus «+ Bilde i dagboken»** (linked to the project) without leaving the work view.
  - **«Angre»** only after a typed number or a tap that completes a part (not after every tap).
  - **Preset bead colours** (21 swatches) in the bead form; tapping one also fills an empty colour name.
  - **Diary search** (search field on Dagbok: title, notes, date, project name), with «Søk også i oppskrifter og notater» opening the recipe search with the same words (`#/recipes/sok/<ord>`). Messages (toasts) disappear when she changes page.
  - **Teknikkheftet filled** (recipe pack version 4): Grunnramme and Løkker med runder written from her patterns (Anemone, Tistel, Krysantemum; Forglemmegei, Smørblomst, Eukalyptus) with page references; Forsterkning written from general guides (Bead & Blossom «Lesson Six: Lacing», beadflora.com «5 ways to lace») and labelled «Generell beskrivelse – ikke fra mønstrene dine». Parts now also link to Grunnramme / Løkker med runder (keyword-based). After import no technique page is empty; she can edit all of them.
  - **Update bug fixed** (28.11): the offline cache filled new versions from the browser's HTTP cache (GitHub Pages allows 10 min), so an update could be stored with old files and the app looked reverted. Now: files are fetched fresh when a version installs (`cache: 'reload'`), network first with the stored copy as fallback (offline or > 3 s), `updateViaCache: 'none'`, and one automatic reload when a new version takes over. Reproduced and verified with a simulated 10-minute HTTP cache.
  - **Arbeidsmodus → prosjektet**: top link «‹ Prosjektet» (or «‹ Oppskriften» when working straight from a recipe) kept on one line, plus a «Til prosjektsiden – <navn>» button at the bottom.
  - Not code: set up her phone before Christmas (install, import recipes, register beads while filling the tubes, set tube capacity).

## Britas strikkestove (the knitting room) – decided 28.11
- **Concept:** one app, two rooms (L'atelier de Bia for beads, Britas strikkestove for knitting), shared infrastructure, separate data. The combined book «Med hjarte og hender» is the only place they meet.
- **Bead atelier preserved:** tag the current version before the knitting work is merged (`perler-v1`); the knitting work lives on a branch until it is ready.
- **Language:** Nynorsk is Bia's preferred language → the knitting room is in Nynorsk. (Open: whether the bead room and shared screens should follow – see below.)
- **No AI in the app.** Yarn and patterns arrive as import files made outside the app (as with recipes); label photos are stored with the yarn.
- **Yarn in two levels:** product (optional, reusable) + stock record per colour and dye lot (grams primary, metres calculated). Shown as three levels.
- **Interchangeable needles:** one set per system (tips + cables), no cross-system compatibility.
- **NFC:** only the bead station has a tag; it opens the bead room (`?rom=perler`). The knitting room has no tag.
- **Video:** click-to-load embeds (nothing loads from YouTube until tapped), link when offline. Both rooms.
- **Names:** «Britas strikkestove»; combined book «Med hjarte og hender».
- **Dedication (kept verbatim):** «Må aldri tråden slitna som bind våre hjarto saman.»
- **Visual direction (phase 0, for review):** Alegreya / Alegreya Sans / Alegreya SC (OFL, bundled), wool/madder/indigo/moss/walnut palette, ornaments drawn as real knitting charts (Selburose, border bands, «lus» dots), diary pages with stitched edge and a yarn tag, seasons change only the band colour.
- **Phase 1 done (foundation):** schema v6; shared stores (recipes, projects, journal, inspiration, notes, shopping) carry `atelier` (missing = bead room). Reads are filtered by room *inside* `db.all`, new records are stamped with the room inside `db.put` – views cannot leak data between rooms. Backups export and restore both rooms (`db.allRaw`); restore reloads the app so its settings take effect. Room switch on the home page (hidden until strikkestova is ready, except inside it). Knitting room home, ex libris and placeholder library. Recipe generator (`private/tools/`) and regression tests (`scripts/tests/`) now in the repo.

## Proposed (iteration 2 – implemented, confirm with Bia)
- **Inspiration replaces «idé» projects** (confirmed by Mathieu 28.11). «Til inspirasjon» (Prosjekter → Inspirasjon): title, photo, link, note, date, optional recipe. No needs, shopping or readiness of its own; a linked recipe shows *its* readiness as a hint. «Begynn å lage» creates an active project (`inspirationId` back-link). Old idea projects are migrated (DB upgrade and old backups). Projects now only have Pågår / Ferdig.
- **Readiness lives on the recipe** (for one piece, using the bead choices of the latest project from that recipe). «Ikke registrert» now counts as «Bør sjekkes», not «Mangler» (unregistered ≠ missing); this also moves unassigned beads from shopping suggestions to «Bør sjekkes».
- **«Bruk det jeg har»**: filter on the recipe list, three groups (Ingen kjente mangler / Bør sjekkes / Mangler noe). The fourth suggested group («could be made with substitutions») was dropped: it requires ranking colours. A bead used for that colour before is shown as a hint only.
- **Substitution picker** replaces the bead dropdown: beads used for this role before (derived from project assignments – no separate substitution store), same size, then others; never ranked by colour; choosing is the confirmation. No shape/transparency fields.
- **Teknikkheftet**: technique pages are recipes with `kind: 'technique'` (French Beading 101 included), shown in a section of Oppskrifter. The app creates six empty pages once (Grunnramme, Løkker og løkkesett, Løkker med runder, Forsterkning, Montering og feste til stilken, Stilk: floristtape og brodergarn) marked «Ikke skrevet ennå». Verified text comes from the private Henri Purnell pack (revision 3: Løkker og løkkesett, Montering, Stilk, Perlespiss, Trådpigg, Perlespinner – condensed from the guide). Grunnramme, runder and forsterkning stay empty: no general description in her source. Parts link to techniques (`components[].techniques`); in the pack these links are set by keyword and may need correcting.
- **Personal state in settings** (favourites, recently viewed, reading position per recipe and per Arbeidsmodus, text size, season on/off): bundles never write settings. Reading position stores a part id, not a scroll offset. Projects remember `workComp` (part id) as well as the index.
- **Counters**: «Angre» toast after every change (restores the exact previous value); tap the number to type how many are done (clamped 0–total). «Ikke ferdig ennå» cancels the finish dialog.
- **«Lag en kopi»** on active projects and «Lag en til» on finished ones are the same function: keeps snapshot, bead choices, own steps (unticked) and notes; resets counters, journal links, bouquet use, collection.
- **Blomstersamlingen**, as an extension of finished projects: optional «Hold oversikt» per project, she records only «gitt bort». «I bukett» is derived from bouquet projects' `uses` (via «Bruk ferdige» on a bouquet part), so nothing is counted twice. Ferdige → Samlingen sums per flower; «Legg til blomster» creates a finished project for flowers made outside the app.
- **PDF attachments**: own store, one record per file (SHA-256 id, never duplicated) listing its recipes, so bundles can't break links. Attaching one guide offers to link all recipes with the same `sourceFile` (set in the pack). Opened in the browser's viewer (new tab) or handed to another app via the share sheet; download as fallback. Backups leave PDFs out by default (checkbox to include); links survive, and re-attaching the same file restores them all.
- **Herbarium** (`#/herbarium`): whole journal / one year / date range / chosen entries; cover, optional ex libris page, contents, one A4 plate per entry (plate numbers from the whole journal), optional notes and recipe line. Browser printing with `@page A4`; plus «Lagre som fil» – one self-contained HTML (fonts and photos embedded) that opens anywhere.
- **Plate image**: Canvas, 1500 px wide, photo aspect preserved, notes off by default; share sheet, download fallback.
- **Seasons**: one small line drawing by the title and a slightly different accent on the home page; functional screens unchanged; switch in Innstillinger.
- **Ex libris**: tap the title or the footer link; optional page in the herbarium. Wording decided 28.11 («Pour toutes les fleurs que tu feras naître, et qui jamais ne faneront. / Pour toi, ma fleur éternelle. / Avec tout mon amour. / Noël 2026»), in `app/js/dedication.js`.
- **Shopping list**: «Kopier handleliste» / «Del handleliste» – her unticked items; suggestions only if her list is empty, marked «Forslag (ikke bekreftet)».
- **Search** on the recipe page also searches her notes, diary, projects and inspiration (case-, accent-tolerant; «å» kept distinct).
- **Deferred**: physical accessories (out of scope).

## Proposed (iteration 1 – implemented with a default, confirm with Bia)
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

## Open
- **Her phone (iPhone or Android)** – decides how the NFC tag should behave (see `nfc-and-hosting.md`).
- Confirm the defaults under «Proposed» with Bia: ZIP backup, Arbeidsmodus scope, home buttons, ideas excluded from shopping.
- Pattern ambiguities to check against the videos: lavender bud bead count (15 strung vs 10 per bud), wild grass tip (5 spikes vs 4 measurements), Garden Bouquet poppies (4 vs 5), anemone leaves (green beads not in materials list).
- ~~Icon (Mathieu has his own `icons/icon.svg`)~~ – replaced 30.11, see below.
- Final tube layout and tube dimensions (drives both the grid default and the CAD model).
- NFC tag type and where it goes in the box (see `nfc-and-hosting.md`).

## Tested
- 28.11 (headless Chrome, 390 × 844): v3 → v4 migration with data; bundle import, re-import («ingenting nytt»), higher revision skips an edited recipe; `javascript:` video link and bad colour stripped; beads via grid with «Lagre og neste», weight cleared on level change; «Begynn å lage» → Arbeidsmodus counters, conversions, notes; work from recipe → «Lagre som prosjekt»; finish → journal; Finn perlene; shopping suggestions; ZIP export → restore in a fresh browser (all store counts match, photos shown); corrupt file leaves data unchanged; legacy v3 JSON import; app-copy download.
- 28.11 iteration 2 (headless Chrome 390 × 844 / 360 × 740): v4 → v5 migration in place (idea project → inspiration, data kept, technique pages seeded); restore of a v4 ZIP and of a legacy JSON with an idea project; favourites, recently viewed, reading position + «Til start», text size persisted (no horizontal overflow at «Ekstra stor»); note search; «Bruk det jeg har»; inspiration from recipe and standalone (javascript: link dropped); counter «Angre» and typed count; substitution picker incl. history; «Lag en kopi»; collection (given away, bouquet use 3 of 4, numbers consistent in project, bouquet and Samlingen); shopping list copied to clipboard; PDF attach (7 recipes linked, non-PDF rejected), page link in Arbeidsmodus; backup with/without PDFs, restore both, re-attach restores links; herbarium preview (5 pages), printed PDF (A4) and HTML file (fonts + photos embedded); plate image 1500 × 2062; ex libris; season sprig. No JavaScript errors.
- Not yet tested on a real phone: install, offline, NFC, wake lock, storage persistence; iteration 2: PDF opening in the home-screen app (iOS especially), printing/«Lagre som PDF» from the phone, share sheet with files, clipboard, font rendering in the plate image, backups of ~40 MB with PDFs.

## Rejected
- Typed technique schema for recipes (loops, rows, frames as structured data): too heavy to enter by hand; components with free-text key figures cover it.
- Removing journal thumbnails from home or removing the «Regn om» tab (review suggestions): both are cheap and she uses the photos.
- «Recipe without project» as its own concept: working straight from a recipe in Arbeidsmodus covers it, with «Lagre som prosjekt».
- Corrections to the earlier description: links were not validated, restore was not transactional and all photos were loaded at once – all three fixed in v4.
- Opening the camera directly from «+ Skriv» (`capture`): on Android it removes the option to pick an existing photo. The default chooser already offers camera or gallery.
- Active project replacing the featured journal photo on the home page, or projects mixed into the journal list: rejected in favour of the compact card + journal link.
- Notion: works, but felt like a spreadsheet; not phone-first.

## Heile appen på nynorsk – 28.11
- Både perlerommet og felles skjermar er på nynorsk (Bia sitt føretrekte språk). Dato i `nn-NO`, `lang="nn"`.
- Kode-ID-ar er uendra: `tk-runder`, `tk-forsterkning`, ZIP-mappa `bilder/`, filnamnet `atelier-sikkerhetskopi-….zip`.
- «Forsterkning» heiter «Forsterking» (nynorskforma).
- Strikkestove-dedikasjonen er signert «Jol 2026»; perlerommet held på «Noël 2026».
- Oppskriftspakken er revisjon 5 (bundleVersion 5): teksten blir konvertert med `private/tools/nynorsk.py` i generatoren. Fargenamna i pakken følgjer dei nynorske førehandsfargane (kvit, grøn).

## Garn og pinnar – 28.11
- Biblioteket i strikkestova har tre faner: Garn (garntype → fargar med fargeparti og mengd i nøste/gram/meter, ± eitt nøste), Pinnar (sett med utskiftbare tuppar som eitt sett med tuppar og kablar; faste rundpinnar, strømpepinnar, rette pinnar, heklenåler; visning «Etter storleik») og Utstyr.
- `supplies` er no delt mellom romma (som oppskrifter og dagbok): perleutstyr utan `atelier`, strikkeutstyr med `atelier: 'strikk'`.
- Romvelgjaren (HERBARIUM · STRIKKESTOVE) visest no alltid, òg i perlerommet.

## Mønster, prosjekt og strikkemodus – 28.11
- I strikkestova opnar same adresser (`#/recipes`, `#/plan`, `#/arbeid`) strikkesidene, så lenker frå dagbok og heimeside fungerer i begge rom.
- Mønster: storleikar, garn med mengd per storleik (gram eller nøste, valfritt kopla til garnhylla), pinnar, mål, delar med valfri tekst, PDF, eigne notat. Tal for alle storleikar i teksten («88 (96) 104» / «88-96-104») blir viste med talet for vald storleik utheva.
- «Kan strikkast med det eg har»: garn (gram i garnhylla mot mengd for storleiken) og pinnar (storleik finst som tupp eller fast pinne).
- Prosjekt: kopi av mønsteret, storleik, farge frå garnhylla per garn, delar som blir kryssa av, notat, innlegg i strikkeboka.
- Strikkemodus: stor omgangsteljar per del, ekstra teljarar (valfri rapportlengd, kan følgje omgangsteljaren), påminningar «kvar N. omgang», teksten for delen med storleiken utheva, PDF, hald skjermen på.
- Perlerør: fast 23 g 11/0 per fullt rør; innstillinga er fjerna. Overslaget gjeld berre perler som står i stasjonen.
- Ikkje gjort (steg 3): setje av garn til prosjekt og trekkje frå garnhylla når det er ferdig.

## Mønster og garn frå fil – 29.11
- «+ Nytt mønster» og «+ Nytt garn» gjev tre val: Hent frå fil, Lim inn tekst, Skriv inn sjølv (same mønster som «+ Ny» i herbariet).
- Fila/teksten er JSON laga av ChatGPT eller Claude frå mønster-PDF-en eller eit bilete av garnbanderolen. Appen brukar ingen KI sjølv; han tilbyr berre instruksjonen («Kopier instruksjonen») og les svaret. «Lim inn tekst» er med fordi det er enklare enn å lagre ei fil på telefonen.
- Lesaren tolererer tekst og ```json-blokker rundt JSON-en, og nokre norske feltnamn. Garn i mønsteret blir kopla til garn i garnhylla med same namn.
- Garnbanderole: finn eller lagar garnet, spør kor mange nøste, og legg dei til same farge og parti viss det finst frå før.
- Format og instruksjonar: `app/js/knit-import.js` (PATTERN_PROMPT, YARN_PROMPT).

## Handleliste i begge rom – 29.11
- Same handleliste i perlerommet og strikkestova (`views/shopping.js`, `shopping-core.js`): faste linjer gruppert per pågåande prosjekt (med «Sjekk på nytt»), inspirasjon (samanfalda), «Anna» og «Utstyr som manglar».
- Når eit prosjekt startar, spør appen kva som manglar (alt kryssa av). Når eit mønster/ei oppskrift blir lagra til inspirasjon, same spørsmål, men ingenting kryssa av. Linjer frå inspirasjonen flyttar over til prosjektet når det blir starta.
- Garn blir runda opp til heile nøste; har ho fargen frå før, står partiet på linja («helst parti …»).
- Avkryssing: garn kan leggjast i garnhylla (farge, parti, nøste førehandsutfylt), pinnar i pinnane, perler merkast fulle. «Berre kryss av» endrar ingenting i biblioteket.
- Ferdig/sletta prosjekt eller sletta inspirasjon: spør om ukjøpte linjer skal fjernast.
- Dei gamle, stadig utrekna «Forslag frå pågåande prosjekt» i perlerommet er erstatta av dette.

## Perlefarge-søk og materialar i ferdige prosjekt – 29.11
- Fargesøket (perle til ein farge i oppskrifta) jamfører no ord for ord og godtek både nynorsk og bokmål (grøn/grønn, kvit/hvit, raud/rød, svart/sort …), deler samansetningar («lysegrønn» = «lys grøn»), og finn «Grønn matt» for «grøn». Eksakt namn går føre; ved likt treff vinn perla med mest att.
- Når ho vel perle til ein farge i eit prosjekt, hugsar appen valet (innstillinga `colourChoices`) og brukar same perle neste gong ei oppskrift har den fargen.
- Nytt felt «Kjøpt hos» på perler og garnfargar.
- Ferdige prosjekt viser «Perler/Garn og pinnar som vart brukte» med alt biblioteket veit (merke, kode, storleik, overflate, parti, kjøpt hos, fiber, vask, notat …). Detaljane blir frosne inn i prosjektet når det blir ferdig, så dei står att sjølv om garnet eller perla seinare blir sletta.
- Datoar: `['nn-NO', 'nb-NO']` som reserve der nettlesaren ikkje kan nynorsk.

## Rydding, Strikkeboka – 29.11
- Handlelista: «Fjern kjøpte» per gruppe og for heile lista; avkryssa linjer forsvinn av seg sjølv etter eit døgn.
- Garnhylla: når ein farge blir talt ned til 0, spør appen om han skal fjernast. «Fjern tomme fargar» på garnsida. Garn utan noko att ligg samla under «Brukt opp» nedst, med «Fjern alle».
- Perlebiblioteket: tomme perler i røra blir ståande (røret har fast plass); tomme perler utanfor stasjonen kan fjernast med «Fjern tomme».
- Utskrift av dagboka i strikkestova heiter «Strikkeboka» og er laga som ei hyttebok: linfarga sider, bilete festa med teip, notat på linjer, selburose og bordar, strikkestove-ex libris (Jol 2026), «Nr.» i staden for «Pl.» (òg i dagbokslista). Under namnet: mønster, storleik og garn.

## «Med hjarte og hender» – 29.11
- Felles bok for begge rom, i datorekkjefølgje, valet «Med hjarte og hender – perler og strikking saman» på utskriftssida i begge rom (berre når det finst innlegg i begge).
- Variant A (felles album) med C-detaljar: rolege kremfarga sider med biletet først; kvar side merkt med kvisten (perler, sepia) eller selburosa (strikking, raud). Framside og ex libris-side på linbakgrunn med ein namneklede-bord som vekslar mellom perler og strikka maskar. Dei to ex libris står side om side.
- Kvart innlegg beheld nummeret frå sitt rom («Herbarium pl. 12», «Strikkeboka nr. 4»). Ei skiljeside for kvart år når boka går over fleire år.

## Brukarvennlegheit – 29.11
- Tomt bibliotek gir ikkje «Manglar noko»: perler blir berre jamførte når det finst perler i biblioteket, garn berre når det finst garn, pinnar berre når det finst pinnar (same regel som for tråd og utstyr frå før). Då kjem heller ikkje handleliste-spørsmålet når ho startar eit prosjekt før ho har registrert noko.
- ~~«Kom i gang» på framsida~~ – fjerna 30.11 (Mathieu: forstyrrande; han legg inn oppskrifter og utstyr før gåva blir gitt).
- «Legg appen på heimeskjermen» når appen er opna i nettlesaren: eiga forklaring for iPhone (Del → «Legg til på Hjem-skjerm», med åtvaring om at data i Safari ikkje blir med over) og Android (Chrome-menyen, eller ein «Installer»-knapp når Chrome tilbyr det). Kan skjulast.
- Alle stadfestingar og meldingar er appens eigne ark i staden for nettlesarens boksar, med tydelege verb («Slett»/«Behald», «Fjern»/«Behald»); slett-knappen er raud. (`confirmDialog`, `alertDialog` i `ui.js`. Under automatiske testar fell dei tilbake til nettlesarens boksar.)
- Oppskrift- og mønstersida: «Byrj å lage/strikke» er den einaste store knappen. «Finn perlene» og «▶ Sjå videoen» står i ei rad under; «Lagre til inspirasjon» og «Prøv i arbeidsmodus utan prosjekt» er små lenkjer.
- Små ting: fanene i biblioteket får plass til «Handleliste»; tomt mønsterbibliotek viser vegen til «Hent frå fil»; «Strikkefastleik», «annleis», «inspirasjonar», «PDF-ar», «prosjektsida». Oppsummeringa før gjenoppretting tel òg garn og pinnar.

## Tryggleik og pålitelegheit (gjennomgang frå ChatGPT) – 29.11
Gjennomgangen er vurdert punkt for punkt; dette er det som er endra. Val tekne av Mathieu: åtvar (ikkje avvis) når bilete manglar, spør om fila vart lagra, oppdater automatisk på eit trygt tidspunkt, bindestrek-storleikar berre med 3+ storleikar og aldri tankestrek, garn per farge på tvers av parti med merknad, teljarar flyttar seg med den faktiske endringa og spør ved nullstilling, framhaldssider ved utskrift, iPhone.

**Tryggleikskopiar**
- Ein kopi med manglande eller feil type innhald (t.d. `journal` som ikkje er ei liste, dobbel id) blir avvist før noko blir endra. Ein tom kopi krev eiga stadfesting.
- ZIP-fila blir sjekka: CRC for kvar fil, grenser, unike namn. Skadd `data.json` = avvist. Skadde/manglande bilete og PDF-ar blir talde og nemnde før ho vel å hente fram.
- Grensene i reinsinga er langt over det appen sjølv lagar (lange notat 200 000 teikn, 500 teljarar, 2000 påminningar); alt som likevel blir korta, blir talt og nemnt. Rundtur-test (s10) for alle lager.
- Kopien blir lesen i éin transaksjon. «Sist eksportert» blir berre sett når ho svarar ja på «Fekk du lagra fila?».
- «Lagre ein kopi først» før gjenoppretting tek alltid med PDF-ane og spør om fila vart lagra; nei → spør om ho vil halde fram.
- Ved gjenoppretting blir PDF-ar som alt ligg på telefonen, behaldne når kopien berre har lenkja.
- «Endra sidan sist kopi» blir sett i same transaksjon som endringa (ikkje med tidtakar), og ikkje av sjølve gjenopprettinga.

**Oppdateringar**
- Service workeren hentar ein heil versjon inn i sitt eige mellomlager og serverer berre frå det (cache først), så gammal og ny kode blir aldri blanda. Berre `atelier-*`-mellomlager blir sletta (adressa er delt med andre sider).
- Ny versjon ventar. Han blir teken i bruk (éin omlasting) når ingen ark er opne, ho ikkje er i arbeidsmodus, og ho anten er på framsida eller kjem tilbake til appen etter meir enn 10 minutt; elles neste gong appen blir opna. Chrome held av og til att aktiveringa når den gamle versjonen har førespurnader i gang – då kjem den nye ved neste opning (s11 godtek begge).
- `scripts/check-release.py` (køyrer først i testane): alle filer i `assets.js`, og ny `CACHE` når `app/` er endra.
- Lageret kan ikkje opnast → eiga side med kva ho kan gjere og «Prøv att»; ingenting blir sletta. Lagring som feilar (t.d. full telefon) gir ei tydeleg melding.

**Lagring, bilete, skjema, teljarar**
- Bilete blir skifta i same transaksjon som posten (nytt bilete, post, sletting av det gamle): `photoChange()` i `photos.js`. Gjeld dagbok, inspirasjon, garn, fargar, mønster, oppskrifter og teknikkar.
- `formDialog({ onSave })`: arket står ope med teksten til lagringa har gått bra, viser «Lagrar …», og seier frå (utan å miste noko) om det feilar. Brukt for dagboksinnlegg.
- Teljarar som følgjer omgangane, flyttar seg med den faktiske endringa (ikkje under 0), òg når ho skriv inn eit tal. «Nullstill» spør om dei òg skal til 0. Lagringa går i kø; feilar ho, står det på teljarkortet med «Prøv att».
- Dato i dagboka er lokal dato (ikkje UTC). Databasen koplar seg til på nytt etter ei oppgradering i ein annan fane. Bilete-URL-ar er avgrensa (120).

**Garn, pinnar, perler, handleliste**
- Pinnar: type (rund/strømpe/rette/heklenål, lese frå namnet) og lengd tel. Heklenål gjeld berre for heklenål. Utskiftbare tuppar utan kjend kabel, annan lengd og rundpinne i staden for strømpepinnar gir «Bør sjekkast» med grunn.
- Garn: blir rekna per farge (alle parti av same farge saman, med «fleire fargeparti – sjekk»), aldri summert over fargar. Fleire garnliner på same farge deler han (behova blir lagde saman). Garn funne berre på delnamn gir «Bør sjekkast – er det same garnet?».
- Handlelista: éi line per ting (same farge, same pinne), mengda er det som manglar for alle linene saman. «Sjekk på nytt» oppdaterer mengdene på liner som framleis trengst.
- Perler: automatisk forslag berre blant perler i storleiken oppskrifta ber om (11/0 om ikkje anna står). Hennar eigne val gjeld alltid.

**Rom og import**
- `db.get`/`db.del` følgjer rommet; `db.put` held på rommet til ein eksisterande post (avgjort i transaksjonen). `getRaw`/`allRaw` for kopi, felles bok og kontrollar.
- Oppskriftspakkar kan ikkje overskrive ein post i strikkestova, eit strikkemønster eller ein teknikk med ei vanleg oppskrift (og omvendt); doble id-ar i pakken = avvist.
- Storleikar i tekst: bindestrek/skråstrek berre med 3+ storleikar, aldri tankestrek («4–6 cm»); ei parentesrekkje blir berre korta når det er nøyaktig eitt tal for mykje.
- Import av mønster åtvarar når mengder/mål ikkje passar med talet på storleikar. Mønster-/garnfiler over 3 MB eller med meir enn 50 mønster blir avviste.
- Id-ar som `__proto__`, `constructor`, `toString` blir aldri godtekne. Frosne materialar blir viste berre med rett form, lenkjer gjennom `safeUrl`, fargar gjennom `safeColor`.

**Utskrift og NFC**
- Lange notat held fram på eigne sider i same stil (løpande topp og fot, «… – framhald»), i alle tre bøkene og i den lagra fila. Ingenting blir klipt.
- iPhone: NFC-merket opnar alltid Safari, som har sitt eige lager. Opna i Safari (ikkje frå heimeskjermen) viser merket ei side som peikar til ikonet på heimeskjermen, med «Bruk her likevel». Må prøvast på telefonen. Alternativ som òg skal prøvast (sjå `docs/nfc-and-hosting.md`): ein Snarvegar-automasjon («NFC» → opne appen), som skal opne heimeskjerm-appen direkte.

**Ikkje endra (med grunn)**
- #12 store arkiv: ingen målt grense; kopien unngår ekstra kopiar, viser storleiken, og feil blir melde med råd om å ta kopien utan PDF-ar. Må prøvast på telefonen med eit stort bibliotek.
- Ingen eigen brytar for å skru av storleiksmarkering; originalteksten står i `title` og alle verdiane står i parentes ved sidan av.

## Før telefontesten – 30.11
- «Sjekk telefonen» under Innstillingar → Om appen: versjon, heimeskjerm, fråkopla filer, lagring av bilete (skriv og slettar eit testbilete), nedskalering, varig lagring, plass, siste kopi, «hald skjermen på», deling. Resultatet kan delast. Gjer testen på telefonen hennar til ti minutt (sjå `docs/phone-test.md`).
- Bilete som `createImageBitmap` ikkje kan lese, blir lesne via `<img>` (HEIC og andre format på iPhone).
- Mindre minne ved kopi: bilete og PDF-ar går inn i ZIP-fila som blobane sjølve (berre CRC blir rekna på førehand), og ved gjenoppretting blir dei skorne ut av den valde fila i staden for å kopierast.
- `scripts/pre-push`: ein push til `main` publiserer, så kroken spør («ja») og køyrer release-sjekken mot det som alt er publisert. Testane kan køyrast i WebKit med `BROWSER=webkit`.

## WebKit – 30.11
- Første køyring i WebKit (Playwright på laptopen) og ein eigen sjekk i WebKitGTK her viste at nokre WebKit-økter (privat nettlesing, automatiserte økter) ikkje kan lagre Blob i IndexedDB («Error preparing Blob/File data …»). Då feila import av oppskriftspakken, og ein nettlesar-boks frå feilmeldinga låste sida.
- Appen prøver no ved oppstart om Blob kan lagrast. Kan han ikkje det, blir bilete og PDF-ar lagra som rådata (`blobData`, `blobType`) og gjort om til Blob ved kvar lesing, så resten av appen ser det same. Skriving med Blob går då i to steg (kall blir noterte, Blob lesne til bytes, kalla spelte av i ein ekte transaksjon). Vanleg Safari frå heimeskjermen lagrar Blob som før.
- Feilmeldingar tåler at WebKit avviser med `null` (`errText`), og den eigentlege IndexedDB-feilen blir vist.
- «Sjekk telefonen» seier frå om rådata-lagring. Test `s14` køyrer appen som om Blob ikkje kan lagrast (`window.__noBlobs`). Kvar test har no 10 minutt før han blir stoppa.

## «+ Ny oppskrift» i herbariet – 30.11
- Same ark som «+ Nytt mønster» i strikkestova: «Hent frå fil», «Lim inn tekst», «Skriv inn sjølv», og «Korleis lagar eg fila?» med instruksjon til ChatGPT/Claude (`BEAD_PROMPT` i `bead-import.js`) som kan kopierast.
- Fila/teksten kan vere ei oppskriftspakke eller svaret frå ChatGPT/Claude (éi oppskrift, ei liste eller `{ recipes }`, med eller utan tekst og ```-blokker rundt). Svaret blir gjort om til ei pakke og går same veg som pakkar: same kontroll, same oppsummering før noko blir lagra, og eigne endringar blir aldri overskrivne. Éi oppskrift opnar oppskriftssida.
- Instruksjonen ber om nynorsk, korte steg med sidetal, fargar med gram per blome, utstyr med type og tjukkleik, teknikk-id-ar frå Teknikkheftet og PDF-filnamnet (`sourceFile`), så ein PDF lagd ved éi oppskrift kan koplast til dei andre frå same fil.
- Strikkemønster, garnbanderolar og tryggleikskopiar blir avviste med forklaring.
- Feil funnen undervegs: fargeroller med æ/ø/å (t.d. «grøn», «blå») vart forkasta av reinsinga – rollene på delane forsvann ved import, og perleval i prosjekt for slike fargar forsvann ved gjenoppretting. Id-ar godtek no æøåéü.

## Ikon – 30.11
- Mathieu sitt ikon (gull-B med perlelilje og strikketøy på grøn bakgrunn), med gullkant som iPhone skal skjere til ei ramme.
- Gullkanten i originalen følgde ein vanleg avrunda firkant, ikkje iPhone-forma: etter iPhone si avskjering vart han tynn langs sidene og tjukk i hjørna, og nokre gjennomsiktige pikslar i hjørna ville blitt svarte. Kanten er difor teikna på nytt etter iPhone-forma (superellipse), 2,5 % brei, og startar litt utanfor iPhone-kanten så maska alltid skjer i gull: jamn ramme rundt heile ikonet. Ingen gjennomsiktige pikslar.
- Android rundar til sirkel og ville skore ramma skeivt; Android-ikonet (`maskable`) er difor utan ramme.
- `icon-180.png` (apple-touch-icon – iPhone viser ikkje SVG), `icon-192/512.png` (manifest), `icon-maskable-512.png` (Android, motivet på 84 % så det held seg innanfor sirkelen), `icon-32.png` (fana i nettlesaren). Kjelda ligg i `docs/design/` (original, med ny ramme og utan ramme, i 1024 px).

## Mac-en som skjerm – 30.11
- Telefonen er arbeidsbenken; Mac-en blir brukt til video og store sider. Ingen synkronisering (vurdert: lesekopi, synk via fil i iCloud Drive, automatisk synk via teneste – sjå samtalen 30.11; ingenting bygd). iPhone Mirroring er ikkje tilgjengeleg i EU og truleg heller ikkje i Noreg.
- «Send videoen til Mac-en» på oppskriftssida, «Send til Mac-en» ved videoen i arbeidsmodus og ved lenka på strikkemønster: delingsarket (AirDrop opnar lenka i Safari på Mac-en). Utan delingsark blir lenka kopiert (Universal Clipboard).
- PDF-knappen heiter no «Send til Mac-en eller annan app» (same delingsark, med fila).

## Synkronisering telefon ↔ Mac (alternativ 4) – 2.12
- «Synkroniser» under Innstillingar: hent den nyaste synk-fila frå den andre eininga (eller hopp over), og lagre ei ny. Filene ligg i iCloud Drive (t.d. mappa «Atelier») og heiter `atelier-synk-<eining>-<dato-tid>.zip`, så dei gamle blir liggjande som historikk. Ingen server, ingen konto.
- Kvar post får `_mod` (sist endra, ms) og kvar sletting ein gravstein (`tombstones`: `store:id`, tid) – sett i `db.js` ved kvar skriving, så ingen visning kan gløyme det. Gjenoppretting og fletting skriv med `{ sync: false }` og held på tidene som følgde med. DB-versjon 7.
- Fletting per post: det nyaste vinn – posten her, posten i fila eller ei sletting frå nokon av sidene. Postar frå før synk (`_mod` 0) blir berre lagde til, aldri overskrivne. Ei gammal fil kan ikkje hente tilbake det som er sletta eller gjere om nyare endringar.
- Synk-fila er ein tryggleikskopi (same format, med `sync: { device, at }`) og kan hentast fram som kopi – men berre med nye PDF-ar, sjå 3.12 (brukarvennlegheit). Ho tel som tryggleikskopi når ho er lagra. Bilete er alltid med; PDF-ar berre når dei er nye sidan førre synk-fil frå same eining (eller alle, om ho vel det). Ein PDF som alt er på eininga, blir verande.
- Fargevala ho har gjort (perle til farge) blir slegne saman; vala på eininga vinn. Innstillingar elles er per eining. Namnet på eininga og synk-historikken blir verande når ein kopi blir henta fram.
- Gravsteinar eldre enn om lag eit år blir ikkje tekne med i nye filer.
- Teknikk-plassheldarane blir lagde utan endringstid, så dei ikkje blir bytte fram og tilbake.
- På telefonen blir fila delt («Lagre i Filer»); på Mac-en blir ho lasta ned. Fila- og delingsvala krev eit trykk kvar, difor to steg i arket.
- Test `s16`: to einingar, endringar på begge, slettingar, «sist vinn», gammal fil på nytt, bilete og PDF, synk-fil henta fram som kopi, vanleg kopi avvist.

## Namn – 2.12
- Strikkerommet heiter no «Britas strikkestove» (før «Britas strikkestugu»). Kort namn i romvelgjaren: «Strikkestove»; i løpande tekst «strikkestova».

## Dagbok: månadsoverskrifter og «Gå til månad» – 3.12
- Dagboka er delt i månader etter datoen på innlegget (ikkje når det vart skrive), nyaste først. Berre månader med innlegg får overskrift («November 2026»); tomme månader blir hoppa over. Innlegg utan gyldig dato kjem sist under «Utan dato».
- Overskrifta står fast øvst medan ho blar gjennom månaden, og blir skuva vekk av neste. Berre eitt nivå (månad og år), ingen eigne årsoverskrifter.
- «Månad»-knappen øvst opnar eit register: ei linje per år, ein knapp per månad med tal på innlegg. Knappen er skjult når det berre er éin månad å vise.
- Søk held på overskriftene, men berre for månader med treff, og registeret viser då berre dei.
- Plansjenumra (Pl./Nr.) er uendra. Herbariet og Strikkeboka får ikkje månadsskilje.
- Bileta i dagboka vart alt lasta først når dei nærmar seg skjermen (`photos.js`), så det trongst ikkje noko nytt der.
- «↑»-knapp nede til høgre tek henne tilbake til toppen. Han viser seg når ho har bladd meir enn ein skjerm ned.
- Tilbake frå eit innlegg (med «‹ Dagbok» eller tilbake-knappen) kjem ho til same stad i dagboka, med same søk. Kjem ho til dagboka på anna vis, startar ho øvst. Visninga kan be ruteren om ein rulleposisjon (`{ scrollY }`); elles går han til toppen som før.
- Test `s17`.

## Video i oppskrifter og teknikkar – 3.12
- YouTube- og Vimeo-lenker blir ein avspelingsboks på sida (16:9). Spelaren blir lasta først når ho trykkjer – før det går ingen førespurnader til YouTube eller Vimeo, og ingen førehandsbilete blir henta.
- YouTube går via `youtube-nocookie.com` (personvernmodus), med `playsinline` (spelar i sida på iPhone, fullskjerm er mogleg) og starttid frå lenka (`t=1m30s`, `t=90`). iframen sender opphavet til sida (`strict-origin-when-cross-origin`); utan det nektar YouTube å spele.
- Under boksen: «Send til Mac-en» og «Opne i nettlesaren» (for videoar der eigaren ikkje tillèt avspeling på andre sider). Andre lenker er knappen «▶ Sjå videoen» som før.
- Utan nett seier boksen at videoen treng nett.
- Arbeidsmodus held på den vesle lenka; skjermen der er for teljaren.
- Strikkemønster har fått eit eige felt «Videolenke» (ved sida av «Lenke» til mønsteret) med same avspelingsboks.
- Mål blir viste med «cm» berre når verdien endar på eit tal («96» → «96 cm»); skriv ho «ca. 23 cm» eller «S/M», står det som skrive.
- Test `s18` (testane slepper aldri ut til YouTube/Vimeo).

## Testsett for strikkestova – 3.12
- `scripts/make-knit-testset.py` lagar `strikketest.zip` (om lag 0,5 MB) til å sende til nokon med iPhone: tre gratis mønster som finst på nettet, kvar med YouTube-video (klassisk ribbelue frå Sheep and Stitch, tradisjonell diagonal klut frå Very Pink Knits, vintervottar av Veronika Stoncus). Mønstertekstane er korte notat med eigne ord og tal, ikkje kopiar; originalane er lenkja.
- To ferdige prosjekt (kluter, lue) og eitt i gang (vottar, med teljarar og påminning), sju dagboksinnlegg september–desember 2026, garn og pinnar som dekkjer prosjekta, notat, inspirasjon og handleliste. Bileta er teikna (strikka flate på eit bord).
- Test `s19`: fila blir henta fram utan feil og visast rett.

## Bilete i skjema: «Ta bilete» og «Vel bilete …» – 3.12
- Bilete-feltet i skjemaa (dagbok i begge romma, inspirasjon, garn og banderole) har to knappar: «Ta bilete» opnar kameraet direkte (`capture="environment"`), «Vel bilete …» opnar biletbiblioteket eller filer. Eitt vanleg bilete-felt opnar berre biblioteket på nyare Android-telefonar, og på iPhone er kameraet gøymt i ein meny.
- Det valde biletet blir vist som eit lite førehandsbilete med «Fjern». Teksten i skjemaet blir verande om ho byter bilete.
- På Mac/PC (ingen berøringsskjerm) er det berre «Vel bilete …»; der ville «Ta bilete» berre opna filveljaren.
- Bileta i mønster- og oppskriftsredigeringa (eigne sider, ikkje skjemaark) er uendra.
- Test `s20`.

## «Skriv i dagboka» i arbeidsmodus – 3.12
- Begge arbeidsmodusane har «Skriv i dagboka» i rekkja med små lenker: i strikkestova ved «+ Teljar» og «+ Påminning» (synleg utan å bla), i perlerommet ved «+ Notat til denne delen» (før «+ Bilete i dagboka», som lét som berre bilete).
- Vanleg dagbokskjema med prosjektet og prosjektnamnet som tittel fylt ut, «Ta bilete» / «Vel bilete …», og tom notattekst – det er hennar dagbok, appen skriv ikkje logg for henne. Ho blir verande i arbeidsmodus; teljarar, «Hald skjermen på» og staden ho var på er urørte.
- «+ Notat til denne delen» (høyrer til oppskrifta) og prosjektnotatet blir som før.
- Test `s21` (strikk), `t4` (perler).

## Gjennomgang av brukarvennlegheit (ChatGPT) – 3.12
Funna vart sjekka mot koden; dette vart gjort:
- **Heimesida:** «Hald fram» viser seg òg for strikkeprosjekt (før berre perleprosjekt), òg utan mønster – omgangsteljaren er nyttig likevel.
- **Prosjektsida i strikkestova:** «Byrj å strikke» før noko er talt, «Hald fram å strikke» så snart ein omgang, ein teljar eller ein del har flytta seg. Lista over innlegg heiter «Frå dagboka»; «Strikkeboka» er berre den utskrivbare boka.
- **Hald skjermen på:** felles kode for begge romma (`wake.js`). Teksten følgjer det nettlesaren faktisk gav: «Hald skjermen på» / «Skjermen held seg på» / «Kunne ikkje halde skjermen på». Når iOS slepp låsen (kamera, anna app, låst telefon), seier knappen det, og låsen blir bedd om att når appen er synleg.
- **Garnmengd:** appen gjettar ikkje lenger 50 g per nøste. − og + finst berre når gram per nøste er kjent. Ny farge blir registrert i nøste; når ho endrar ein farge, skriv ho gram (rester blir vegne), med «1 nøste = 50 g · no ca. 2 nøste» under.
- **Påminningar:** skjemaet stoppar med ei forklaring når intervallet manglar eller ikkje er eit heilt tal, og teksten ho skreiv står att. Orda passar no med regelen: «Første påminning ved omgang» er den omgangen påminninga kjem første gong (ikkje «etter»). Påminninga er utheva på sjølve omgangen og står etterpå som ei stille linje: «sist omgang 6, neste omgang 12». Rekna ut frå omgangsteljaren åleine – ingen «Gjort»-knapp, ingenting nytt lagra eller synkronisert, og «−» og «Skriv inn tal» verkar som venta.
- **Synk og tryggleikskopi:** etter at synk-fila er lagra står det «Fila er lagra. Hent ho på {den andre eininga} for å få endringane dit.» (ikkje «Synkronisert»). Synk-kortet seier ikkje «fullstendig» lenger: synk-fila har berre med mønster-PDF-ar som er nye sidan sist (kryss av for alle). Vanleg tryggleikskopi tek framleis ikkje med PDF-ar som standard (15–20 MB kvar, kan leggjast ved att frå originalane); synk kopierer kvar ny PDF til den andre eininga, så med telefon og Mac i bruk finst dei to stader. «Eksporter» heiter «Lagre tryggleikskopi».
- **Skjema:** felles «Fleire opplysningar (valfritt)» i skjemaa (opnar seg sjølv når noko der alt er fylt ut, unnateke perleskjemaet). Nytt garn viser namn, produsent, gram og meter per nøste og går rett vidare til «Ny farge» («Lagre og legg til farge» → «Lagre i garnhylla»). Perleskjemaet byrjar med «Kor mykje er att?» som knappar (eitt trykk) i staden for ei rullehjul-liste. Ingenting er fjerna, og dataa er uendra.
- **Lagring i skjema:** garn, farge, pinnar, utstyr (begge rom), perler, inspirasjon og notat til ein del i arbeidsmodus lagrar før arket lukkar seg; feilar det, står teksten att med «Prøv att». Korte start- og namneskjema er som før.
- **Teljarar i perlerommet:** talet endrar seg straks, lagringa går i kø (raske trykk blir lagra i rett rekkjefølgje), og ei feila lagring seier «Siste endring er ikkje lagra. Prøv att» ved teljaren – som i strikkestova.
- **Arbeidsmodus:** dei små lenkene (toppen, «Skriv inn tal», «Nullstill», «+ Ekstra teljar», «+ Påminning», «Skriv i dagboka», video) har 44 px trykkflate; teksten er like stor som før.
- **Tilgjenge:** tekstfelt er minst 16 px (iPhone zoomar inn på mindre felt, og brødteksten er 15 px). Ark blir lesne opp med overskrifta si (`aria-labelledby`), søkjefelta har namn. Kontrasten var alt god (dempa tekst ca. 7:1).
- **Ord:** «Éin mindre/til» (var bokmål «Én»), «bukettar», «+ Ekstra teljar», «Kor mykje er att?», «Lim inn heile svaret frå ChatGPT eller Claude», «Fil frå ChatGPT eller Claude (.json)», «Skriv inn opplysningane / mønsteret / oppskrifta sjølv», «Du tel utan prosjekt. Lukkar du appen, kan teljinga bli borte.»
- **Ikkje gjort, med vilje:** «Gjort»-knapp for påminningar (ny tilstand å lagre og synke), PDF-ar i kvar kopi som standard, radvis perlevising (søket dekkjer det; prøv på telefonen først), klebrig teljar, hugse «Hald skjermen på», synlegare romveljar. Ord som vart verande: «Skriv inn tal», «følgjer omgangane», «Ikkje i stasjonen», «Opne mønster-PDF», «Denne eininga heiter».
- Testar `s22` (strikk: heimeside, knapp, vekkelås, påminningar, trykkflater, 16 px) og `s23` (garn, skjema som feilar, perleskjema, perleteljar, synk-melding).

## Gjennomgang før lansering – 4.12
Kvart funn vart stadfesta i koden før det vart retta; `s24` sjekkar dei (A2 berre i koden, sjå under).
- A1 Prosjektnotat i strikkestova: «Lagre notat» oppdaterer prosjektet i minnet òg, så ein seinare lagring (hake av ein del, fargeval, «Merk som ferdig») ikkje skriv det gamle notatet tilbake.
- A2 Oppdatering: aldri omlasting medan redigeringssida for oppskrift eller mønster er open (heile sider, ikkje ark), heller ikkje etter 10 minutt borte. Ikkje testa automatisk (treng ein ventande service worker).
- A3 Synk: fila blir alltid henta inn (trygt når ho ikkje har noko nytt), så ei fil med berre slettingar, fargeval eller ein PDF som mangla her, verkar – og hentinga blir registrert. Ein PDF som fyller eit hol, tel som «endra». «Ta med alle mønster-PDF-ane» fungerer no som gjenoppretting.
- A4 Mønsternotat: same id kvar gong (`n-<mønster>`, som i perlerommet), så to lagringar gjev eitt notat, ikkje to.
- B5 Påminning som ikkje vart lagra: arket står ope med «Påminninga vart ikkje lagra. Prøv att.», og påminninga blir ikkje lagd til.
- B6 Val av storleik på eit mønster blir lagra utan nytt endringsstempel og tel ikkje som endring – eit visingsval skal ikkje vinne over ei ekte endring frå den andre eininga.
- B7 «Hald skjermen på» av og på raskt: ein lås som kjem etter at ho slo av, blir sleppt med ein gong.
- B8 Teljarane på prosjektsida i perlerommet reknar frå det lagra talet når ho trykkjer, så eit raskt trykk nummer to ikkje forsvinn.
- B9 Redigeringssidene for oppskrift (perler) og mønster (strikk) viser feil ved lagring (t.d. eit bilete som ikkje kan lesast); det ho skreiv, står att.
- B10 `saveSettings` les og skriv i éin transaksjon, så eit endringsstempel som kom imellom, ikkje blir sett tilbake.
- C11 Gjenoppretting når synk er i bruk: ei linje om at det som er sletta på den andre eininga, kjem att ved neste henting, med mindre same kopi blir henta fram der òg.
- C12 Mac: Safari si «Opne trygge filer etter nedlasting» pakkar ut .zip og kastar arkivet. Steg B6 i `phone-test.md`, `nfc-and-hosting.md`, og ei linje i synk-teksten for Mac.
- C13 `phone-test.md` steg 13: «Lagre tryggleikskopi» er ei nedlasting på alle einingar; sjekk at fila hamnar i Filer frå heimeskjerm-appen, reserveløysinga er skildra. «Sjekk telefonen» seier no «Dele filer (synk-fila)», og at tryggleikskopien alltid blir lasta ned.
- C14 `phone-test.md`: lukk og opne appen etter gjenoppretting og sjekk bilete og PDF-ar; kva som er retta om kamerabiletet gjev «NotReadableError».
- D Nynorsk: «Raud», «Opne lenka», «éin verdi», «éi oppskrift», «Éi rad», «éin blome», «for eitt stk.», «6-tråda», «òg».
- Ikkje funne: «Henri Purnell-mønstrene» står ikkje i `calc.js` (der står «Mønstera»). Standardutstyret med «6-trådet» som alt er lagra i appen, beheld teksten sin; berre nye får «6-tråda».

## Ikon: brei gullramme – 6.12
- På telefonen hennar (iOS 26) og på testtelefonen (iOS 27) synte ikkje gullramma. Hovudårsaka: ikona i repoet (og på nettstaden) var versjonen utan ramme – dei innramma ikona frå 30.11 kom aldri over til Mac-en/repoet. I tillegg var den ramma berre 2,5 % brei, omtrent 1 pt på heimeskjermen heilt ytst, der iOS 26 sjølv teiknar ein glasskant.
- Ny ramme: 6,5 % brei (om lag 4 pt), etter iPhone-forma, i metallisk gull med lys øvst til venstre, og ei mørk hårline mot den grøne flata, så ho les som ei ramme. Motivet er skalert ned innanfor. Alt utanfor motivet er gull, så kvar iOS enn skjer, skjer det i gull.
- Laga med `scripts/make-icon.py` frå `docs/design/app-icon-1024.png` (utan ramme) → `app-icon-framed-1024.png` → `icon-180/192/512.png`. Android-ikonet (`maskable`, utan ramme) og fane-ikonet er uendra.
- Adressa til apple-touch-icon har fått `?v=2`, så eit nytt «Legg til på Heim-skjerm» ikkje hentar det gamle frå mellomlageret. iPhone hentar ikonet berre når appen blir lagd til; eit ikon som alt ligg på heimeskjermen, blir ikkje bytt.
- Etter test på telefonen hennar (ramma synte no): halvert til 3,25 % (om lag 2 pt) etter ønske frå Mathieu. Adressa er no `?v=3`.
