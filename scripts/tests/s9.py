# Usability round: in-app dialogs, «Kom i gang», install hint, quiet readiness with an empty library, recipe actions.
import asyncio, os
from playwright.async_api import async_playwright
U='http://localhost:8765/'
async def main():
    errors=[]
    async with async_playwright() as p:
        b = await getattr(p, os.environ.get('BROWSER', 'chromium')).launch(executable_path=(os.environ.get('CHROME') or None) if os.environ.get('BROWSER', 'chromium') == 'chromium' else None)
        ctx = await b.new_context(viewport={'width':390,'height':844})
        await ctx.add_init_script('window.__showInstall = true;')
        pg = await ctx.new_page()
        native=[]; pg.on('dialog', lambda d: (native.append(d.message), asyncio.ensure_future(d.accept()))); pg.on('pageerror', lambda e: errors.append(str(e)))

        # Home before anything: nothing ticked
        await pg.goto(U+'#/'); await pg.wait_for_selector('.start-card')
        print('done when empty:', await pg.locator('.start-steps li.done').count())
        # the recipe pack (native confirm, accepted by the handler above)
        await pg.goto(U+'#/settings'); await pg.wait_for_selector('text=Hent fram tryggleikskopi')
        await pg.set_input_files('input[type=file]', os.environ['REPO'] + '/private/henri-purnell-oppskrifter.json'); await pg.wait_for_timeout(1500)
        # Home: install hint and first steps
        await pg.goto(U+'#/'); await pg.wait_for_selector('.start-card')
        print('install card:', await pg.locator('.install-card h2').inner_text())
        print('steps:', await pg.locator('.start-steps li').all_inner_texts())
        print('done:', await pg.locator('.start-steps li.done').count())
        await pg.screenshot(path='/tmp/hd/s9-home.png', full_page=True)
        await pg.click('.install-card button:has-text("Skjul")'); await pg.wait_for_timeout(400)
        await pg.reload(); await pg.wait_for_selector('.start-card')
        print('install card after hide:', await pg.locator('.install-card').count())

        # Empty bead library: recipe page has no «Manglar noko», one primary action, and starting asks nothing about shopping
        await pg.goto(U+'#/recipes/hp-valmue'); await pg.wait_for_selector('.recipe-actions.main')
        body = await pg.inner_text('main')
        print('says missing with empty library:', 'Manglar noko' in body)
        print('primary buttons:', await pg.locator('main button.primary, main a.button.primary').count())
        print('quiet links:', await pg.locator('.recipe-more').inner_text())
        await pg.screenshot(path='/tmp/hd/s9-recipe.png', full_page=True)
        await pg.click('button:has-text("Byrj å lage")'); await pg.click('dialog button.primary'); await pg.wait_for_timeout(900)
        print('shopping question with empty library:', await pg.locator('dialog[open]:has-text("handlelista")').count())

        # Start card ticks itself off
        await pg.goto(U+'#/'); await pg.wait_for_selector('.start-card')
        print('done after project:', await pg.locator('.start-steps li.done').all_inner_texts())
        await pg.click('.start-card button:has-text("Skjul")'); await pg.wait_for_timeout(400)
        print('start card after hide:', await pg.locator('.start-card').count())

        # Knitting room: empty yarn/needle library → readiness card stays away
        await pg.goto(U+'?rom=strikk#/'); await pg.wait_for_selector('.start-card')
        print('knit steps:', await pg.locator('.start-steps li').all_inner_texts())

        # In-app confirm: clear verbs, danger style, cancel resolves false; alert resolves
        await pg.evaluate('window.__inAppDialogs = true')
        r = asyncio.ensure_future(pg.evaluate('''async () => { const ui = await import('./js/ui.js'); return ui.confirmDialog('Slette «Test»?\\n\\nDet kan ikkje angrast.', { ok: 'Slett', cancel: 'Behald', danger: true }); }'''))
        await pg.wait_for_selector('dialog.confirm-sheet[open]')
        print('confirm buttons:', await pg.locator('dialog.confirm-sheet button').all_inner_texts(), '| paras:', await pg.locator('dialog.confirm-sheet p').count(),
              '| danger:', await pg.locator('dialog.confirm-sheet button.danger-solid').count())
        await pg.screenshot(path='/tmp/hd/s9-confirm.png')
        await pg.click('dialog.confirm-sheet button:has-text("Behald")')
        print('confirm result:', await r)
        r = asyncio.ensure_future(pg.evaluate('''async () => { const ui = await import('./js/ui.js'); await ui.alertDialog('Ferdig.'); return 'closed'; }'''))
        await pg.wait_for_selector('dialog.confirm-sheet[open]'); await pg.click('dialog.confirm-sheet button:has-text("OK")')
        print('alert result:', await r, '| native dialogs used:', len(native))
        await b.close()
    print('errors', errors)
asyncio.run(main())
