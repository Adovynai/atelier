import asyncio
from playwright.async_api import async_playwright
U='http://localhost:8765/'
BUNDLE=__import__('os').environ['REPO'] + '/private/henri-purnell-oppskrifter.json'
async def main():
    async with async_playwright() as p:
        b = await getattr(p, __import__('os').environ.get('BROWSER', 'chromium')).launch(executable_path=(__import__('os').environ.get('CHROME') or None) if __import__('os').environ.get('BROWSER', 'chromium') == 'chromium' else None)
        ctx = await b.new_context(viewport={'width':390,'height':844}); pg = await ctx.new_page()
        errs=[]; pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('console', lambda m: m.type=='error' and errs.append(m.text))
        pg.on('dialog', lambda d: asyncio.ensure_future(d.accept()))
        await pg.goto(U+'#/settings'); await pg.wait_for_selector('text=Hent fram tryggleikskopi')
        await pg.set_input_files('input[type=file]', BUNDLE); await pg.wait_for_timeout(1500)
        for r in ['#/', '#/recipes', '#/recipes/hp-prestekrage', '#/recipes/tk-grunnramme', '#/plan', '#/plan/inspirasjon', '#/plan/ferdige', '#/plan/ferdige/samling', '#/journal', '#/herbarium', '#/exlibris', '#/beads/handleliste', '#/settings', '#/arbeid/r-hp-prestekrage']:
            await pg.goto(U+r); await pg.wait_for_timeout(700)
            t=(await pg.inner_text('main'))[:140].replace('\n',' | ')
            print(r, '=>', t)
        print('errors', errs)
        await b.close()
asyncio.run(main())
