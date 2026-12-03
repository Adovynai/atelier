# Knitting patterns with sizes, projects and knitting mode, readiness against the library, backup round trip.
import asyncio, zipfile, json, os
from playwright.async_api import async_playwright
U='http://localhost:8765/'

async def skip_shop(pg):
    """Close the «Manglar du noko?» shopping question if it comes up."""
    try:
        await pg.wait_for_selector('dialog[open] button:has-text("Ikkje no")', timeout=1500)
        await pg.click('dialog[open] button:has-text("Ikkje no")'); await pg.wait_for_timeout(300)
    except Exception:
        pass
TXT = "## Vrangbord\nLegg opp 160 (176) 192 (208) m på rundpinne 3.\n• Strikk 2 r, 2 vr i 4-4-5-5 cm.\nAuk 8 (8) 10 (10) m jamt fordelt."
async def main():
    errors=[]
    async with async_playwright() as p:
        b = await getattr(p, os.environ.get('BROWSER', 'chromium')).launch(executable_path=(os.environ.get('CHROME') or None) if os.environ.get('BROWSER', 'chromium') == 'chromium' else None)
        ctx = await b.new_context(viewport={'width':390,'height':844}, accept_downloads=True); pg = await ctx.new_page()
        pg.on('dialog', lambda d: asyncio.ensure_future(d.accept())); pg.on('pageerror', lambda e: errors.append(str(e)))
        await pg.goto(U+'?rom=strikk#/garn'); await pg.wait_for_timeout(800)
        # library: one yarn with 300 g, a needle set
        await pg.click('text=+ Nytt garn'); await pg.click('dialog .choose-option:has-text("Skriv inn")'); await pg.fill('dialog input[name=name]','Peer Gynt'); await pg.fill('dialog input[name=brand]','Sandnes Garn'); await pg.fill('dialog input[name=ballGrams]','50'); await pg.click('dialog button.primary'); await pg.wait_for_timeout(700)
        await pg.wait_for_selector('dialog[open] input[name=colourName]'); await pg.fill('dialog input[name=colourName]','Natur'); await pg.fill('dialog input[name=balls]','6'); await pg.click('dialog button.primary'); await pg.wait_for_timeout(500)
        await pg.goto(U+'#/garn/pinnar'); await pg.wait_for_timeout(300); await pg.click('button:has-text("+ Ny")'); await pg.click('.choose-option:has-text("Sett med")')
        await pg.fill('dialog input[name=name]','KnitPro'); await pg.fill('dialog input[name=tipsMm]','3 3,5 4'); await pg.click('dialog button.primary'); await pg.wait_for_timeout(400)
        # pattern
        await pg.goto(U+'#/recipes'); await pg.wait_for_timeout(500); print('list empty:', await pg.locator('.empty').inner_text())
        await pg.click('text=+ Nytt mønster'); await pg.click('dialog .choose-option:has-text("Skriv inn")'); await pg.wait_for_selector('.editor')
        await pg.fill('.editor input[placeholder="t.d. Lusekofte"]','Lusekofte'); await pg.fill('.editor input[placeholder^="t.d. 2 år"]','2 år, 4 år, 6 år, 8 år')
        await pg.fill('.edit-row input[placeholder="t.d. Hovudfarge"]','Hovudfarge'); await pg.select_option('.edit-row select >> nth=0', label='Sandnes Garn Peer Gynt')
        await pg.fill('.edit-row input[placeholder^="t.d. 200"]','200 – 250 – 300 – 350')
        await pg.fill('.edit-row input[placeholder="3,5"]','3'); await pg.fill('.edit-row input[placeholder="t.d. Rundpinne, vrangbord"]','Rundpinne')
        await pg.click('text=+ Pinne'); await pg.locator('.edit-row input[placeholder="3,5"]').nth(1).fill('4,5')
        await pg.click('text=+ Mål'); await pg.fill('.edit-row input[placeholder="t.d. Overvidd"]','Overvidd'); await pg.fill('.edit-row input[placeholder^="t.d. 62"]','62 – 68 – 74 – 80')
        await pg.fill('.edit-row input[placeholder="t.d. Bol"]','Bol'); await pg.locator('.edit-row textarea').first.fill(TXT)
        await pg.click('text=+ Del'); await pg.locator('.edit-row input[placeholder="t.d. Bol"]').nth(1).fill('Ermar')
        await pg.click('.editor button.primary'); await pg.wait_for_selector('.size-picker')
        print('pattern:', await pg.evaluate('location.hash'))
        await pg.click('.size-picker button:has-text("6 år")'); await pg.wait_for_timeout(300)
        print('marks (6 år):', await pg.locator('.knit-section .size-pick').all_inner_texts())
        print('facts:', (await pg.locator('section.card .facts').first.inner_text()).replace('\n',' '))
        print('readiness:', (await pg.locator('.readiness').inner_text()).replace('\n',' | '))
        # project
        await pg.click('text=Byrj å strikke'); await pg.fill('dialog input[name=name]','Lusekofte til Ingrid'); await pg.click('dialog button.primary'); await skip_shop(pg); await pg.wait_for_timeout(800)
        print('project:', (await pg.locator('h1').inner_text()), '|', await pg.locator('.eyebrow').inner_text())
        await pg.click('text=Vel farge frå garnhylla'); await pg.click('.choose-option:has-text("Natur")'); await pg.wait_for_timeout(500)
        print('yarn row:', (await pg.locator('.need').first.inner_text()).replace('\n',' | '))
        await pg.click('text=Byrj å strikke'); await pg.wait_for_selector('.row-count')
        for _ in range(12): await pg.click('.counter-buttons .plus')
        await pg.click('.counter-buttons .minus'); print('rows:', await pg.locator('.row-count').inner_text())
        await pg.click('text=+ Ekstra teljar'); await pg.fill('dialog input[name=name]','Rapport'); await pg.fill('dialog input[name=max]','8'); await pg.click('dialog button.primary'); await pg.wait_for_timeout(300)
        for _ in range(10): await pg.click('.counter-buttons .plus')
        print('counter:', (await pg.locator('.counter-line').inner_text()).replace('\n',' '))
        await pg.click('text=+ Påminning'); await pg.fill('dialog input[name=text]','Auk 2 m'); await pg.fill('dialog input[name=every]','6'); await pg.click('dialog button.primary'); await pg.wait_for_timeout(500)
        await pg.click('.counter-buttons .plus'); await pg.wait_for_timeout(200)  # row 22 → not due
        r1 = await pg.locator('.reminder').count(); await pg.click('.counter-buttons .plus'); await pg.wait_for_timeout(200)  # row 23? let's land on 24
        await pg.click('.counter-buttons .plus'); await pg.wait_for_timeout(200)
        print('rows now', await pg.locator('.row-count').inner_text(), '| reminder at 24:', await pg.locator('.reminder').count(), 'before:', r1)
        print('mode text marks:', await pg.locator('.part-text .size-pick').all_inner_texts())
        await pg.click('text=Delen er ferdig'); await pg.wait_for_timeout(600); print('now on:', await pg.locator('h1').inner_text())
        await pg.goto(U+'#/'); await pg.wait_for_timeout(700); print('home card:', (await pg.locator('.active-card').inner_text()).replace('\n',' | '))
        await pg.goto(U+'#/plan'); await pg.wait_for_timeout(500); print('list:', (await pg.locator('.project-card').first.inner_text()).replace('\n',' | '))
        await pg.goto(U+'#/arbeid/'+(await pg.locator('.project-card').first.get_attribute('href')).split('/')[-1]); await pg.wait_for_selector('.row-count')
        await pg.click('text=Ferdig – siste del'); await pg.click('.choose-option:has-text("ikkje no")'); await pg.wait_for_timeout(600)
        print('finished:', await pg.locator('.eyebrow').inner_text())
        # bead room untouched
        await pg.goto(U+'?rom=perler#/recipes'); await pg.wait_for_timeout(700); print('bead recipes page:', await pg.locator('h1').first.inner_text(), '| knit visible:', await pg.locator('text=Lusekofte').count())
        # backup round trip
        await pg.goto(U+'#/settings'); await pg.wait_for_timeout(600)
        async with pg.expect_download() as d: await pg.click('text=Lagre tryggleikskopi')
        z=await d.value; await z.save_as('/tmp/hd/knit2.zip')
        c2 = await b.new_context(viewport={'width':390,'height':844}); p2 = await c2.new_page(); p2.on('dialog', lambda d: asyncio.ensure_future(d.accept())); p2.on('pageerror', lambda e: errors.append(str(e)))
        await p2.goto(U+'#/settings'); await p2.wait_for_selector('text=Hent fram tryggleikskopi')
        await p2.set_input_files('input[type=file]', '/tmp/hd/knit2.zip'); await p2.wait_for_selector('.choose-option'); await p2.click('.choose-option:has-text("utan kopi")'); await p2.wait_for_timeout(2000)
        await p2.goto(U+'?rom=strikk#/plan/ferdige'); await p2.wait_for_timeout(800); await p2.locator('.project-card').first.click(); await p2.wait_for_timeout(600)
        print('restored project:', (await p2.locator('.card h2').first.inner_text()), '|', (await p2.locator('.need').first.inner_text()).replace('\n',' | '))
        await p2.goto(U+'#/recipes'); await p2.wait_for_timeout(600); await p2.locator('.recipe-row').first.click(); await p2.wait_for_selector('.size-picker')
        print('restored pattern marks:', await p2.locator('.knit-section .size-pick').all_inner_texts())
        await b.close()
    print('errors', errors)
asyncio.run(main())
