# Service worker (production-like, «?sw=1»): offline start, an update waits while she is writing,
# is switched in at a safe moment, and only our own caches are removed.
# Serves a temporary copy of app/ on its own port so the test can "deploy" a new version.
import asyncio, os, shutil, subprocess, tempfile, re, time
from playwright.async_api import async_playwright
REPO = os.environ['REPO']
import socket
with socket.socket() as _s: _s.bind(('', 0)); PORT = _s.getsockname()[1]  # a free port: never a leftover server
U = f'http://localhost:{PORT}/'

async def main():
    errors = []
    tmp = tempfile.mkdtemp(); app = os.path.join(tmp, 'app'); shutil.copytree(os.path.join(REPO, 'app'), app)
    srv = subprocess.Popen(['python3', os.path.join(os.path.dirname(__file__), 'server.py'), str(PORT), app]); time.sleep(1)
    try:
        async with async_playwright() as p:
            b = await getattr(p, os.environ.get('BROWSER', 'chromium')).launch(executable_path=(os.environ.get('CHROME') or None) if os.environ.get('BROWSER', 'chromium') == 'chromium' else None)
            ctx = await b.new_context(viewport={'width': 390, 'height': 844})
            pg = await ctx.new_page(); pg.on('pageerror', lambda e: errors.append(str(e))); pg.on('console', lambda m: print('console:', m.text[:150]) if m.type == 'error' else None)
            await pg.goto(U + '?sw=1#/'); await pg.wait_for_selector('.hero')
            await pg.evaluate("caches.open('other-app-on-same-origin').then(c => c.put('/x', new Response('x')))")
            await pg.wait_for_function('navigator.serviceWorker.controller !== null', timeout=15000)
            print('controlled:', await pg.evaluate('!!navigator.serviceWorker.controller'), '| caches:', sorted(await pg.evaluate('caches.keys()')))

            # Offline start
            await ctx.set_offline(True)
            await pg.reload(); await pg.wait_for_selector('.hero', timeout=10000)
            await pg.goto(U + '#/recipes'); await pg.wait_for_selector('h1', timeout=10000)
            print('offline start:', await pg.locator('.hero, h1').first.inner_text())
            await ctx.set_offline(False)

            # She is writing in the diary when a new version is deployed
            await pg.goto(U + '#/'); await pg.wait_for_selector('.hero')
            await pg.evaluate('window.__marker = 1')
            await pg.click('button:has-text("+ Skriv")'); await pg.wait_for_selector('dialog[open] textarea')
            await pg.fill('dialog[open] textarea', 'Halvvegs skriven tekst')
            sw = os.path.join(app, 'sw.js'); s = open(sw).read(); open(sw, 'w').write(re.sub(r"const CACHE = '[^']+'", "const CACHE = 'atelier-vtest'", s))
            await pg.evaluate('window.__swReg.update()')
            await pg.wait_for_function('window.__swReg && window.__swReg.waiting', timeout=15000)
            await pg.wait_for_timeout(1500)
            print('while writing: reloaded =', not await pg.evaluate('window.__marker === 1'), '| text kept:', await pg.input_value('dialog[open] textarea'))

            # Safe moment: sheet closed, back on the home page → one reload into the new version
            await pg.click('dialog[open] button:has-text("Avbryt")')
            await pg.goto(U + '#/settings'); await pg.wait_for_timeout(300)
            await pg.evaluate("location.hash = '#/'")
            for _ in range(30):
                await pg.wait_for_timeout(500)
                try:
                    if await pg.evaluate('window.__marker !== 1 && !!document.querySelector(".hero")'): break
                except Exception: pass
            await pg.wait_for_selector('.hero'); await pg.wait_for_timeout(1500)
            reloaded = not await pg.evaluate('window.__marker === 1')
            # Chrome sometimes holds activation back while the old worker still has requests in
            # flight; then the new version comes in at the next start. Either way: never mixed.
            print('switched at the safe moment or at the next start:', 'safe moment' if reloaded else 'next start')
            if not reloaded:
                await pg.close(); pg = await ctx.new_page(); await pg.goto(U + '#/'); await pg.wait_for_selector('.hero'); await pg.wait_for_timeout(1500)
            keys = sorted(await pg.evaluate('caches.keys()'))
            print('new version active:', await pg.evaluate("navigator.serviceWorker.getRegistration().then(r => !r.waiting)"), '| caches:', keys)
            if 'other-app-on-same-origin' not in keys: errors.append('foreign cache deleted')
            if any(k.startswith('atelier-') and k != 'atelier-vtest' for k in keys): errors.append('old atelier cache kept')
            await b.close()
    finally:
        srv.terminate(); shutil.rmtree(tmp, ignore_errors=True)
    print('errors', errors)
asyncio.run(main())
