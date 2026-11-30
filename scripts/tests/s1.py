import asyncio
from playwright.async_api import async_playwright
U='http://localhost:8765/'
BUNDLE=__import__('os').environ['REPO'] + '/private/henri-purnell-oppskrifter.json'
DUMP = """() => new Promise(res => { const q = indexedDB.open('beadwork'); q.onsuccess = async () => { const d=q.result; const out={v:d.version};
  for (const s of ['journal','projects','recipes','inspiration']) out[s] = await new Promise(r => { const t=d.transaction(s).objectStore(s).getAll(); t.onsuccess=()=>r(t.result.map(x=>[x.title||x.name, x.atelier||'-'])); }); d.close(); res(out); }; })"""
async def main():
    async with async_playwright() as p:
        b = await getattr(p, __import__('os').environ.get('BROWSER', 'chromium')).launch(executable_path=(__import__('os').environ.get('CHROME') or None) if __import__('os').environ.get('BROWSER', 'chromium') == 'chromium' else None)
        pg = await (await b.new_context(viewport={'width':390,'height':844})).new_page()
        errs=[]; pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('console', lambda m: m.type=='error' and errs.append(m.text))
        pg.on('dialog', lambda d: asyncio.ensure_future(d.accept()))
        await pg.goto(U+'#/recipes'); await pg.click('button:has-text("+ Ny")'); await pg.set_input_files('dialog input[type=file]', BUNDLE); await pg.wait_for_timeout(1500)
        await pg.goto(U+'#/journal'); await pg.click('text=+ Nytt'); await pg.set_input_files('dialog input[name=photo]','/tmp/p0.jpg'); await pg.fill('dialog input[name=title]','Prestekrage'); await pg.click('dialog button.primary'); await pg.wait_for_timeout(600)
        await pg.goto(U); await pg.wait_for_selector('.hero'); print('switch shown in bead room:', await pg.locator('.room-switch').count() == 1)
        await pg.screenshot(path='/tmp/hd/r-perler-home.png', full_page=True)
        await pg.goto(U+'?rom=strikk'); await pg.wait_for_selector('.room-switch'); await pg.wait_for_timeout(600)
        print('room:', await pg.evaluate('document.documentElement.dataset.atelier'), await pg.inner_text('h1'))
        await pg.screenshot(path='/tmp/hd/r-strikk-empty.png', full_page=True)
        for img,t in [('/tmp/p2.jpg','Lusekofte til Ingrid'),('/tmp/p1.jpg','Vottar i selbumønster'),('/tmp/p3.jpg','Lue med rosebord')]:
            await pg.goto(U+'#/journal'); await pg.wait_for_timeout(500); await pg.click('text=+ Nytt'); await pg.set_input_files('dialog input[name=photo]', img); await pg.fill('dialog input[name=title]', t); await pg.click('dialog button.primary'); await pg.wait_for_timeout(1800)
        print('after loop: dialogs', await pg.locator('dialog[open]').count(), 'hash', await pg.evaluate('location.hash'), 'entries', await pg.locator('.entry-plate').count())
        await pg.goto(U+'#/plan'); await pg.wait_for_selector('nav.segmented'); print('before +Ny dialogs', await pg.locator('dialog[open]').count()); await pg.click('button:has-text("+ Ny")'); await pg.wait_for_timeout(500)
        print('knit picker options (no bead recipes):', await pg.locator('dialog .choose-option').all_inner_texts(), 'dialogs:', await pg.locator('dialog[open]').count(), errs)
        await pg.screenshot(path='/tmp/hd/dbg.png'); print('dialog text:', (await pg.locator('dialog[open]').first.inner_text())[:200] if await pg.locator('dialog[open]').count() else None)
        await pg.click('dialog .choose-option:has-text("Utan mønster")'); await pg.fill('dialog input[name=name]','Lusekofte str. 4 år'); await pg.click('dialog button.primary'); await pg.wait_for_timeout(500)
        await pg.goto(U); await pg.wait_for_timeout(800); await pg.screenshot(path='/tmp/hd/r-strikk-home.png', full_page=True)
        await pg.goto(U+'#/exlibris'); await pg.wait_for_timeout(500); await pg.screenshot(path='/tmp/hd/r-strikk-exlibris.png')
        await pg.goto(U+'#/garn'); await pg.wait_for_timeout(400); await pg.screenshot(path='/tmp/hd/r-strikk-garn.png')
        await pg.goto(U+'#/recipes'); await pg.wait_for_timeout(500); print('strikk recipes list:', await pg.locator('.recipe-row').count(), '| journal:', await pg.locator('.entry-plate').count() if False else '')
        await pg.goto(U+'#/journal'); await pg.wait_for_timeout(500); print('strikk journal entries:', await pg.locator('.entry-plate').count())
        await pg.screenshot(path='/tmp/hd/r-strikk-journal.png', full_page=True)
        # back to perler
        await pg.goto(U); await pg.click('.room-switch button:has-text("HERBARIUM")'); await pg.wait_for_timeout(500)
        await pg.goto(U+'#/journal'); await pg.wait_for_timeout(500); print('perler journal entries:', await pg.locator('.entry-plate').count())
        await pg.goto(U+'#/recipes'); await pg.wait_for_timeout(500); print('perler recipes:', await pg.locator('.recipe-row').count())
        # nfc forces perler
        await pg.goto(U+'?rom=strikk'); await pg.wait_for_timeout(500)
        await pg.goto(U+'?rom=perler'); await pg.wait_for_timeout(800); print('nfc ->', await pg.evaluate('document.documentElement.dataset.atelier'), await pg.evaluate('location.href'))
        print(await pg.evaluate(DUMP))
        print('errors', errs)
        await b.close()
asyncio.run(main())
