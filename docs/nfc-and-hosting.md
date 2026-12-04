# NFC and hosting notes

## Hosting
- The app must be served over HTTPS for the service worker (offline mode) and home-screen install to work.
- Simplest: push the repo to GitHub and enable Pages from the `app/` folder, or connect it to Cloudflare Pages with `app` as the output directory and no build command.
- The URL is public but contains no data; all content lives on her phone. Use an unguessable path or a custom domain if you prefer.

## NFC tag
- Use an NTAG213/215/216 sticker. All are cheap and readable by both Android and iPhone.
- Write a single **URL record** pointing at the app, for example `https://<host>/` (home page). A hash can open a specific page instead: `#/beads`, `#/journal`, `#/journal/new`, `#/recipes`, `#/plan`.
- Write it with a phone app such as "NFC Tools". Optionally lock the tag afterwards so it can't be overwritten by accident.
- Android reads URL tags without an app open as long as the screen is unlocked. iPhone XS and newer read them in the background and show a banner to tap.
- Placement: keep the tag away from metal (or use an on-metal tag), under ≤ ~2 mm of plastic, and mark the spot visibly on the box.

## iPhone vs Android (researched 28.11, not yet tested on a device)
- **iPhone:** an NFC URL opens in **Safari**, not in the home-screen app, and the two have **separate storage** (by design in iOS). If she installs the app to the home screen and then taps the tag, Safari opens an empty copy. Options:
  1. Use Safari only (no home-screen install): the tag and her data stay in one place. Risk: Safari deletes site data after 7 days without a visit (ITP); home-screen apps are exempt. Regular use plus backups mitigates it.
  2. Install to the home screen and let the tag run a **Shortcuts automation** («NFC» trigger → open the app). Reported to open the installed app, but the path/hash is ignored (always the home page). Needs iOS 17+ and setup on her phone.
  3. Tag just as decoration/reminder; she opens the app icon.
- **Chosen (29.11, her phone is an iPhone 15):** install to the home screen. When the tag opens Safari, the app shows a page pointing to the home-screen icon («Bruk her likevel» continues in Safari) instead of an empty app. Also try option 2 on her phone: if the Shortcuts automation reliably opens the home-screen app, use it (and consider writing the tag without a URL record so Safari doesn't open as well).
- **Android (Chrome):** the installed app (WebAPK) captures URLs in its scope, so the tag opens the app with the same storage. Works with deep links.
- Storage persistence (`navigator.storage.persist()`) is granted heuristically; status is shown in Innstillinger → Om appen. Backups are the real safeguard.
- Wake lock («Hold skjermen på») works in iOS home-screen apps from iOS 18.4.

## Verify after deploy
- [ ] Open the URL on her phone type and add it to the home screen
- [ ] Turn on airplane mode: the app still opens and data persists
- [ ] Tap the tag: it opens the right page
- [ ] Tap the tag with the app installed: does it open the app (with data) or an empty browser copy?
- [ ] Export a backup (ZIP), then import it again
- [ ] «Hold skjermen på» in Arbeidsmodus keeps the screen on

## Mac: Safari and .zip files
Safari's «Opne trygge filer etter nedlasting» (Innstillingar → Generelt) unzips downloaded `.zip` files and removes the archive. Backups and sync files are `.zip`, and the app needs the archive itself, so turn this off on her Mac when setting up (also in `phone-test.md`, B6). The sync sheet mentions it in the Mac text.
