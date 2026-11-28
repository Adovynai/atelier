# Beadwork workstation — L'atelier de Bia

Gift project: a bead-flower workstation (removable bead tubes in a grid) with an NFC tag that opens a phone companion app.

```
beadwork-workstation/
├── app/          Phone companion: static PWA, no build step, no dependencies
├── docs/         Decisions log, data model, NFC + hosting, recovery guide (NO)
├── scripts/      deploy-check.sh
├── private/      Recipe bundles from purchased patterns (gitignored, never hosted)
└── hardware/     FreeCAD models, print settings, physical notes
```

## Companion app — design constraints

- Phone-first, works offline, installable to the home screen
- Private: all data stays in IndexedDB on her phone; the hosted site holds code only
- Low-maintenance and not dependent on you: plain HTML/CSS/ES modules, zero npm dependencies, no backend, no accounts. Nothing to update or rot.
- Works without AI

UI in Norwegian. The home page (`#/`) shows the project in progress, the latest journal entries and tiles for Oppskrifter, Prosjekter and Bibliotek. Sub-pages:

| Route | Page |
|---|---|
| `#/journal` | Dagbok: dated entries with photo |
| `#/recipes` | Oppskrifter: flower patterns with components and colours |
| `#/recipes/ny`, `#/recipes/<id>/rediger` | Recipe editor |
| `#/arbeid/<project>`, `#/arbeid/r-<recipe>` | Arbeidsmodus: one component at a time, counter, key figures |
| `#/beads` | Bibliotek → Perler: tube grid |
| `#/beads/utstyr` | Bibliotek → Utstyr: wire, stem wire, floss, tape, tools … |
| `#/beads/handleliste` | Bibliotek → Handleliste: own items + live shortages |
| `#/beads/finn/p-<project>` / `r-<recipe>` | Finn perlene: highlights the tubes a project needs |
| `#/beads/omregning` | Bibliotek → Regn om: cm ↔ gram ↔ bead count |
| `#/plan`, `#/plan/inspirasjon`, `#/plan/ferdige`, `#/plan/ferdige/samling` | Prosjekter: Pågår / Inspirasjon / Ferdige (plansjer or the flower collection) |
| `#/plan/inspirasjon/<id>` | One inspiration entry |
| `#/recipes/ny-teknikk` | New page in Teknikkheftet |
| `#/recipes/sok/<ord>` | Recipe and notes search, pre-filled (from the diary search) |
| `#/herbarium` | Printable herbarium (A4) / self-contained HTML file |
| `#/exlibris` | The dedication (bookplate) |
| `#/recipes/<id>`, `#/plan/<id>`, `#/journal/<id>` | Open a single recipe / project / post |
| `#/settings` | Backup (ZIP) export/import, recipe bundles, tube capacity, app copy |

Append `/new` (e.g. `#/plan/new`) to open the "new" form directly. Useful for the NFC tag too.

## Run locally

```bash
cd app
python3 -m http.server 8000
# open http://localhost:8000
```

To test on a phone during development, use Chrome DevTools device mode, or open `http://<laptop-ip>:8000` from the phone on the same Wi-Fi. The service worker (offline mode) only activates over HTTPS, so test offline behaviour after deploying. It is deliberately disabled on localhost so caching doesn't get in the way while you develop.

## Deploy

Any static HTTPS host works: GitHub Pages, Cloudflare Pages, Netlify. Publish the `app/` folder only. Run `scripts/deploy-check.sh` first: it fails if anything private or a bundle/backup ended up in `app/`. See `docs/nfc-and-hosting.md`; recovery steps in Norwegian are in `docs/gjenoppretting.md`.

After changing app files, bump `CACHE` in `app/sw.js` so installed copies pick up the update.

## Status

See `docs/decisions.md` for what is decided, proposed and still open.
