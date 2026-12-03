# Photo fields in forms: on a phone «Ta bilete» (camera, capture) and «Vel bilete …» (library/files),
# preview with «Fjern»; on a computer only «Vel bilete …». Diary in both rooms and inspiration.
import asyncio, os
from playwright.async_api import async_playwright
U='http://localhost:8765/'
PHOTOS = "() => new Promise(res => { const q = indexedDB.open('beadwork'); q.onsuccess = () => { const t = q.result.transaction('photos').objectStore('photos').count(); t.onsuccess = () => res(t.result); }; })"

async def main():
    errors=[]
    async with async_playwright() as p:
        name = os.environ.get('BROWSER', 'chromium')
        b = await getattr(p, name).launch(executable_path=(os.environ.get('CHROME') or None) if name == 'chromium' else None)
        phone = await b.new_context(viewport={'width':390,'height':844}, has_touch=True, is_mobile=(name != 'firefox'))
        pg = await phone.new_page(); pg.on('pageerror', lambda e: errors.append(str(e)))
        pg.on('dialog', lambda d: asyncio.ensure_future(d.accept()))

        print('coarse pointer:', await pg.evaluate("(async () => { await new Promise(r => setTimeout(r, 0)); return matchMedia('(pointer: coarse)').matches; })()"))
        await pg.goto(U + '#/journal'); await pg.click('text=+ Nytt'); await pg.wait_for_selector('dialog[open] .photo-pick')
        btns = await pg.locator('dialog[open] .photo-pick button').all_inner_texts(); print('phone buttons:', btns)
        assert btns == ['Ta bilete', 'Vel bilete …'], btns
        cap = await pg.evaluate("[...document.querySelectorAll('dialog[open] .photo-pick input[type=file]')].map(i => i.getAttribute('capture'))")
        print('capture attrs:', cap); assert cap == ['environment', None]
        await pg.screenshot(path='/tmp/hd/s20-form.png')
        # library, preview, remove, then the camera input
        await pg.set_input_files('dialog[open] input[name=photo]', '/tmp/p0.jpg')
        assert await pg.locator('dialog[open] .photo-chosen img').count() == 1
        await pg.screenshot(path='/tmp/hd/s20-chosen.png')
        await pg.click('dialog[open] .photo-chosen button:has-text("Fjern")')
        assert await pg.locator('dialog[open] .photo-chosen').is_hidden()
        await pg.set_input_files('dialog[open] input[capture]', '/tmp/p1.jpg')
        assert await pg.locator('dialog[open] .photo-chosen').is_visible()
        await pg.fill('dialog[open] input[name=title]', 'Teke med kamera'); await pg.click('dialog[open] button.primary'); await pg.wait_for_timeout(1000)
        print('photos after diary entry:', await pg.evaluate(PHOTOS)); assert await pg.evaluate(PHOTOS) == 1
        assert await pg.locator('.entry-plate img[src^="blob:"]').count() == 1

        # removed photo: saving without one stores nothing new
        await pg.click('text=+ Nytt'); await pg.set_input_files('dialog[open] input[name=photo]', '/tmp/p2.jpg')
        await pg.click('dialog[open] .photo-chosen button:has-text("Fjern")')
        await pg.fill('dialog[open] input[name=title]', 'Utan bilete'); await pg.click('dialog[open] button.primary'); await pg.wait_for_timeout(800)
        assert await pg.evaluate(PHOTOS) == 1

        # knitting room diary
        await pg.goto(U + '?rom=strikk#/journal'); await pg.click('text=+ Nytt'); await pg.wait_for_selector('dialog[open] .photo-pick')
        assert await pg.locator('dialog[open] .take-photo').count() == 1
        await pg.set_input_files('dialog[open] input[capture]', '/tmp/p2.jpg'); await pg.fill('dialog[open] input[name=title]', 'Lue')
        await pg.click('dialog[open] button.primary'); await pg.wait_for_timeout(1000)
        assert await pg.evaluate(PHOTOS) == 2

        # inspiration
        r = asyncio.ensure_future(pg.evaluate("async () => { const m = await import('./js/views/inspiration.js'); return m.editInspiration(); }"))
        await pg.wait_for_selector('dialog[open] .photo-pick')
        assert await pg.locator('dialog[open] .take-photo').count() == 1
        await pg.set_input_files('dialog[open] input[capture]', '/tmp/p0.jpg'); await pg.fill('dialog[open] input[name=title]', 'Kofte')
        await pg.click('dialog[open] button.primary'); await r; await pg.wait_for_timeout(500)
        print('photos after inspiration:', await pg.evaluate(PHOTOS)); assert await pg.evaluate(PHOTOS) == 3

        # computer: no camera button
        desk = await b.new_context(viewport={'width':1200,'height':900}); dp = await desk.new_page(); dp.on('pageerror', lambda e: errors.append(str(e)))
        await dp.goto(U + '#/journal'); await dp.click('text=+ Nytt'); await dp.wait_for_selector('dialog[open] .photo-pick')
        btns = await dp.locator('dialog[open] .photo-pick button').all_inner_texts(); print('computer buttons:', btns)
        assert btns == ['Vel bilete …']
        await b.close()
    print('errors', errors)
asyncio.run(main())
