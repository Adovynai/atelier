# Phone test plan (iPhone)

Her phone: iPhone 15. The app is a surprise, so almost everything is tested on **another iPhone**.
What matters is the **iOS version**, not the model: note the test phone's version
(Innstillingar → Generelt → Om) and hers if you can. A newer iOS on the test phone is fine;
an older one on hers is what to watch for.

## Before the session (laptop)
- `git push` done; the live `sw.js` shows the expected `CACHE`.
- Test backups made: `python3 scripts/make-test-backup.py ~/Documents/Workspace/testdata`
  (`testkopi.zip` ≈ 1 MB, `testkopi-stor.zip` ≈ 240 MB; made-up content only).
- To get them onto the phone: `cd ~/Documents/Workspace/testdata && python3 -m http.server 8000`,
  find the laptop's address with `hostname -I`, then open `http://<address>:8000` in Safari on the phone
  (same Wi-Fi). Tap a file → «Last ned» → it lands in Filer → Nedlastingar.
- Knitting test set: `python3 scripts/make-knit-testset.py ~/Documents/Workspace/testdata` → `strikketest.zip` (≈ 0.5 MB):
  three free patterns with YouTube videos, two finished projects and one in progress, a diary from Sept–Dec 2026,
  a yarn and needle library. Restoring it **replaces** what is on the phone. Small enough to send by e-mail or Messenger.
- NFC tag written (NFC Tools, URL record `https://adovynai.github.io/atelier/?rom=perler`).

## A. Session on the borrowed iPhone (≈ 60–75 min)
Write down anything that looks wrong, with a screenshot (side button + volume up).

**Install and offline**
1. Safari → https://adovynai.github.io/atelier/ → Del → «Legg til på Hjem-skjerm». Check the icon: gold frame even all round, no dark corners. Open from the icon.
2. Innstillingar → «Sjekk telefonen». Close the app completely (swipe it away), open again, run it once more. Expected ✓: opna frå heimeskjermen, fråkopla bruk, lagring av bilete (not «rådata»), bilete blir gjort mindre, dele filer (synk-fila). «Hald skjermen på» ✓ on iOS 18.4+. Tap «Del resultatet» and send it to yourself.
3. Flight mode on, swipe the app away, open it: it starts. Flight mode off.

**Restore and content**
4. Innstillingar → «Hent fram tryggleikskopi …» → `testkopi.zip` → «Gjenopprett utan kopi». Summary shows 3 dagbokinnlegg, 4 bilete, 3 oppskrifter, 2 prosjekt …; the app says it is restored. Then **swipe the app away, reopen it**, and check that the photos and the PDF still show (stored data, not just what was on screen).
5. Look around: home (Testbukett), the project, work mode (counters, «Del 1 av 2»), Dagbok with photos, Strikkestove (Testgenser, rows 42, counter, reminder).
6. Recipe «Testvalmue»: PDF section → «Opne» shows the PDF; «Send til Mac-en eller annan app» opens the share sheet.
7. «Send videoen til Mac-en» (recipe page) and «Send til Mac-en» (work mode): share sheet appears with the link. If a Mac is nearby, AirDrop it and check it opens in Safari there.
7b. Video in the page (needs internet): restore `strikketest.zip` (see below) or open any recipe with a YouTube link, tap «Spel av videoen». The player appears in the box and plays inside the page; the full-screen button works; turning the phone sideways in full screen works. If YouTube shows «Video unavailable» or an error code, note the code – «Opne i nettlesaren» must still work. Flight mode on, reopen the page, tap the box: it says the video needs internet.

**Working**
8. New journal entry: «Ta bilete» must open the **camera** directly; take a photo, check the small preview, write a line, save. Then edit it, «Vel bilete …» → pick one from the library (also try «Fjern» once). Photo shows, no error. Same «Ta bilete» in Strikkestove's diary and in «Ny inspirasjon».
   If saving a camera photo fails with «NotReadableError»: the fix is in `ui.js` → `photoPicker`, stop resetting `input.value` in `take()` and reset it in `clear()` instead (iOS may drop the file when the input is reset straight away).
9. Work mode: tap «+» a few times, «−» at 0, «Hald skjermen på», lock and unlock the phone, «Nullstill» (asks about the follow counter).
10. Strikkestove → work mode on the knit project: rows +/−, «Skriv inn tal», counter follows. «Skriv i dagboka» → take a photo → save: still in work mode, row count unchanged, «Hald skjermen på» still on.
11. «+ Ny oppskrift» → «Korleis lagar eg fila?» → «Kopier instruksjonen» → «Lim inn tekst» and paste (copies fine; the paste will be refused as not a recipe – expected).
12. Large text: Innstillingar (iPhone) → Skjerm og lysstyrke → Tekststorleik one step up; tabs still fit, nothing scrolls sideways. Set it back.

