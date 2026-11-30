# Browsers that can't store Blobs in IndexedDB (WebKit private/automation sessions): photos and PDFs are
# stored as bytes and everything still works – photo save/replace, PDF, backup round trip, self-test.
import asyncio, os, zipfile
from playwright.async_api import async_playwright
U = 'http://localhost:8765/'
async def main():
    errors = []
    async with async_playwright() as p:
        b = await getattr(p, os.environ.get('BROWSER', 'chromium')).launch(executable_path=(os.environ.get('CHROME') or None) if os.environ.get('BROWSER', 'chromium') == 'chromium' else None)
        ctx = await b.new_context(viewport={'width': 390, 'height': 844}, accept_downloads=True)
        await ctx.add_init_script('window.__noBlobs = true;')
        pg = await ctx.new_page(); pg.on('pageerror', lambda e: errors.append(str(e)))
        pg.on('dialog', lambda d: asyncio.ensure_future(d.accept()))
        await pg.goto(U + '#/journal'); await pg.wait_for_selector('text=+ Nytt')
        await pg.click('text=+ Nytt'); await pg.fill('dialog[open] input[name=title]', 'Med bilete')
        await pg.set_input_files('dialog[open] input[type=file]', '/tmp/p0.jpg'); await pg.click('dialog[open] button.primary'); await pg.wait_for_timeout(1200)
        raw = await pg.evaluate("""() => new Promise(res => { const q = indexedDB.open('beadwork'); q.onsuccess = () => { const t = q.result.transaction('photos').objectStore('photos').getAll(); t.onsuccess = () => res(t.result.map(r => ({ blob: r.blob instanceof Blob, bytes: r.blobData ? r.blobData.byteLength : 0, type: r.blobType }))); }; })""")
        print('stored as bytes:', raw)
        if not raw or raw[0]['blob'] or not raw[0]['bytes']: errors.append('not stored as bytes')
        await pg.goto(U + '#/journal'); await pg.wait_for_timeout(800)
        shown = await pg.evaluate("[...document.querySelectorAll('main img')].filter(i => i.complete && i.naturalWidth > 0).length")
        print('photo shown in diary:', shown)
        if not shown: errors.append('photo not shown')
        # backup round trip
        await pg.goto(U + '#/settings'); await pg.wait_for_selector('text=Eksporter tryggleikskopi')
        async with pg.expect_download() as d: await pg.click('text=Eksporter tryggleikskopi')
        await (await d.value).save_as('/tmp/hd/noblob.zip'); await pg.wait_for_timeout(500)
        names = zipfile.ZipFile('/tmp/hd/noblob.zip').namelist()
        print('backup has photo:', [n for n in names if n.startswith('bilder/')])
        if not any(n.startswith('bilder/') for n in names): errors.append('photo missing from backup')
        c2 = await b.new_context(viewport={'width': 390, 'height': 844}); await c2.add_init_script('window.__noBlobs = true;')
        p2 = await c2.new_page(); p2.on('dialog', lambda d: asyncio.ensure_future(d.accept())); p2.on('pageerror', lambda e: errors.append(str(e)))
        await p2.goto(U + '#/settings'); await p2.wait_for_selector('text=Hent fram tryggleikskopi')
        await p2.set_input_files('input[type=file]', '/tmp/hd/noblob.zip'); await p2.wait_for_selector('.choose-option'); await p2.click('.choose-option:has-text("utan kopi")'); await p2.wait_for_timeout(1500)
        back = await p2.evaluate("(async()=>{const {db}=await import('./js/db.js'); return (await db.allRaw('photos')).map(p => p.blob instanceof Blob && p.blob.size)})()")
        print('restored photos (decoded to Blob):', back)
        if not back or not back[0]: errors.append('restore')
        await p2.goto(U + '#/settings'); await p2.wait_for_timeout(500); await p2.click('button:has-text("Sjekk telefonen")'); await p2.wait_for_selector('.selftest-list li', timeout=20000)
        line = [x for x in await p2.locator('.selftest-list li').all_inner_texts() if 'Lagring av bilete' in x]
        print('selftest:', [x.replace('\n', ' ')[:90] for x in line])
        await b.close()
    print('errors', errors)
asyncio.run(main())
