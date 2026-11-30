import asyncio
from playwright.async_api import async_playwright
U='http://localhost:8765/'
BUNDLE=__import__('os').environ['REPO'] + '/private/henri-purnell-oppskrifter.json'
async def main():
    async with async_playwright() as p:
        b = await getattr(p, __import__('os').environ.get('BROWSER', 'chromium')).launch(executable_path=(__import__('os').environ.get('CHROME') or None) if __import__('os').environ.get('BROWSER', 'chromium') == 'chromium' else None)
        pg = await (await b.new_context(viewport={'width':390,'height':844})).new_page()
        errs=[]; pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('console', lambda m: m.type=='error' and errs.append(m.text))
        pg.on('dialog', lambda d: asyncio.ensure_future(d.accept()))
        await pg.goto(U+'#/recipes'); await pg.click('button:has-text("+ Ny")'); await pg.set_input_files('dialog input[type=file]', BUNDLE); await pg.wait_for_timeout(1500)
        await pg.goto(U+'#/recipes'); await pg.wait_for_timeout(500)
        print('technique list:', (await pg.inner_text('.technique-book')).replace('\n',' | '))
        await pg.goto(U+'#/recipes/tk-forsterkning'); await pg.wait_for_timeout(500); await pg.screenshot(path='/tmp/hd/i4-forsterkning.png', full_page=True)
        print('forsterkning:', (await pg.inner_text('.recipe-detail'))[:200].replace('\n',' | '))
        await pg.goto(U+'#/recipes/tk-grunnramme'); await pg.wait_for_timeout(500); print('grunnramme used in:', await pg.locator('text=Blir brukt i').inner_text())
        await pg.goto(U+'#/recipes/hp-anemone'); await pg.click('summary:has-text("Midte")'); print('anemone midte links:', await pg.locator('details[open] .tech-links').inner_text())
        for t,txt in [('Valmue','Rød og fin, prøv mørkere midte'),('Prestekrage','Første forsøk med løkker'),('Anemone','Til mamma')]:
            await pg.goto(U+'#/journal'); await pg.click('text=+ Nytt'); await pg.set_input_files('dialog input[name=photo]','/tmp/p1.jpg'); await pg.fill('dialog input[name=title]', t); await pg.fill('dialog textarea[name=text]', txt); await pg.click('dialog button.primary'); await pg.wait_for_timeout(600)
        await pg.goto(U+'#/journal'); await pg.wait_for_selector('input[type=search]')
        await pg.fill('input[type=search]', 'LØKKER'); await pg.wait_for_timeout(300)
        print('diary search:', await pg.locator('.entry-plate .label-title').all_inner_texts(), '|', await pg.locator('p.muted.small').first.inner_text())
        await pg.screenshot(path='/tmp/hd/i4-diary.png')
        await pg.click('text=Søk òg i oppskrifter og notat'); await pg.wait_for_timeout(800)
        print('full search:', await pg.evaluate('location.hash'), await pg.input_value('input[type=search]'), '| groups:', await pg.locator('.recipe-group h2').all_inner_texts())
        print('errors', errs)
        await b.close()
asyncio.run(main())
