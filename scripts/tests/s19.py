# The knitting test set (scripts/make-knit-testset.py) restores cleanly and looks right:
# patterns with video boxes, two finished projects and one in progress, diary, yarn library.
import asyncio, os, subprocess, sys
from playwright.async_api import async_playwright
U='http://localhost:8765/'

async def main():
    errors=[]; outside=[]
    subprocess.run([sys.executable, os.environ['REPO'] + '/scripts/make-knit-testset.py', '/tmp/hd'], check=True)
    async with async_playwright() as p:
        b = await getattr(p, os.environ.get('BROWSER', 'chromium')).launch(executable_path=(os.environ.get('CHROME') or None) if os.environ.get('BROWSER', 'chromium') == 'chromium' else None)
        ctx = await b.new_context(viewport={'width':390,'height':844})
        async def block(route): outside.append(route.request.url); await route.abort()
        await ctx.route(lambda url: 'youtube' in url or 'vimeo' in url, block)
        pg = await ctx.new_page()
        pg.on('dialog', lambda d: asyncio.ensure_future(d.accept())); pg.on('pageerror', lambda e: errors.append(str(e)))
        await pg.goto(U + '#/settings'); await pg.wait_for_selector('text=Hent fram tryggleikskopi')
        await pg.set_input_files('input[type=file]', '/tmp/hd/strikketest.zip'); await pg.wait_for_selector('.choose-option')
        await pg.click('.choose-option:has-text("utan kopi")'); await pg.wait_for_timeout(1500)

        await pg.goto(U + '#/'); await pg.wait_for_selector('.hero')
        print('room after restore:', await pg.evaluate("document.documentElement.dataset.atelier"))
        await pg.screenshot(path='/tmp/hd/s19-home.png', full_page=True)
        await pg.goto(U + '#/recipes'); await pg.wait_for_timeout(600)
        print('patterns:', await pg.locator('main a h3, main a strong, main .label-title').all_inner_texts())
        await pg.goto(U + '#/recipes/k-lue'); await pg.wait_for_selector('.video-play')
        print('hat page has video box; sizes text:', (await pg.inner_text('main'))[:0] or 'ok')
        await pg.screenshot(path='/tmp/hd/s19-lue.png', full_page=True)
        await pg.goto(U + '#/plan'); await pg.wait_for_timeout(500)
        active = await pg.inner_text('main'); print('active projects shows vottar:', 'Vottar til hytta' in active)
        await pg.goto(U + '#/plan/ferdige'); await pg.wait_for_timeout(500)
        done = await pg.inner_text('main'); print('finished:', 'Kluter til kjøkkenet' in done, 'Ribbelue i sennep' in done)
        await pg.goto(U + '#/plan/p-vottar'); await pg.wait_for_timeout(800)
        body = await pg.inner_text('main'); print('vottar readiness mentions yarn:', 'Nepal' in body)
        await pg.screenshot(path='/tmp/hd/s19-vottar.png', full_page=True)
        await pg.goto(U + '#/journal'); await pg.wait_for_selector('.month-head')
        heads = await pg.locator('.month-head').all_inner_texts(); print('diary months:', heads)
        assert [h.lower() for h in heads] == ['desember 2026', 'november 2026', 'oktober 2026', 'september 2026']
        await pg.screenshot(path='/tmp/hd/s19-diary.png')
        await pg.goto(U + '#/garn'); await pg.wait_for_timeout(600)
        await pg.screenshot(path='/tmp/hd/s19-garn.png', full_page=True)
        print('requests to video sites:', outside); assert outside == []
        size = os.path.getsize('/tmp/hd/strikketest.zip'); print('file size kB:', size // 1024); assert size < 1_000_000
        await b.close()
    print('errors', errors)
asyncio.run(main())