**Backup and update**
13. Innstillingar → «Lagre tryggleikskopi» with PDFs. This is a download (`<a download>`), not the share sheet, on every device: check that it **actually ends up in Filer** when the app runs from the home screen (iOS shows a download prompt or puts it in Filer › Nedlastingar). Then «Fekk du lagra fila?» → «Ja». If nothing is saved: note it – the fallback is the sync sheet's two-step pattern (build the file, then a button that calls `shareOrDownload`). Don't change the code unless this fails.
14. Big library: restore `testkopi-stor.zip` (≈ 240 MB). Note how long it takes and that the app stays responsive. Then «Lagre tryggleikskopi» **with** PDFs: does it finish? (If it fails or the app restarts: try without PDFs and note it.)
15. Update while working: open «+ Nytt» in Dagbok and start typing. On the laptop, bump `CACHE` in `app/sw.js`, commit and push. Wait 2 minutes: the app must **not** reload, the text stays. Close the sheet, go to the home page (or leave the app for 10+ minutes): it reloads once into the new version («Sjekk telefonen» shows the new version).

**Print**
16. Herbarium («Dagbok» → «Herbarium – skriv ut …»): preview → Skriv ut → pinch out on the preview to make a PDF → share/save. Check the «Langt notat» entry continues on extra pages. Same for Strikkeboka and «Med hjarte og hender».

**NFC**
17. App closed, scan the tag: Safari opens with «Merket opnar Safari …» and the way to the home-screen icon.
18. Try the alternative: Snarvegar → Automasjon → Ny → NFC → scan the tag → «Opne app» (or «Opne URL»). Does it open the home-screen app directly? Does Safari also open because of the URL on the tag?

**Clean up the borrowed phone**
19. Delete the app from the home screen (this deletes its data), remove the Snarvegar automation, and in Innstillingar → Apps → Safari → Avansert → Nettstaddata remove `adovynai.github.io`. Delete the test files in Filer.

## B. On her phone and Mac, on the day (≈ 15 min, together with her)
1. Install from Safari to the home screen, open from the icon.
2. «Sjekk telefonen»: all ✓ except backup (none yet) and possibly «varig lagring».
3. Restore the backup with the recipes and equipment you prepared (from the home-screen app, not Safari).
4. Scan the tag once (or set up the automation if A18 worked).
5. First backup together, saved to iCloud Drive; she answers «Ja» to «Fekk du lagra fila?».
6. On her Mac: Safari → Innstillingar → Generelt → turn **off** «Opne trygge filer etter nedlasting». Otherwise Safari unzips every downloaded `.zip` (backups and sync files) and throws the archive away, and the app can't read the folder that is left.

## Also possible on the laptop (Safari engine, no phone)
`source .venv/bin/activate && BROWSER=webkit bash scripts/tests/run.sh` – WebKit on Linux is not iOS
Safari (no home screen, no iOS storage rules), but it catches engine differences.

## C. Usability (does she get it without help?)

For each: does it work, **and** could she do it without being told how? Note where she hesitates.

1. Home screen → resume the knitting project in progress, without instructions.
2. Work mode: 20 taps on + with the thumb, some fast, then correct one with −. The number on screen and the saved count agree after reopening the app.
3. Add a reminder every 6th round. Count past round 6 without looking: is «sist omgang 6, neste omgang 12» noticed? Type «seks» as the interval once: the message explains, nothing typed is lost.
4. Register three balls of an unknown yarn («+ Nytt garn» → «Skriv inn opplysningane sjølv» → straight on to the colour). Then set what's left to 37 g.
5. Find tube F10 and mark it «Lite» with one hand.
6. Long diary entry: take a photo, edit the last line with the keyboard open, save. The «Lagre» button is reachable; tapping a field does **not** zoom the page.
7. Largest «Aa»: work mode, counters and navigation still usable.
8. In work mode with «Hald skjermen på» on: open the camera from «Skriv i dagboka», switch app, lock the phone, come back. Counters intact; the button says «Skjermen held seg på» again (or honestly says it couldn't).
9. Phone → Mac with a change, without help. Then a different change on the Mac → phone. The message after saving says what to do on the other device.
10. Cancel the file picker and the share sheet once each: nothing claims it was saved.
11. Restore a recent sync file into an empty test install (another browser profile on the Mac): which pattern PDFs are there, and is it clear which are missing?
12. Scan the NFC tag with the home-screen app closed.
13. VoiceOver: work mode (counter buttons are named), one form (heading read out).
