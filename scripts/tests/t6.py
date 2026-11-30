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
        pg = await (await b.new_context(viewport={'width':360,'height':740})).new_page()
        errs=[]; pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.on('dialog', lambda d: asyncio.ensure_future(d.accept()))
        await pg.goto(U+'#/recipes'); await pg.click('button:has-text("+ Ny")'); await pg.set_input_files('dialog input[type=file]', BUNDLE); await pg.wait_for_timeout(1500)
        await pg.goto(U+'#/recipes/hp-krysantemum'); await pg.click('text=Byrj å lage'); await pg.click('dialog button.primary'); await skip_shop(pg); await pg.wait_for_selector('.work-card')
        print('top:', await pg.inner_text('.work-top .back'), '| bottom:', await pg.inner_text('.back-to'))
        await pg.screenshot(path='/tmp/hd/i5-work.png', full_page=True)
        await pg.click('.back-to'); await pg.wait_for_timeout(500); print('->', await pg.evaluate('location.hash'), (await pg.inner_text('h1')))
        await pg.goto(U+'#/arbeid/r-hp-valmue'); await pg.wait_for_selector('.work-card'); print('recipe session:', await pg.inner_text('.work-top .back'), '|', await pg.inner_text('.back-to'))
        print('errors', errs)
        await b.close()
asyncio.run(main())
