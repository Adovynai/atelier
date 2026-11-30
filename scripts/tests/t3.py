import asyncio
from playwright.async_api import async_playwright
U='http://localhost:8765/'
BUNDLE=__import__('os').environ['REPO'] + '/private/henri-purnell-oppskrifter.json'
DUMP = """() => new Promise(res => { const q = indexedDB.open('beadwork'); q.onsuccess = async () => { const d=q.result; const out={};
  for (const s of d.objectStoreNames) out[s] = await new Promise(r => { const t=d.transaction(s).objectStore(s).getAll(); t.onsuccess=()=>r(t.result); }); d.close(); res(out); }; })"""
async def restore(b, f):
    c = await b.new_context(viewport={'width':390,'height':844}); pg = await c.new_page(); errs=[]; pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.on('dialog', lambda d: asyncio.ensure_future(d.accept()))
    await pg.goto(U+'#/settings'); await pg.wait_for_selector('text=Hent fram tryggleikskopi')
    await pg.set_input_files('input[type=file]', f); await pg.wait_for_selector('.choose-option'); await pg.click('.choose-option:has-text("utan kopi")'); await pg.wait_for_timeout(1500)
    d = await pg.evaluate(DUMP)
    return c, pg, d, errs
async def main():
    async with async_playwright() as p:
        b = await getattr(p, __import__('os').environ.get('BROWSER', 'chromium')).launch(executable_path=(__import__('os').environ.get('CHROME') or None) if __import__('os').environ.get('BROWSER', 'chromium') == 'chromium' else None)
        c, pg, d, e = await restore(b, '/tmp/hd/backup.zip')
        print('v4 zip:', {k: len(v) for k,v in d.items()}, e); await c.close()
        c, pg, d, e = await restore(b, '/tmp/legacy-idea.json')
        print('legacy idea:', [(x['title'], x['recipeId'], x['note']) for x in d['inspiration']], [x['status'] for x in d['projects']], e); await c.close()
        # text size extremes
        c = await b.new_context(viewport={'width':360,'height':740}); pg = await c.new_page(); errs=[]; pg.on('pageerror', lambda x: errs.append(str(x)))
        pg.on('dialog', lambda d: asyncio.ensure_future(d.accept()))
        await pg.goto(U+'#/settings'); await pg.wait_for_selector('text=Hent fram tryggleikskopi'); await pg.set_input_files('input[type=file]', BUNDLE); await pg.wait_for_timeout(1500)
        await pg.select_option('select:near(:text("Tekststorleik"))', 'ekstra'); await pg.wait_for_timeout(300)
        for r in ['#/arbeid/r-hp-valmue', '#/recipes/hp-valmue', '#/recipes/tk-lokkesett', '#/plan', '#/recipes']:
            await pg.goto(U+r); await pg.wait_for_timeout(700)
            if 'recipes/hp' in r: await pg.click('details.component >> nth=0 >> summary')
            ov = await pg.evaluate('document.documentElement.scrollWidth - document.documentElement.clientWidth')
            print(r, 'horizontal overflow px:', ov)
        await pg.goto(U+'#/arbeid/r-hp-valmue'); await pg.wait_for_timeout(500); await pg.screenshot(path='/tmp/hd/v5-work-xl.png', full_page=True)
        await pg.goto(U+'#/recipes/tk-lokkesett'); await pg.wait_for_timeout(500); await pg.screenshot(path='/tmp/hd/v5-tech.png', full_page=True)
        await pg.goto(U+'#/recipes'); await pg.wait_for_timeout(500); await pg.screenshot(path='/tmp/hd/v5-list.png')
        # undo cannot go below 0 / above total
        await pg.goto(U+'#/arbeid/r-hp-valmue'); await pg.wait_for_selector('.work-card')
        await pg.click('button.count-display'); await pg.fill('dialog input[name=n]','1'); await pg.click('dialog button.primary'); await pg.wait_for_timeout(300)
        await pg.click('.big-counter button:has-text("−")'); await pg.click('.toast button'); await pg.wait_for_timeout(300)
        print('undo to 1:', (await pg.inner_text('.count-display')).replace('\n',' '))
        print('errors', errs)
        await b.close()
asyncio.run(main())
