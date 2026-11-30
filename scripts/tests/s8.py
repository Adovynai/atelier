# Bought lines tidy away; empty yarn and loose empty beads can be removed; the knitting journal prints as «Strikkeboka».
import asyncio, os
from playwright.async_api import async_playwright
U='http://localhost:8765/'
Y = '{"type":"garn","brand":"Skappel","name":"Suri","ballGrams":50,"colourName":"Kvit","colourCode":"1001","lot":"104902"}'
async def main():
    errors=[]
    async with async_playwright() as p:
        b = await getattr(p, os.environ.get('BROWSER', 'chromium')).launch(executable_path=(os.environ.get('CHROME') or None) if os.environ.get('BROWSER', 'chromium') == 'chromium' else None)
        pg = await (await b.new_context(viewport={'width':390,'height':844})).new_page()
        msgs=[]; pg.on('dialog', lambda d: (msgs.append(d.message), asyncio.ensure_future(d.accept()))); pg.on('pageerror', lambda e: errors.append(str(e)))
        await pg.goto(U+'?rom=strikk#/garn/handleliste'); await pg.wait_for_timeout(700)
        for t in ['Knappar','Stoppenål','Maskemarkørar']:
            await pg.fill('input[placeholder^="Legg til noko"]', t); await pg.click('button:has-text("Legg til")'); await pg.wait_for_timeout(250)
        await pg.locator('li:has-text("Knappar") input').check(); await pg.wait_for_timeout(300)
        await pg.locator('li:has-text("Stoppenål") input').check(); await pg.wait_for_timeout(300)
        print('group clear button:', await pg.locator('.shop-group button:has-text("Fjern kjøpte")').inner_text())
        # one bought line is two days old → gone on next visit
        await pg.evaluate('''async () => { const {db} = await import('./js/db.js'); const ls = await db.all('shopping'); const l = ls.find(x => x.text === 'Knappar'); l.doneAt = Date.now() - 2*86400000; await db.put('shopping', l); }''')
        await pg.reload(); await pg.wait_for_timeout(700)
        print('after a day:', await pg.locator('.checklist li').all_inner_texts())
        await pg.click('.shop-group button:has-text("Fjern kjøpte")'); await pg.wait_for_timeout(400)
        print('after clear:', await pg.locator('.checklist li').all_inner_texts())
        # yarn: step down to zero → asked to remove
        await pg.goto(U+'#/garn'); await pg.wait_for_timeout(400)
        await pg.click('text=+ Nytt garn'); await pg.click('dialog .choose-option:has-text("Lim inn")'); await pg.fill('dialog textarea[name=text]', Y); await pg.click('dialog button.primary'); await pg.fill('dialog input[name=amount]','1'); await pg.click('dialog button.primary'); await pg.wait_for_timeout(600)
        msgs.clear(); await pg.click('[aria-label="Eitt nøste mindre"]'); await pg.wait_for_timeout(500)
        print('asked:', msgs[:1], '| colours left:', await pg.locator('.stock-row').count())
        await pg.goto(U+'#/garn'); await pg.wait_for_timeout(500)
        print('shelf:', await pg.locator('.used-up summary').inner_text())
        msgs.clear(); await pg.click('.used-up summary'); await pg.click('text=Fjern alle 1 frå garnhylla'); await pg.wait_for_timeout(500)
        print('after removing:', await pg.locator('.yarn-card').count(), msgs[:1])
        # bead room: empty loose beads
        await pg.goto(U+'?rom=perler#/beads'); await pg.wait_for_selector('.tube')
        await pg.evaluate('''async () => { const {db} = await import('./js/db.js');
          await db.put('beads', {id:'x1', name:'Gammal raud', level:'empty', location:''}); await db.put('beads', {id:'x2', name:'Blå', level:'full', location:''});
          await db.put('beads', {id:'x3', name:'Grøn', level:'empty', location:'A1'}); }''')
        await pg.reload(); await pg.wait_for_timeout(700)
        await pg.click('button:has-text("Fjern tomme")'); await pg.wait_for_timeout(500)
        left = await pg.evaluate('''async () => { const {db} = await import('./js/db.js'); return (await db.all('beads')).map(b => b.name); }''')
        print('beads left:', left)
        # knitting journal → Strikkeboka
        await pg.goto(U+'?rom=strikk#/journal'); await pg.wait_for_timeout(500); await pg.click('button:has-text("+ Nytt")')
        await pg.set_input_files('dialog input[name=photo]', '/tmp/p1.jpg'); await pg.fill('dialog input[name=title]', 'Lue til Ingrid'); await pg.fill('dialog textarea[name=text]', 'Strikka på hytta i påska. Garnet var mjukt.'); await pg.click('dialog button.primary'); await pg.wait_for_timeout(900)
        print('link:', await pg.locator('.herb-link').inner_text())
        await pg.click('.herb-link a'); await pg.wait_for_timeout(500); print('title:', await pg.locator('h1').inner_text())
        await pg.click('text=Førehandsvis og skriv ut'); await pg.wait_for_selector('.book-overlay'); await pg.wait_for_timeout(800)
        txt = await pg.locator('.book').inner_text()
        print('book:', 'Britas strikkestugu' in txt, 'STRIKKEBOKA' in txt, 'Jol 2026' in txt, 'HERBARIUM' in txt, 'Lue til Ingrid' in txt)
        await pg.click('.book-bar button:has-text("Lukk")')
        # combined book: one bead entry too
        await pg.goto(U+'?rom=perler#/journal'); await pg.wait_for_timeout(500); await pg.click('button:has-text("+ Nytt")'); await pg.fill('dialog input[name=title]', 'Ranunkel'); await pg.click('dialog button.primary'); await pg.wait_for_timeout(700)
        await pg.click('.herb-link a'); await pg.wait_for_timeout(500)
        await pg.click('label:has-text("Med hjarte og hender") input'); await pg.click('text=Førehandsvis og skriv ut'); await pg.wait_for_selector('.book-overlay'); await pg.wait_for_timeout(800)
        txt = await pg.locator('.book').inner_text()
        print('combined:', 'Med hjarte og hender' in txt, 'Noël 2026' in txt, 'Jol 2026' in txt, 'Ranunkel' in txt, 'Lue til Ingrid' in txt, 'Herbarium pl. 1' in txt or 'HERBARIUM PL. 1' in txt.upper())
        await b.close()
    print('errors', errors)
asyncio.run(main())
