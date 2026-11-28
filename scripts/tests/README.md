# Regression tests

Headless browser tests for the app (Chrome via Playwright for Python).

```bash
pip install playwright pillow
playwright install chromium          # or: export CHROME=/usr/bin/google-chrome
bash scripts/tests/run.sh            # all tests, ~5 minutes
bash scripts/tests/run.sh t2 s1      # selected tests
```

The script serves `app/` on http://localhost:8765 with caching turned off, copies the fixtures to `/tmp`, and fails if a test crashes or the page logs JavaScript errors. `t2`, `t4`–`t6` and `s1` import the private recipe file from `private/`, so run them on your own machine.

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
