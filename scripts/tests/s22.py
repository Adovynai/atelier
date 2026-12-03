# Usability review, knitting side: «Hald fram» on the home page (also without a pattern), the project
# button text, «Frå dagboka», reminders (last/next line, checks in the form), wake-lock text that
# follows what the browser actually granted, and 16 px text fields (no zoom on iPhone).
import asyncio, os, subprocess, sys
from playwright.async_api import async_playwright
U='http://localhost:8765/'

# A fake wake lock we control: window.__wakeOk decides whether a request succeeds; __wakeDrop() releases it
# the way iOS does when the app goes to the background.
FAKE_WAKE = '''
(() => {
  window.__wakeOk = true; let current = null;
  const lock = { request: async () => {
    if (!window.__wakeOk) throw new DOMException('denied', 'NotAllowedError');
    const t = new EventTarget(); t.released = false;
    t.release = async () => { if (!t.released) { t.released = true; t.dispatchEvent(new Event('release')); } };
    current = t; return t;
  } };
  Object.defineProperty(navigator, 'wakeLock', { value: lock, configurable: true });
  window.__wakeDrop = () => current?.release();
})();
'''

async def main():
    errors=[]
    subprocess.run([sys.executable, os.environ['REPO'] + '/scripts/make-knit-testset.py', '/tmp/hd'], check=True, stdout=subprocess.DEVNULL)
    async with async_playwright() as p:
        b = await getattr(p, os.environ.get('BROWSER', 'chromium')).launch(executable_path=(os.environ.get('CHROME') or None) if os.environ.get('BROWSER', 'chromium') == 'chromium' else None)
        ctx = await b.new_context(viewport={'width':390,'height':844})
        await ctx.add_init_script(FAKE_WAKE)
        pg = await ctx.new_page(); pg.on('dialog', lambda d: asyncio.ensure_future(d.accept())); pg.on('pageerror', lambda e: errors.append(str(e)))
        await pg.goto(U + '#/settings'); await pg.wait_for_selector('text=Hent fram tryggleikskopi')
        await pg.set_input_files('input[type=file]', '/tmp/hd/strikketest.zip'); await pg.wait_for_selector('.choose-option')
        await pg.click('.choose-option:has-text("utan kopi")'); await pg.wait_for_timeout(1500)

        # --- A1: «Hald fram» on the home page for a knitting project, then for one without a pattern
        await pg.goto(U + '#/'); await pg.wait_for_selector('.active-card')
        cont = pg.locator('.active-card a.continue'); print('home continue (pattern):', await cont.count(), await cont.get_attribute('href'))
        assert await cont.count() == 1 and await cont.get_attribute('href') == '#/arbeid/p-vottar'
        await pg.evaluate('''async () => { const { db } = await import('./js/db.js');
          await db.put('projects', { id: 'p-fri', kind: 'knit', name: 'Fri strikk', status: 'active', recipeId: null, sizeIndex: 0, sizeLabel: '',
            snapshot: { recipeName: '', sizes: [], yarns: [], needles: [], measures: [], sections: [], gauge: '' },
            done: [], rows: {}, counters: [], reminders: [], colours: {}, current: null, items: [], createdAt: Date.now(), updatedAt: Date.now() + 1000, finishedAt: null }); }''')
        await pg.reload(); await pg.wait_for_selector('.active-card')
        print('home first active:', await pg.inner_text('.active-card strong'), '| continue:', await cont.get_attribute('href'))
        assert await cont.get_attribute('href') == '#/arbeid/p-fri'

        # --- B7 + C3: project page wording
        await pg.goto(U + '#/plan/p-fri'); await pg.wait_for_selector('h1')
        print('no progress button:', (await pg.locator('.recipe-actions.main a.button').text_content()).strip()); assert (await pg.locator('.recipe-actions.main a.button').text_content()).strip() == 'Byrj å strikke'
        await pg.goto(U + '#/arbeid/p-fri'); await pg.wait_for_selector('.row-count')
        await pg.click('.counter-buttons .plus'); await pg.wait_for_timeout(300)
        await pg.goto(U + '#/plan/p-fri'); await pg.wait_for_selector('h1')
        print('after one round:', (await pg.locator('.recipe-actions.main a.button').text_content()).strip()); assert (await pg.locator('.recipe-actions.main a.button').text_content()).strip() == 'Hald fram å strikke'
        assert await pg.locator('h2:has-text("Frå dagboka")').count() == 1 and await pg.locator('h2:has-text("I strikkeboka")').count() == 0

        # --- A2: wake-lock text follows the real state
        await pg.goto(U + '#/arbeid/p-vottar'); await pg.wait_for_selector('.row-count')
        wake = pg.locator('button.wake')
        print('wake idle:', (await wake.text_content()).strip()); assert (await wake.text_content()).strip() == 'Hald skjermen på'
        await pg.evaluate('window.__wakeOk = false'); await wake.click(); await pg.wait_for_timeout(100)
        print('wake refused:', (await wake.text_content()).strip(), await wake.get_attribute('aria-pressed')); assert (await wake.text_content()).strip() == 'Kunne ikkje halde skjermen på' and await wake.get_attribute('aria-pressed') == 'false'
        await wake.click(); await pg.wait_for_timeout(100); assert (await wake.text_content()).strip() == 'Hald skjermen på'
        await pg.evaluate('window.__wakeOk = true'); await wake.click(); await pg.wait_for_timeout(100)
        print('wake granted:', (await wake.text_content()).strip()); assert (await wake.text_content()).strip() == 'Skjermen held seg på' and await wake.get_attribute('aria-pressed') == 'true'
        await pg.evaluate('window.__wakeDrop()'); await pg.wait_for_timeout(100)
        print('wake dropped by the system:', (await wake.text_content()).strip()); assert (await wake.text_content()).strip() == 'Kunne ikkje halde skjermen på'
        await pg.evaluate("document.dispatchEvent(new Event('visibilitychange'))"); await pg.wait_for_timeout(150)
        print('wake back after returning:', (await wake.text_content()).strip()); assert (await wake.text_content()).strip() == 'Skjermen held seg på'
        await pg.click('.counter-buttons .plus'); await pg.wait_for_timeout(200)  # rerenders nothing, button stays right
        assert (await wake.text_content()).strip() == 'Skjermen held seg på'

        # --- A4: reminder form keeps what she typed when the interval is missing or not a number
        await pg.click('text=+ Påminning'); await pg.wait_for_selector('dialog[open] input[name=every]')
        print('reminder labels:', await pg.locator('dialog[open] label > span').all_inner_texts())
        await pg.fill('dialog[open] input[name=text]', 'Byt fargen'); await pg.fill('dialog[open] input[name=every]', 'seks')
        await pg.click('dialog[open] button.primary'); await pg.wait_for_timeout(200)
        err = await pg.inner_text('dialog[open] .error'); print('bad interval ->', err)
        assert 'kor mange omgangar' in err and await pg.input_value('dialog[open] input[name=text]') == 'Byt fargen'
        await pg.fill('dialog[open] input[name=every]', '6'); await pg.fill('dialog[open] input[name=from]', '2,5')
        await pg.click('dialog[open] button.primary'); await pg.wait_for_timeout(200)
        assert 'heilt tal' in await pg.inner_text('dialog[open] .error')
        await pg.fill('dialog[open] input[name=from]', ''); await pg.click('dialog[open] button.primary'); await pg.wait_for_timeout(500)
        assert await pg.locator('dialog[open]').count() == 0

        # --- A5: last/next line. Vottar «hand» has «Auk 2 m» from 3 every 3, and now «Byt fargen» every 6.
        async def set_rows(n):
            await pg.click('text=Skriv inn tal'); await pg.fill('dialog[open] input', str(n)); await pg.click('dialog[open] button.primary'); await pg.wait_for_timeout(250)
        async def lines(): return [' '.join(t.split()) for t in await pg.locator('.notice.reminder, .reminder-quiet').all_text_contents()]
        await set_rows(5); l = await lines(); print('at 5:', l)
        assert any('Auk 2 m i tommelkilen – sist omgang 3, neste omgang 6' in x for x in l) and any('Byt fargen – første gong på omgang 6' in x for x in l)
        await pg.click('.counter-buttons .plus'); await pg.wait_for_timeout(250); l = await lines(); print('at 6:', l)
        assert await pg.locator('.notice.reminder').count() == 2 and any('Neste: omgang 12' in x for x in l)
        await pg.click('.counter-buttons .plus'); await pg.click('.counter-buttons .plus'); await pg.wait_for_timeout(250); l = await lines(); print('at 8 (counted past):', l)
        assert await pg.locator('.notice.reminder').count() == 0 and any('Byt fargen – sist omgang 6, neste omgang 12' in x for x in l)
        await pg.click('.counter-buttons .minus'); await pg.click('.counter-buttons .minus'); await pg.click('.counter-buttons .minus'); await pg.wait_for_timeout(250)
        l = await lines(); print('back to 5:', l); assert any('Byt fargen – første gong på omgang 6' in x for x in l)
        await set_rows(13); l = await lines(); print('typed 13:', l); assert any('Byt fargen – sist omgang 12, neste omgang 18' in x for x in l)
        listed = await pg.locator('ul.reminders li').all_text_contents(); print('listed:', listed)
        assert any('første gong på omgang 3' in x for x in listed)

        # --- B5: tap areas in work mode
        small = await pg.evaluate("[...document.querySelectorAll('.work-top button, .work-top a, .counter-tools button, .work-actions button')].map(e => [e.textContent.trim(), Math.round(e.getBoundingClientRect().height)]).filter(([, hgt]) => hgt < 44)")
        print('work-mode tap targets under 44 px:', small); assert small == []
        await pg.screenshot(path='/tmp/hd/s22-work.png')

        # --- C1: no text field under 16 px (iPhone zooms into those)
        async def tiny():
            return await pg.evaluate("[...document.querySelectorAll('dialog[open] input:not([type=checkbox]):not([type=radio]):not([type=color]):not([type=file]), dialog[open] select, dialog[open] textarea, main input[type=search]')].map(e => [e.name || e.type, parseFloat(getComputedStyle(e).fontSize)]).filter(([, fs]) => fs < 16)")
        await pg.click('button.write-diary'); await pg.wait_for_selector('dialog[open]'); t = await tiny(); print('diary form fields < 16 px:', t); assert t == []
        await pg.click('dialog[open] button:has-text("Avbryt")')
        await pg.goto(U + '#/garn'); await pg.click('text=+ Nytt garn'); await pg.click('dialog .choose-option:has-text("Skriv inn")'); await pg.wait_for_selector('dialog[open] input[name=name]')
        await pg.evaluate("document.querySelectorAll('dialog[open] details').forEach(d => d.open = true)")
        t = await tiny(); print('yarn form fields < 16 px:', t); assert t == []
        dl = await pg.evaluate("document.querySelector('dialog[open]').getAttribute('aria-labelledby')"); print('dialog labelled by:', dl, await pg.inner_text(f'#{dl}'))
        await pg.click('dialog[open] button:has-text("Avbryt")')
        await pg.goto(U + '#/journal'); t = await tiny(); print('search field:', t, await pg.get_attribute('input[type=search]', 'aria-label')); assert t == []
        await b.close()
    print('errors', errors)
asyncio.run(main())
