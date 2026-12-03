# Knitting library: yarn + colours, needles (set + fixed, size view), equipment (scoped to the room), backup round trip.
import asyncio, zipfile, json, os
from playwright.async_api import async_playwright
U='http://localhost:8765/'
async def main():
    errors=[]
    async with async_playwright() as p:
        b = await getattr(p, os.environ.get('BROWSER', 'chromium')).launch(executable_path=(os.environ.get('CHROME') or None) if os.environ.get('BROWSER', 'chromium') == 'chromium' else None)
        ctx = await b.new_context(viewport={'width':390,'height':844}, accept_downloads=True); pg = await ctx.new_page()
        pg.on('dialog', lambda d: asyncio.ensure_future(d.accept())); pg.on('pageerror', lambda e: errors.append(str(e)))
        # bead equipment first, so we can check it stays in the bead room
        await pg.goto(U+'?rom=perler#/beads/utstyr'); await pg.wait_for_timeout(800); await pg.click('text=Start med vanleg utstyr'); await pg.wait_for_timeout(600)
        bead_sup = await pg.locator('.supply').count()
        await pg.goto(U+'?rom=strikk'); await pg.wait_for_selector('.room-switch'); await pg.click('a[href="#/garn"]'); await pg.wait_for_timeout(500)
        print('tabs:', await pg.locator('.segmented a').all_inner_texts())
        await pg.click('text=+ Nytt garn'); await pg.click('dialog .choose-option:has-text("Skriv inn")')
        await pg.fill('dialog input[name=name]','Peer Gynt'); await pg.fill('dialog input[name=brand]','Sandnes Garn'); await pg.evaluate("document.querySelectorAll('dialog[open] details.more-fields').forEach(d => d.open = true)"); await pg.fill('dialog input[name=fibre]','100 % ull')
        await pg.select_option('dialog select[name=weightClass]','dk'); await pg.fill('dialog input[name=ballGrams]','50'); await pg.fill('dialog input[name=ballMetres]','91')
        await pg.set_input_files('dialog input[name=photo]','/tmp/p1.jpg'); await pg.click('dialog button.primary'); await pg.wait_for_timeout(1000)
        print('after new yarn ->', await pg.evaluate('location.hash')[:9] if False else (await pg.evaluate('location.hash'))[:9])
        # a new yarn goes straight on to its first colour
        await pg.wait_for_selector('dialog[open] input[name=colourName]'); await pg.fill('dialog input[name=colourName]','Djup raud'); await pg.fill('dialog input[name=colourCode]','4219'); await pg.fill('dialog input[name=lot]','2231'); await pg.fill('dialog input[name=balls]','2,5'); await pg.click('dialog button.primary'); await pg.wait_for_timeout(600)
        print('stock:', (await pg.locator('.stock-row').first.inner_text()).replace('\n',' | '))
        await pg.click('[aria-label="Eitt nøste meir"]'); await pg.wait_for_timeout(500)
        print('after +:', (await pg.locator('.stock-row .muted').first.inner_text()))
        await pg.goto(U+'#/garn'); await pg.wait_for_timeout(500); print('shelf:', (await pg.locator('.yarn-card').first.inner_text()).replace('\n',' | '))
        # needles
        await pg.goto(U+'#/garn/pinnar'); await pg.wait_for_timeout(400); await pg.click('button:has-text("+ Ny")'); await pg.click('.choose-option:has-text("Sett med")')
        await pg.fill('dialog input[name=name]','KnitPro Symfonie'); await pg.fill('dialog input[name=system]','KnitPro'); await pg.fill('dialog input[name=tipsMm]','3,5 4 4,5 5 6'); await pg.fill('dialog input[name=cablesCm]','60 80 100'); await pg.click('dialog button.primary'); await pg.wait_for_timeout(500)
        await pg.click('button:has-text("+ Ny")'); await pg.click('.choose-option:has-text("Rundpinnar")'); await pg.fill('dialog input[name=mm]','2,5'); await pg.fill('dialog input[name=cm]','40'); await pg.click('dialog button.primary'); await pg.wait_for_timeout(500)
        await pg.click('button:has-text("+ Ny")'); await pg.click('.choose-option:has-text("Strømpepinnar")'); await pg.fill('dialog input[name=mm]','4'); await pg.click('dialog button.primary'); await pg.wait_for_timeout(500)
        print('needles:', [x.replace('\n',' | ') for x in await pg.locator('.supply').all_inner_texts()])
        await pg.click('text=Etter storleik'); await pg.wait_for_timeout(300); print('sizes:', (await pg.locator('.size-list').inner_text()).replace('\n',' '))
        # equipment
        await pg.goto(U+'#/garn/utstyr'); await pg.wait_for_timeout(400); print('equipment empty:', await pg.locator('.supply').count())
        await pg.click('text=Start med ei liste'); await pg.wait_for_timeout(600); n=await pg.locator('.supply').count()
        await pg.locator('.supply-line .badge').first.click(); await pg.wait_for_timeout(400)
        print('equipment:', n, '| first badge:', await pg.locator('.supply-line .badge').first.inner_text())
        await pg.click('button:has-text("+ Ny")'); await pg.click('.choose-option:has-text("Knappar")'); await pg.fill('dialog input[name=name]','Tinnknappar'); await pg.fill('dialog input[name=spec]','8 stk, 15 mm'); await pg.click('dialog button.primary'); await pg.wait_for_timeout(500)
        print('groups:', await pg.locator('.supply-group h2').all_inner_texts())
        await pg.goto(U+'?rom=perler#/beads/utstyr'); await pg.wait_for_timeout(800)
        print('bead equipment unchanged:', await pg.locator('.supply').count() == bead_sup, bead_sup)
        # backup round trip
        await pg.goto(U+'#/settings'); await pg.wait_for_timeout(600)
        async with pg.expect_download() as d: await pg.click('text=Lagre tryggleikskopi')
        z=await d.value; await z.save_as('/tmp/hd/knit.zip')
        m=json.loads(zipfile.ZipFile('/tmp/hd/knit.zip').read('data.json'))['data']
        print('backup:', len(m['yarns']), len(m['yarnStock']), len(m['needles']), 'supplies strikk/perler', sum(1 for s in m['supplies'] if s.get('atelier')=='strikk'), sum(1 for s in m['supplies'] if not s.get('atelier')), m['yarnStock'][0]['grams'], m['needles'][0].get('tipsMm') or m['needles'][-1].get('tipsMm'))
        c2 = await b.new_context(viewport={'width':390,'height':844}); p2 = await c2.new_page(); p2.on('dialog', lambda d: asyncio.ensure_future(d.accept())); p2.on('pageerror', lambda e: errors.append(str(e)))
        await p2.goto(U+'#/settings'); await p2.wait_for_selector('text=Hent fram tryggleikskopi')
        await p2.set_input_files('input[type=file]', '/tmp/hd/knit.zip'); await p2.wait_for_selector('.choose-option'); await p2.click('.choose-option:has-text("utan kopi")'); await p2.wait_for_timeout(2000)
        await p2.goto(U+'?rom=strikk#/garn/utstyr'); await p2.wait_for_timeout(800); print('restored equipment:', await p2.locator('.supply').count() == n + 1)
        await p2.goto(U+'#/garn'); await p2.wait_for_timeout(800); print('restored shelf:', (await p2.locator('.yarn-card').first.inner_text()).replace('\n',' | '))
        await p2.screenshot(path='/tmp/s3-shelf.png')
        await b.close()
    print('errors', errors)
asyncio.run(main())
