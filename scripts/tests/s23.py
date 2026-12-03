# Usability review, forms and inventory: yarn amounts without a guessed ball weight (grams when editing),
# a new yarn going straight on to its first colour, «Fleire opplysningar», forms that stay open with
# what she typed when a save fails, the bead form with the level first, bead counters (fast taps,
# failed save), and the sync message saying what is still to do.
import asyncio, os, subprocess, sys
from playwright.async_api import async_playwright
U='http://localhost:8765/'

# Make saves to one store fail on demand (window.__failStore = 'yarnStock'), the way a full phone would.
FAIL = '''
(() => {
  window.__failStore = null;
  const put = IDBObjectStore.prototype.put;
  IDBObjectStore.prototype.put = function (...a) {
    const r = put.apply(this, a);
    if (window.__failStore === this.name) this.transaction.abort();
    return r;
  };
})();
'''
GET = "async ([s, id]) => { const { db } = await import('./js/db.js'); return db.getRaw ? db.getRaw(s, id) : db.get(s, id); }"

async def main():
    errors=[]
    subprocess.run([sys.executable, os.environ['REPO'] + '/scripts/make-knit-testset.py', '/tmp/hd'], check=True, stdout=subprocess.DEVNULL)
    async with async_playwright() as p:
        b = await getattr(p, os.environ.get('BROWSER', 'chromium')).launch(executable_path=(os.environ.get('CHROME') or None) if os.environ.get('BROWSER', 'chromium') == 'chromium' else None)
        ctx = await b.new_context(viewport={'width':390,'height':844})
        await ctx.add_init_script(FAIL)
        pg = await ctx.new_page(); pg.on('dialog', lambda d: asyncio.ensure_future(d.accept())); pg.on('pageerror', lambda e: errors.append(str(e)))
        await pg.goto(U + '#/settings'); await pg.wait_for_selector('text=Hent fram tryggleikskopi')
        await pg.set_input_files('input[type=file]', '/tmp/hd/strikketest.zip'); await pg.wait_for_selector('.choose-option')
        await pg.click('.choose-option:has-text("utan kopi")'); await pg.wait_for_timeout(1500)

        # --- A3: a yarn without a known ball weight: no − / +, grams typed are saved exactly
        await pg.evaluate('''async () => { const { db } = await import('./js/db.js');
          await db.put('yarns', { id: 'y-x', name: 'Ukjent garn', brand: 'Restekorga', updatedAt: Date.now() });
          await db.put('yarnStock', { id: 'ys-x', yarnId: 'y-x', colourName: 'Blå', grams: 120, updatedAt: Date.now() }); }''')
        await pg.goto(U + '#/garn/y/y-x'); await pg.wait_for_selector('.stock-row')
        print('stepper without ball weight:', await pg.locator('.stock-row .stepper').count()); assert await pg.locator('.stock-row .stepper').count() == 0
        print('hint:', await pg.locator('.supply-group p.small.muted').last.text_content())
        await pg.click('.stock-main'); await pg.wait_for_selector('dialog[open] input[name=grams]')
        assert await pg.input_value('dialog[open] input[name=grams]') == '120'
        await pg.fill('dialog[open] input[name=grams]', '37'); await pg.click('dialog[open] button.primary'); await pg.wait_for_timeout(500)
        g = (await pg.evaluate(GET, ['yarnStock', 'ys-x']))['grams']; print('grams saved:', g); assert g == 37

        # Known ball weight: − / + present; editing asks for grams (weighed leftovers), a new colour for balls
        await pg.goto(U + '#/garn/y/y-lima'); await pg.wait_for_selector('.stock-row')
        assert await pg.locator('.stock-row .stepper').count() == 2
        await pg.locator('.stock-main', has_text='Grå mix').click(); await pg.wait_for_selector('dialog[open] input[name=grams]')
        print('edit hint:', await pg.text_content('dialog[open] .field-hint')); assert '1 nøste = 50 g' in await pg.text_content('dialog[open] .field-hint')
        # --- B4: a failed save keeps the form open with what she typed
        await pg.evaluate("window.__failStore = 'yarnStock'")
        await pg.fill('dialog[open] input[name=grams]', '37'); await pg.click('dialog[open] button.primary'); await pg.wait_for_timeout(500)
        err = await pg.text_content('dialog[open] .error'); print('failed save ->', err)
        assert 'Ikkje lagra' in err and await pg.input_value('dialog[open] input[name=grams]') == '37'
        await pg.evaluate("window.__failStore = null"); await pg.click('dialog[open] button.primary'); await pg.wait_for_timeout(500)
        assert await pg.locator('dialog[open]').count() == 0 and (await pg.evaluate(GET, ['yarnStock', 'ys-lima-gra']))['grams'] == 37
        await pg.click('text=+ Farge'); await pg.wait_for_selector('dialog[open] input[name=balls]'); await pg.click('dialog[open] button:has-text("Avbryt")')

        # --- B1: new yarn: four fields, the rest folded, then straight on to the first colour
        await pg.goto(U + '#/garn'); await pg.click('text=+ Nytt garn'); await pg.click('dialog .choose-option:has-text("Skriv inn")'); await pg.wait_for_selector('dialog[open] input[name=name]')
        shown = await pg.evaluate("[...document.querySelectorAll('dialog[open] form > label > span')].map(s => s.textContent)"); print('new yarn fields shown:', shown)
        assert 'null' not in await pg.text_content('dialog[open] form'), 'stray null in the form'
        assert shown == ['Namn', 'Produsent', 'Gram per nøste', 'Meter per nøste'] and not await pg.evaluate("document.querySelector('dialog[open] details.more-fields').open")
        await pg.fill('dialog[open] input[name=name]', 'Alpakka'); await pg.fill('dialog[open] input[name=ballGrams]', '50')
        print('submit:', await pg.text_content('dialog[open] button.primary')); await pg.click('dialog[open] button.primary')
        await pg.wait_for_selector('dialog[open] input[name=balls]'); print('then:', await pg.text_content('dialog[open] h2'))
        await pg.fill('dialog[open] input[name=colourName]', 'Natur'); await pg.fill('dialog[open] input[name=balls]', '3')
        assert await pg.text_content('dialog[open] button.primary') == 'Lagre i garnhylla'
        await pg.click('dialog[open] button.primary'); await pg.wait_for_selector('.stock-row')
        print('new yarn page:', ' '.join((await pg.text_content('.stock-row')).split())); assert '3 nøste' in await pg.text_content('.stock-row')
        # editing a yarn with details opens the fold
        await pg.goto(U + '#/garn/y/y-nepal'); await pg.click('button:has-text("Rediger")'); await pg.wait_for_selector('dialog[open] details.more-fields')
        assert await pg.evaluate("document.querySelector('dialog[open] details.more-fields').open"); await pg.click('dialog[open] button:has-text("Avbryt")')

        # inspiration keeps its text when the save fails
        await pg.evaluate("window.__failStore = 'inspiration'")
        r = asyncio.ensure_future(pg.evaluate("async () => (await import('./js/views/inspiration.js')).editInspiration()"))
        await pg.wait_for_selector('dialog[open] input[name=title]'); await pg.fill('dialog[open] input[name=title]', 'Kofte'); await pg.fill('dialog[open] textarea[name=note]', 'Til hausten')
        await pg.click('dialog[open] button.primary'); await pg.wait_for_timeout(500)
        assert await pg.locator('dialog[open]').count() == 1 and await pg.input_value('dialog[open] textarea[name=note]') == 'Til hausten'
        await pg.evaluate("window.__failStore = null"); await pg.click('dialog[open] button.primary'); await r
        print('inspiration saved after retry:', await pg.locator('dialog[open]').count() == 0)

        # --- bead room
        await pg.goto(U + '?rom=perler#/'); await pg.wait_for_selector('.hero')
        await pg.evaluate('''async () => { const { db } = await import('./js/db.js');
          await db.put('beads', { id: 'b-1', name: 'Støvrosa', color: '#d8a0a8', level: 'full', location: 'A1', size: '11/0', maker: 'Miyuki', updatedAt: Date.now() });
          await db.put('projects', { id: 'p-b', kind: 'bead', name: 'Valmue', status: 'active', qty: 1, counts: {}, createdAt: Date.now(), updatedAt: Date.now(),
            snapshot: { recipeName: 'Valmue', components: [{ id: 'c1', name: 'Kronblad', qtyPerUnit: 30 }, { id: 'c2', name: 'Stilk', qtyPerUnit: 1 }] } }); }''')
        # --- B2: the level first, one tap; the rest folded
        await pg.goto(U + '#/beads'); await pg.wait_for_selector('.tube'); await pg.locator('.tube').first.click(); await pg.wait_for_selector('dialog[open] .choice-field')
        first = await pg.evaluate("(() => { const f = document.querySelector('dialog[open] form'); return f.querySelector('.choice-field legend, label > span').textContent; })()")
        print('first field:', first, '| fold open:', await pg.evaluate("document.querySelector('dialog[open] details.more-fields').open"))
        assert first == 'Kor mykje er att?' and not await pg.evaluate("document.querySelector('dialog[open] details.more-fields').open")
        assert 'null' not in await pg.text_content('dialog[open] form'), 'stray null in the form'
        await pg.screenshot(path='/tmp/hd/s23-bead.png')
        await pg.click('dialog[open] label.choice:has-text("Lite")'); await pg.click('dialog[open] button.primary'); await pg.wait_for_timeout(500)
        bead = await pg.evaluate(GET, ['beads', 'b-1']); print('bead after one tap:', bead['level'], bead['maker']); assert bead['level'] == 'low' and bead['maker'] == 'Miyuki'

        # --- B3: twenty fast taps: the number and the saved count agree; a failed save says so
        await pg.goto(U + '#/arbeid/p-b'); await pg.wait_for_selector('.count-display')
        plus = pg.locator('.big-counter button.step').nth(1)
        for _ in range(20): await plus.click(delay=0)
        await pg.wait_for_timeout(600)
        shown = (await pg.text_content('.count-display .n')).strip(); saved = (await pg.evaluate(GET, ['projects', 'p-b']))['counts']['c1']
        print('20 taps -> shown', shown, 'saved', saved); assert shown == '20' and saved == 20
        await pg.evaluate("window.__failStore = 'projects'"); await plus.click(); await pg.wait_for_timeout(500)
        print('failed save line:', await pg.text_content('.save-state')); assert 'ikkje lagra' in (await pg.text_content('.save-state')).lower()
        await pg.evaluate("window.__failStore = null"); await pg.click('.save-state button'); await pg.wait_for_timeout(500)
        print('after retry:', repr(await pg.text_content('.save-state')), (await pg.evaluate(GET, ['projects', 'p-b']))['counts']['c1'])
        assert (await pg.text_content('.save-state')) == '' and (await pg.evaluate(GET, ['projects', 'p-b']))['counts']['c1'] == 21

        # --- A6: the sync message says what is still to do
        await pg.goto(U + '#/settings'); await pg.click('button:has-text("Synkroniser …")'); await pg.wait_for_selector('dialog[open] .sync-step')
        print('sync card note:', ' '.join((await pg.locator('section.card:has(h2:has-text("Synkroniser")) p.small.muted').first.text_content()).split()))
        await pg.click('dialog[open] .choose-option:has-text("Hopp over")'); await pg.wait_for_selector('dialog[open] button:has-text("Lagre synk-fila")')
        await pg.click('dialog[open] button:has-text("Lagre synk-fila")'); await pg.wait_for_selector('.toast', timeout=10000)
        t = await pg.text_content('.toast'); print('after saving:', t); assert t.startswith('Fila er lagra. Hent ho på den andre eininga')
        await b.close()
    print('errors', errors)
asyncio.run(main())
