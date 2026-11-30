# Shopping list grouped by project, filled when a project starts / a pattern goes to inspiration, ticking updates the library.
import asyncio, os
from playwright.async_api import async_playwright
U='http://localhost:8765/'
P = '{"type":"strikkemønster","name":"Lue","category":"lue","sizes":["S","M"],"yarns":[{"label":"Hovudfarge","yarnName":"Sandnes Garn Peer Gynt","unit":"g","amounts":[150,200]}],"needles":[{"label":"Rundpinne","mm":4,"cm":40}],"sections":[{"name":"Lue","text":"Legg opp 96 (104) m."}]}'
P2 = '{"type":"strikkemønster","name":"Vottar","category":"votter","sizes":["Dame"],"yarns":[{"label":"Botn","yarnName":"Finull","unit":"g","amounts":[100]}],"needles":[{"label":"Strømpepinnar","mm":3}],"sections":[{"name":"Hand","text":""}]}'
Y = '{"type":"garn","brand":"Sandnes Garn","name":"Peer Gynt","ballGrams":50,"ballMetres":91,"colourName":"Natur","colourCode":"1012","lot":"2231"}'
async def main():
    errors=[]
    async with async_playwright() as p:
        b = await getattr(p, os.environ.get('BROWSER', 'chromium')).launch(executable_path=(os.environ.get('CHROME') or None) if os.environ.get('BROWSER', 'chromium') == 'chromium' else None)
        ctx = await b.new_context(viewport={'width':390,'height':844}); pg = await ctx.new_page()
        if __import__('os').environ.get('BROWSER', 'chromium') == 'chromium': await ctx.grant_permissions(['clipboard-read','clipboard-write'], origin=U.rstrip('/'))  # WebKit has no clipboard permissions
        msgs=[]; pg.on('dialog', lambda d: (msgs.append(d.message), asyncio.ensure_future(d.accept()))); pg.on('pageerror', lambda e: errors.append(str(e)))
        await pg.goto(U+'?rom=strikk#/garn'); await pg.wait_for_timeout(700)
        print('tabs:', await pg.locator('.segmented a').all_inner_texts())
        # 2 balls of Peer Gynt on the shelf
        await pg.click('text=+ Nytt garn'); await pg.click('dialog .choose-option:has-text("Lim inn")'); await pg.fill('dialog textarea[name=text]', Y); await pg.click('dialog button.primary'); await pg.fill('dialog input[name=amount]','2'); await pg.click('dialog button.primary'); await pg.wait_for_timeout(600)
        # a needle set without the sizes the patterns need (an empty needle library would skip the check)
        await pg.goto(U+'#/garn/pinnar'); await pg.wait_for_timeout(300); await pg.click('button:has-text("+ Ny")'); await pg.click('.choose-option:has-text("Sett med")')
        await pg.fill('dialog input[name=name]','KnitPro'); await pg.fill('dialog input[name=tipsMm]','2,5'); await pg.click('dialog button.primary'); await pg.wait_for_timeout(400)
        for js in (P, P2):
            await pg.goto(U+'#/recipes'); await pg.wait_for_timeout(400); await pg.click('text=+ Nytt mønster'); await pg.click('dialog .choose-option:has-text("Lim inn")'); await pg.fill('dialog textarea[name=text]', js); await pg.click('dialog button.primary'); await pg.wait_for_selector('.size-picker, h1'); await pg.wait_for_timeout(500)
        # inspiration from Vottar: unticked
        await pg.click('text=Lagre til inspirasjon'); await pg.click('dialog button.primary'); await pg.wait_for_selector('dialog[open] button:has-text("Legg på handlelista")')
        boxes = pg.locator('dialog[open] input[type=checkbox]'); n = await boxes.count()
        print('inspo dialog:', n, 'ticked:', [await boxes.nth(i).is_checked() for i in range(n)], await pg.locator('dialog[open] label').all_inner_texts())
        await boxes.nth(0).check(); await pg.click('dialog[open] button:has-text("Legg på handlelista")'); await pg.wait_for_timeout(500)
        # start project from Lue in M: ticked
        await pg.goto(U+'#/recipes'); await pg.wait_for_timeout(400); await pg.click('.recipe-row:has-text("Lue")'); await pg.wait_for_selector('.size-picker'); await pg.click('.size-picker button:has-text("M")')
        await pg.click('text=Byrj å strikke'); await pg.click('dialog button.primary'); await pg.wait_for_selector('dialog[open] button:has-text("Legg på handlelista")')
        boxes = pg.locator('dialog[open] input[type=checkbox]'); n = await boxes.count()
        print('project dialog:', [await boxes.nth(i).is_checked() for i in range(n)], await pg.locator('dialog[open] label').all_inner_texts())
        await pg.click('dialog[open] button:has-text("Legg på handlelista")'); await pg.wait_for_timeout(700)
        # the list
        await pg.goto(U+'#/'); await pg.wait_for_timeout(600); await pg.click('.quick-links a:has-text("Handleliste")'); await pg.wait_for_selector('.shop-group')
        print('hash:', await pg.evaluate('location.hash'))
        print('groups:', [x.split('\n')[0] for x in await pg.locator('.shop-group').all_inner_texts()])
        print('lue lines:', await pg.locator('.shop-group').first.locator('li').all_inner_texts())
        print('inspo open?', await pg.locator('details.shop-group').first.evaluate('e=>e.open'))
        await pg.click('button:has-text("Kopier handlelista")'); await pg.wait_for_timeout(300); print('copied:\n' + await pg.evaluate("navigator.clipboard.readText().catch(e => '(clipboard not readable here: ' + e.name + ')')"))
        # tick yarn → add to shelf with dye lot
        await pg.locator('.shop-group').first.locator('li:has-text("Peer Gynt") input').check()
        await pg.click('.choose-option:has-text("Legg i garnhylla")'); print('lot prefilled:', await pg.input_value('dialog input[name=lot]'), '| balls:', await pg.input_value('dialog input[name=amount]'))
        await pg.click('dialog button.primary'); await pg.wait_for_timeout(600)
        await pg.locator('.shop-group').first.locator('li:has-text("Rundpinne") input').check(); await pg.click('.choose-option:has-text("Legg til i pinnane")'); await pg.wait_for_timeout(600)
        print('after ticks:', await pg.locator('.shop-group').first.locator('li.done').count(), 'done')
        await pg.goto(U+'#/garn'); await pg.wait_for_timeout(500); print('shelf:', (await pg.locator('.yarn-card').first.inner_text()).replace('\n',' | '))
        await pg.goto(U+'#/garn/pinnar'); await pg.wait_for_timeout(400); print('needles:', await pg.locator('.supply').all_inner_texts())
        # recheck now says covered
        await pg.goto(U+'#/garn/handleliste'); await pg.wait_for_timeout(500); msgs.clear()
        await pg.locator('.shop-group').first.locator('button:has-text("Sjekk på nytt")').click(); await pg.wait_for_timeout(800)
        print('recheck toast:', await pg.locator('.toast').all_inner_texts())
        # equipment marked missing shows up
        await pg.goto(U+'#/garn/utstyr'); await pg.wait_for_timeout(400); await pg.click('text=Start med ei liste'); await pg.wait_for_timeout(500)
        await pg.locator('.supply-line .badge').first.click(); await pg.locator('.supply-line .badge').first.click(); await pg.wait_for_timeout(300)
        await pg.goto(U+'#/garn/handleliste'); await pg.wait_for_timeout(500); print('equipment:', await pg.locator('.shop-list li').all_inner_texts())
        # finish the project → asked to tidy
        await pg.goto(U+'#/plan'); await pg.wait_for_timeout(400); await pg.locator('.project-card').first.click(); await pg.wait_for_timeout(500)
        await pg.click('text=Merk som ferdig'); msgs.clear(); await pg.click('.choose-option:has-text("ikkje no")'); await pg.wait_for_timeout(600)
        print('tidy asked:', msgs)
        # bead room uses the same list
        await pg.goto(U+'?rom=perler#/beads/handleliste'); await pg.wait_for_timeout(700)
        print('bead list:', await pg.locator('h2').all_inner_texts())
        await b.close()
    print('errors', errors)
asyncio.run(main())
