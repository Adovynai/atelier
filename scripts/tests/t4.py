import asyncio
from playwright.async_api import async_playwright
U='http://localhost:8765/'

async def skip_shop(pg):
    """Close the «Manglar du noko?» shopping question if it comes up."""
    try:
        await pg.wait_for_selector('dialog[open] button:has-text("Ikkje no")', timeout=1500)
        await pg.click('dialog[open] button:has-text("Ikkje no")'); await pg.wait_for_timeout(300)
    except Exception:
        pass
BUNDLE=__import__('os').environ['REPO'] + '/private/henri-purnell-oppskrifter.json'
async def main():
    async with async_playwright() as p:
        b = await getattr(p, __import__('os').environ.get('BROWSER', 'chromium')).launch(executable_path=(__import__('os').environ.get('CHROME') or None) if __import__('os').environ.get('BROWSER', 'chromium') == 'chromium' else None)
        pg = await (await b.new_context(viewport={'width':390,'height':844})).new_page()
        errs=[]; pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('console', lambda m: m.type=='error' and errs.append(m.text))
        msgs=[]
        async def od(d): msgs.append(d.message.replace('\n',' / ')[:120]); await d.accept()
        pg.on('dialog', lambda d: asyncio.ensure_future(od(d)))
        await pg.goto(U); await pg.wait_for_selector('.actions-grid')
        print('home tiles:', await pg.locator('.actions-grid a').all_inner_texts(), '| links:', await pg.inner_text('.quick-links'))
        await pg.screenshot(path='/tmp/hd/i3-home.png', full_page=True)
        await pg.goto(U+'#/recipes'); await pg.click('button:has-text("+ Ny")'); await pg.wait_for_selector('dialog .choose-option')
        print('sheet:', [x.replace('\n',' – ') for x in await pg.locator('dialog .choose-option').all_inner_texts()])
        await pg.screenshot(path='/tmp/hd/i3-sheet.png')
        await pg.set_input_files('dialog input[type=file]', '/tmp/hd/backup.zip'); await pg.wait_for_timeout(800)
        print('backup refused:', msgs[-1][:80])
        await pg.click('button:has-text("+ Ny")'); await pg.set_input_files('dialog input[type=file]', BUNDLE); await pg.wait_for_timeout(1500)
        print('bundle:', msgs[-1][:60], '| toast:', await pg.locator('.toast').inner_text() if await pg.locator('.toast').count() else None, '| list count:', await pg.locator('.recipe-row').count())
        print('use-mine visible (no beads):', await pg.locator('text=Bruk det eg har').count())
        await pg.goto(U+'#/recipes/hp-prestekrage'); await pg.wait_for_selector('.recipe-detail'); print('ready line (no beads):', await pg.locator('.ready-line').count())
        await pg.click('button:has-text("+ Ny")') if False else None
        await pg.goto(U+'#/recipes'); await pg.click('button:has-text("+ Ny")'); await pg.click('dialog .choose-option:has-text("Skriv inn sjølv")'); await pg.wait_for_selector('.editor'); print('type-in ->', await pg.evaluate('location.hash'))
        # beads with presets
        await pg.goto(U+'#/beads'); await pg.wait_for_selector('.tube'); await pg.locator('.tube').nth(0).click()
        print('presets:', await pg.locator('dialog .preset').count())
        await pg.click('dialog .preset[title="Rosa"]'); print('name/color:', await pg.input_value('dialog input[name=name]'), await pg.input_value('dialog input[name=color]'))
        await pg.screenshot(path='/tmp/hd/i3-bead.png')
        await pg.click('dialog button.primary'); await pg.wait_for_timeout(300)
        await pg.goto(U+'#/recipes'); await pg.wait_for_timeout(500); print('use-mine visible (1 bead):', await pg.locator('text=Bruk det eg har').count())
        await pg.goto(U+'#/recipes/hp-prestekrage'); await pg.wait_for_selector('.recipe-detail'); print('ready line:', await pg.inner_text('.ready-line'))
        # work mode: angre only on complete; photo
        await pg.click('text=Byrj å lage'); await pg.click('dialog button.primary'); await skip_shop(pg); await pg.wait_for_selector('.work-card')
        await pg.click('.big-counter button:has-text("+")'); await pg.wait_for_timeout(300); print('toast completing 1/1:', await pg.locator('.toast').count())
        await pg.evaluate("document.querySelector('.toast')?.remove()")
        for _ in range(2): await pg.click('button[aria-label="Neste del"]'); await pg.wait_for_timeout(300)
        print('part:', await pg.inner_text('.work-card h1'))
        await pg.click('.big-counter button:has-text("+")'); await pg.wait_for_timeout(300); print('toast after plain +:', await pg.locator('.toast').count())
        await pg.click('.big-counter button:has-text("+")'); await pg.wait_for_timeout(300)
        await pg.click('.big-counter button:has-text("+")'); await pg.wait_for_timeout(300)
        print('count:', (await pg.inner_text('.count-display')).replace('\n',' '), '| toast on complete:', await pg.locator('.toast').count())
        await pg.click('text=+ Bilete i dagboka'); await pg.set_input_files('dialog input[name=photo]','/tmp/p0.jpg'); await pg.click('dialog button.primary'); await pg.wait_for_timeout(800)
        print('photo toast:', await pg.inner_text('.toast'), '| still in work mode:', (await pg.evaluate('location.hash'))[:9])
        await pg.goto(U+'#/settings'); await pg.wait_for_timeout(800); print('settings button:', await pg.locator('text=Hent fram tryggleikskopi').count())
        print('errors', errs)
        await b.close()
asyncio.run(main())
