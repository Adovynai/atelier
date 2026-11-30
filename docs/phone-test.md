# Phone test plan (iPhone)

Her phone: iPhone 15. The app is a surprise, so almost everything is tested on **another iPhone**
(yours, or borrowed) running the **same major iOS version** as hers (check hers: Innstillingar →
Generelt → Om). Engine, storage rules, home-screen behaviour and NFC are the same on every iPhone
with that iOS; only free space and her iOS version are specific to her phone.

Before each session: `git push` must have published the version you want (the live `sw.js` shows `CACHE`).

## A. On another iPhone (≈ 45 min)
1. Safari → https://adovynai.github.io/atelier/ → Del → «Legg til på Hjem-skjerm». Open from the icon.
2. Innstillingar → «Sjekk telefonen». Expect ✓ on: opna frå heimeskjermen, fråkopla bruk (after closing and reopening once), lagring av bilete, bilete blir gjort mindre, hald skjermen på (iOS 18.4+), dele filer. Tap «Del resultatet» and send it to yourself.
3. Flight mode, swipe the app away, open it again: it starts and shows your data.
4. Add a bead, a yarn with colour, needles, a bead project and a knit project. Take a **camera** photo in a journal entry (HEIC → JPEG path) and pick one from Bilete.
5. Work mode: «Hald skjermen på», lock/unlock, counters, «Nullstill» question.
6. Herbarium, Strikkeboka, «Med hjarte og hender»: preview, print → save as PDF. Include a journal entry with a very long note (continuation pages).
7. Backup with PDFs → saved to Filer? The «Fekk du lagra fila?» question appears.
8. Delete the home-screen app (this deletes its data), install again, restore the backup: counts, photos, PDFs and the long note are back.
9. Update while working: with the journal sheet open, publish a small change (bump CACHE). The app must not reload. Close the sheet, go to the home page or leave the app for 10+ minutes: it updates once.
10. NFC: write the tag (NFC Tools, URL record `https://adovynai.github.io/atelier/?rom=perler`). Scan with the app closed → Safari shows the «Opne appen frå heimeskjermen» page.
11. Try the alternative: Snarvegar → Automasjon → NFC → scan the tag → action «Opne app» (or «Opne URL»). Does it open the home-screen app directly? If yes, prefer it, and test whether the URL record on the tag still makes Safari open as well.
12. Leave the iPhone unused (by the app) for 8+ days, then open: data still there.

## B. On her phone, on the day (≈ 10 min, together with her)
1. Install from Safari to the home screen, open from the icon.
2. «Sjekk telefonen»: all ✓ except backup (none yet) and possibly «varig lagring».
3. Scan the tag once (or set up the Shortcuts automation if A11 worked).
4. First backup together, saved to iCloud Drive/Filer; she answers «Ja» to «Fekk du lagra fila?».

## Also possible on the laptop (Safari engine, no phone)
`pip install playwright && python3 -m playwright install webkit`, then
`BROWSER=webkit bash scripts/tests/run.sh` – WebKit on Linux is not iOS Safari (no home screen, no
iOS storage rules), but it catches engine differences in JavaScript, IndexedDB and layout.
