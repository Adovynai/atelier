# Adding knitting patterns and yarn from a file / pasted AI answer.
import asyncio, os
from playwright.async_api import async_playwright
U='http://localhost:8765/'
YARN1 = 'Sjå her: {"type":"garn","brand":"Sandnes Garn","name":"Peer Gynt","fibre":"100 % norsk ull","weightClass":"dk","ballGrams":50,"ballMetres":91,"colourName":"Djup raud","colourCode":"4219","lot":"2231"}'
async def main():
    errors=[]
    async with async_playwright() as p:
        b = await getattr(p, os.environ.get('BROWSER', 'chromium')).launch(executable_path=(os.environ.get('CHROME') or None) if os.environ.get('BROWSER', 'chromium') == 'chromium' else None)
        ctx = await b.new_context(viewport={'width':390,'height':844}); pg = await ctx.new_page()
        if __import__('os').environ.get('BROWSER', 'chromium') == 'chromium': await ctx.grant_permissions(['clipboard-read','clipboard-write'], origin=U.rstrip('/'))  # WebKit has no clipboard permissions
        msgs=[]; pg.on('dialog', lambda d: (msgs.append(d.message), asyncio.ensure_future(d.accept()))); pg.on('pageerror', lambda e: errors.append(str(e)))
        await pg.goto(U+'?rom=strikk#/garn'); await pg.wait_for_timeout(700)
        # yarn by pasting
        await pg.click('text=+ Nytt garn'); print('sheet:', await pg.locator('dialog .choose-option strong').all_inner_texts())
        await pg.click('dialog summary:has-text("Korleis")'); await pg.click('dialog button:has-text("Kopier instruksjonen")'); await pg.wait_for_timeout(300)
        print('prompt copied:', (await pg.evaluate("navigator.clipboard.readText().catch(e => '(clipboard not readable here: ' + e.name + ')')"))[:40])
        await pg.click('dialog button:has-text("Avbryt")'); await pg.click('text=+ Nytt garn')
        await pg.click('dialog .choose-option:has-text("Lim inn")'); await pg.fill('dialog textarea[name=text]', YARN1); await pg.click('dialog button.primary'); await pg.wait_for_timeout(400)
        print('balls dialog:', (await pg.locator('dialog[open]').inner_text()).replace('\n',' | ')[:220])
        await pg.fill('dialog input[name=amount]', '4'); await pg.click('dialog button.primary'); await pg.wait_for_timeout(800)
        print('yarn page:', await pg.locator('h1').inner_text(), '|', (await pg.locator('.stock-row').first.inner_text()).replace('\n',' | '))
        # same label again → added to the same colour and lot
        await pg.goto(U+'#/garn'); await pg.wait_for_timeout(400); await pg.click('text=+ Nytt garn'); await pg.click('dialog .choose-option:has-text("Lim inn")'); await pg.fill('dialog textarea[name=text]', YARN1); await pg.click('dialog button.primary'); await pg.wait_for_timeout(400)
        print('second time:', (await pg.locator('dialog[open] p').first.inner_text())[:200])
        await pg.fill('dialog input[name=amount]', '2'); await pg.click('dialog button.primary'); await pg.wait_for_timeout(800)
        print('after second:', await pg.locator('.stock-row').count(), (await pg.locator('.stock-row .muted').first.inner_text()))
        # a pattern via the file picker (AI answer with text and fences around the JSON)
        await pg.goto(U+'#/recipes'); await pg.wait_for_timeout(500); await pg.click('text=+ Nytt mønster')
        await pg.set_input_files('dialog input[type=file]', __import__('os').path.join(__import__('os').path.dirname(__file__), 'fixtures', 'pattern-ai-answer.json')); await pg.wait_for_selector('.size-picker')
        print('pattern:', await pg.locator('h1').inner_text(), '|', await pg.locator('.size-picker button').all_inner_texts())
        await pg.click('.size-picker button:has-text("Dame")'); await pg.wait_for_timeout(300)
        print('dame marks:', await pg.locator('.size-pick').all_inner_texts())
        print('readiness:', (await pg.locator('.readiness').inner_text()).replace('\n',' | ')[:300])
        # a yarn file given where a pattern is expected
        await pg.goto(U+'#/recipes'); await pg.wait_for_timeout(400); await pg.click('text=+ Nytt mønster'); await pg.click('dialog .choose-option:has-text("Lim inn")')
        msgs.clear()
        await pg.fill('dialog textarea[name=text]', YARN1); await pg.click('dialog button.primary'); await pg.wait_for_timeout(500)
        print('wrong kind:', msgs[:1])
        # manual still works
        await pg.click('text=+ Nytt mønster'); await pg.click('dialog .choose-option:has-text("Skriv inn sjølv")'); await pg.wait_for_selector('.editor'); print('manual editor ok')
        await b.close()
    print('errors', errors)
asyncio.run(main())
