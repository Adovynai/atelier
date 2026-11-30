# Regression tests

Headless browser tests for the app (Chrome via Playwright for Python).

```bash
pip install playwright pillow
playwright install chromium          # or: export CHROME=/usr/bin/google-chrome
bash scripts/tests/run.sh            # release check + all tests, ~15 minutes
python3 scripts/check-release.py     # just the release check (assets listed, cache version bumped)
BROWSER=webkit bash scripts/tests/run.sh   # same tests in WebKit (python3 -m playwright install webkit first)
bash scripts/tests/run.sh t2 s1      # selected tests
```

The script serves `app/` on http://localhost:8765 with caching turned off, copies the fixtures to `/tmp`, and fails if a test crashes or the page logs JavaScript errors. `t2`, `t4`–`t6`, `s1` and `s9` import the private recipe file from `private/`, so run them on your own machine.

| Test | What it covers |
|---|---|
| smoke | every page renders without errors |
| t2 | the full bead-room flow: recipes, beads, inspiration, projects, counters, collection, PDFs, herbarium, plate image, backups with/without PDFs and restore |
| t3 | old backups (v4 ZIP, legacy JSON with an idea), large text without sideways scrolling, undo limits |
| t4 | home tiles, «+ Ny» import, readiness hidden without beads, preset colours, Arbeidsmodus photo and «Angre» |
| t5 | technique pages and the diary search |
| t6 | links back from Arbeidsmodus |
| s1 | the two rooms: separate data, the switch, `?rom=perler` from the NFC tag |
| s2 | a backup with both rooms restores each record to its own room |
| s3 | knitting library: yarn, colours, needles, equipment |
| s4 | knit patterns (size runs, readiness), knit projects (rows, counters, reminders), Arbeidsmodus, restore |
| s5 | knit import: file / paste / manual, yarn labels with number of balls, wrong-kind rejection |
| s6 | shopping list: per-project groups, inspiration unticked, ticking updates the library, recheck, tidy |
| s7 | bead colour matching (Nynorsk/Bokmål, compounds, remembered choices) and «used» details in finished projects |
| s8 | tidy-up (bought lines, empty yarn, empty loose beads), Strikkeboka and the combined book |
| s9 | in-app confirm/alert, «Kom i gang», install hint, quiet readiness with an empty library, recipe actions |
| s10 | backups: lossless round trip of every store (long texts, many counters, photos, PDFs), «Fekk du lagra fila?», damaged files rejected without touching data, gap warnings, PDFs kept, empty backup, safety copy |
| s11 | service worker on a temporary copy (`?sw=1`): offline start, update waits while a sheet is open, switches at a safe moment or next start, only `atelier-*` caches removed |
| s12 | needle types/lengths, yarn per colour and dye lot, shared stock, unsure yarn names, size runs, room rules for single records, reserved ids, unsafe frozen links, counters, local date |
| s14 | browsers that cannot store Blobs (WebKit private/automation sessions): photos and PDFs as bytes, backup round trip |
| s13 | continuation pages for long notes in all three books; the iPhone NFC handoff screen |

`run.sh` starts with `scripts/check-release.py` and stops if an app file is missing from `assets.js`, or if `app/` changed since the last commit without a new `CACHE` in `sw.js`.
