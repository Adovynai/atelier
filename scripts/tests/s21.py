# «Skriv i dagboka» in knitting work mode: the diary form opens over work mode, the entry is linked to
# the project, and she stays where she was with rows and counters untouched.
import asyncio, os, subprocess, sys
from playwright.async_api import async_playwright
U='http://localhost:8765/'

async def main():
    errors=[]
    subprocess.run([sys.executable, os.environ['REPO'] + '/scripts/make-knit-testset.py', '/tmp/hd'], check=True, stdout=subprocess.DEVNULL)
    async with async_playwright() as p:
        b = await getattr(p, os.environ.get('BROWSER', 'chromium')).launch(executable_path=(os.environ.get('CHROME') or None) if os.environ.get('BROWSER', 'chromium') == 'chromium' else None)
        ctx = await b.new_context(viewport={'width':390,'height':844})
        pg = await ctx.new_page(); pg.on('dialog', lambda d: asyncio.ensure_future(d.accept())); pg.on('pageerror', lambda e: errors.append(str(e)))
        await pg.goto(U + '#/settings'); await pg.wait_for_selector('text=Hent fram tryggleikskopi')
        await pg.set_input_files('input[type=file]', '/tmp/hd/strikketest.zip'); await pg.wait_for_selector('.choose-option')
        await pg.click('.choose-option:has-text("utan kopi")'); await pg.wait_for_timeout(1500)

        await pg.goto(U + '#/arbeid/p-vottar'); await pg.wait_for_selector('.row-count')
        await pg.click('.counter-buttons .plus'); await pg.wait_for_timeout(300)
        rows = await pg.inner_text('.row-count'); print('rows before:', rows)
        btn = pg.locator('button.write-diary')
        box = await btn.bounding_box(); print('button visible without scrolling:', box and box['y'] + box['height'] <= 844)
        await pg.screenshot(path='/tmp/hd/s21-work.png')
        await btn.click(); await pg.wait_for_selector('dialog[open] .photo-pick')
        print('title prefilled:', await pg.input_value('dialog[open] input[name=title]'), '| project:', await pg.input_value('dialog[open] select[name=projectId]'))
        assert await pg.input_value('dialog[open] input[name=title]') == 'Vottar til hytta'
        assert await pg.input_value('dialog[open] select[name=projectId]') == 'p-vottar'
        assert await pg.input_value('dialog[open] textarea[name=text]') == ''
        await pg.set_input_files('dialog[open] input[name=photo]', '/tmp/p0.jpg'); await pg.fill('dialog[open] textarea[name=text]', 'Første votten nesten ferdig.')
        await pg.click('dialog[open] button.primary'); await pg.wait_for_timeout(900)
        print('toast:', await pg.inner_text('.toast'), '| hash:', await pg.evaluate('location.hash'), '| rows after:', await pg.inner_text('.row-count'))
        assert await pg.evaluate('location.hash') == '#/arbeid/p-vottar' and await pg.inner_text('.row-count') == rows
        # cancel changes nothing
        await btn.click(); await pg.click('dialog[open] button:has-text("Avbryt")'); await pg.wait_for_timeout(300)
        assert await pg.evaluate('location.hash') == '#/arbeid/p-vottar'
        n = await pg.evaluate("async () => { const { db } = await import('./js/db.js'); return (await db.all('journal')).filter(e => e.projectId === 'p-vottar').length; }")
        print('vottar entries:', n); assert n == 3
        await b.close()
    print('errors', errors)
asyncio.run(main())
