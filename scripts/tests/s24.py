# Pre-release review (4 Dec): regression checks.
# A1 project note survives a later save · A3 a sync file that only fills a waiting PDF is applied,
# and «Ingenting nytt» still records the fetch · A4 one note per pattern · B5 a reminder that wasn't
# saved says so · B6 choosing a size keeps the change stamp · B7 quick double tap on «Hald skjermen på»
# lets the lock go · B8 fast taps on the project page · B9 editor save errors are shown ·
# B10 settings writes don't put back an older change stamp.
# (A2, no reload under the recipe/pattern editor, needs a waiting service worker; checked in the code.)
import asyncio, os, subprocess, sys
from playwright.async_api import async_playwright
U = 'http://localhost:8765/'
DIR = '/tmp/hd/s24'; os.makedirs(DIR, exist_ok=True)

FAIL = '''
(() => {
  window.__failStore = null;
  const put = IDBObjectStore.prototype.put;
  IDBObjectStore.prototype.put = function (...a) {
    const r = put.apply(this, a);
    if (window.__failStore === this.name) this.transaction.abort();
    return r;
  };
  // Wake lock that answers after 200 ms, so a second tap can arrive while the first is on its way.
  window.__locks = [];
  Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request: () => new Promise((res) => setTimeout(() => {
    const t = new EventTarget(); t.released = false; t.release = async () => { t.released = true; t.dispatchEvent(new Event('release')); };
    window.__locks.push(t); res(t);
  }, 200)) } });
})();
'''
GET = "async ([s, id]) => { const { db } = await import('./js/db.js'); return db.getRaw(s, id); }"
ALL = "async (s) => { const { db } = await import('./js/db.js'); return db.allRaw(s); }"

async def restore(pg, path):
    await pg.goto(U + '#/settings'); await pg.wait_for_selector('text=Hent fram tryggleikskopi')
    await pg.set_input_files('input[type=file]', path); await pg.wait_for_selector('.choose-option')
    await pg.click('.choose-option:has-text("utan kopi")'); await pg.wait_for_timeout(1500)

async def main():
    errors = []
    subprocess.run([sys.executable, os.environ['REPO'] + '/scripts/make-knit-testset.py', '/tmp/hd'], check=True, stdout=subprocess.DEVNULL)
    async with async_playwright() as p:
        b = await getattr(p, os.environ.get('BROWSER', 'chromium')).launch(executable_path=(os.environ.get('CHROME') or None) if os.environ.get('BROWSER', 'chromium') == 'chromium' else None)
        ctx = await b.new_context(viewport={'width': 390, 'height': 844}, accept_downloads=True)
        await ctx.add_init_script(FAIL)
        alerts = []  # under automation the app's alerts are native dialogs
        pg = await ctx.new_page(); pg.on('dialog', lambda d: (alerts.append(d.message), asyncio.ensure_future(d.accept()))); pg.on('pageerror', lambda e: errors.append(str(e)))
        await restore(pg, '/tmp/hd/strikketest.zip')

        # A1: «Lagre notat» on the project page, then tick a part: the note must not go back
        await pg.goto(U + '#/plan/p-vottar'); await pg.wait_for_selector('.my-notes textarea')
        await pg.fill('.my-notes textarea', 'Ny prosjekttekst'); await pg.click('.my-notes button:has-text("Lagre notat")'); await pg.wait_for_timeout(300)
        await pg.locator('label.part-check', has_text='Felling på toppen').locator('input').check(); await pg.wait_for_timeout(500)
        prj = await pg.evaluate(GET, ['projects', 'p-vottar']); print('A1 notes after ticking a part:', repr(prj['notes']), '| done:', prj['done'])
        assert prj['notes'] == 'Ny prosjekttekst' and 'topp' in prj['done']

        # A4: two «Lagre notat» on a pattern without a note: one note, the latest text
        await pg.goto(U + '#/recipes/k-vottar'); await pg.wait_for_selector('.my-notes textarea')
        await pg.fill('.my-notes textarea', 'Første'); await pg.click('.my-notes button'); await pg.wait_for_timeout(300)
        await pg.fill('.my-notes textarea', 'Andre'); await pg.click('.my-notes button'); await pg.wait_for_timeout(300)
        notes = [n for n in await pg.evaluate(ALL, 'notes') if n.get('recipeId') == 'k-vottar']
        print('A4 notes for the pattern:', [(n['id'], n['text']) for n in notes]); assert len(notes) == 1 and notes[0]['text'] == 'Andre'

        # B6: choosing a size keeps the change stamp
        before = await pg.evaluate(GET, ['recipes', 'k-lue'])
        await pg.goto(U + '#/recipes/k-lue'); await pg.wait_for_selector('.size-picker button')
        await pg.locator('.size-picker button', has_text='Barn').first.click(); await pg.wait_for_timeout(400)
        after = await pg.evaluate(GET, ['recipes', 'k-lue']); print('B6 sizePick', before.get('sizePick'), '->', after.get('sizePick'), '| _mod kept:', after.get('_mod') == before.get('_mod'))
        assert after['sizePick'] == 0 and after.get('_mod') == before.get('_mod')

        # B5: a reminder whose save fails keeps the form open and isn't added
        await pg.goto(U + '#/arbeid/p-vottar'); await pg.wait_for_selector('.row-count')
        n0 = len((await pg.evaluate(GET, ['projects', 'p-vottar']))['reminders'])
        await pg.click('text=+ Påminning'); await pg.fill('dialog[open] input[name=text]', 'Prøv'); await pg.fill('dialog[open] input[name=every]', '4')
        await pg.evaluate("window.__failStore = 'projects'"); await pg.click('dialog[open] button.primary'); await pg.wait_for_timeout(500)
        err = await pg.text_content('dialog[open] .error'); print('B5 failed reminder ->', err)
        assert 'ikkje lagra' in err.lower() and await pg.input_value('dialog[open] input[name=text]') == 'Prøv'
        await pg.evaluate("window.__failStore = null"); await pg.click('dialog[open] button.primary'); await pg.wait_for_timeout(500)
        rem = (await pg.evaluate(GET, ['projects', 'p-vottar']))['reminders']; print('B5 reminders:', len(rem) - n0, 'added')
        assert await pg.locator('dialog[open]').count() == 0 and len(rem) == n0 + 1

        # B7: on/off quickly while the request is on its way: no lock left behind
        wake = pg.locator('button.wake'); await wake.click(); await wake.click(); await pg.wait_for_timeout(500)
        st = await pg.evaluate("window.__locks.map(l => l.released)"); label = (await wake.text_content()).strip()
        print('B7 locks released:', st, '| button:', label); assert st and all(st) and label == 'Hald skjermen på'

        # B9: knitting pattern editor: a failed save is shown, the page keeps what she wrote
        await pg.goto(U + '#/recipes/ny'); await pg.wait_for_selector('input')
        await pg.locator('label:has-text("Namn") input').first.fill('Feilmønster')
        await pg.evaluate("window.__failStore = 'recipes'"); alerts.clear(); await pg.click('button.primary:has-text("Lagre")'); await pg.wait_for_timeout(800)
        await pg.evaluate("window.__failStore = null")
        print('B9 knit editor:', ' '.join(' '.join(alerts).split())[:90]); assert any('Ikkje lagra' in a for a in alerts)
        assert await pg.evaluate('location.hash') == '#/recipes/ny'
        assert await pg.locator('label:has-text("Namn") input').first.input_value() == 'Feilmønster'

        # B10: a settings write at the same time as a tracked change doesn't put back an old stamp
        res = await pg.evaluate('''async () => {
          const { db } = await import('./js/db.js'); const { saveSettings, getSettings } = await import('./js/store.js');
          const t0 = Date.now();
          await Promise.all([saveSettings({ seasonal: true }), db.put('journal', { id: 'j-race', date: '2026-12-04', title: 'x', photoIds: [] })]);
          const s = await getSettings(); return [s.lastChangeAt >= t0, s.seasonal];
        }''')
        print('B10 change stamp kept, setting saved:', res); assert res == [True, True]

        # bead room: B9 recipe editor, B8 fast taps on the project page
        await pg.goto(U + '?rom=perler#/recipes/ny'); await pg.wait_for_selector('form.editor')
        await pg.locator('form.editor input').first.fill('Feiloppskrift')
        await pg.evaluate("window.__failStore = 'recipes'"); await pg.click('form.editor button[type=submit]'); await pg.wait_for_timeout(500)
        print('B9 recipe editor:', await pg.text_content('form.editor .error')); assert 'Ikkje lagra' in await pg.text_content('form.editor .error')
        await pg.evaluate("window.__failStore = null")
        await pg.evaluate('''async () => { const { db } = await import('./js/db.js');
          await db.put('projects', { id: 'p-b', kind: 'bead', name: 'Valmue', status: 'active', qty: 1, counts: {}, items: [], uses: [], createdAt: Date.now(), updatedAt: Date.now(),
            snapshot: { recipeName: 'Valmue', yields: 'blomar', revision: 1, materials: [], supplyNeeds: [], components: [{ id: 'c1', name: 'Kronblad', qtyPerUnit: 10 }, { id: 'c2', name: 'Stilk', qtyPerUnit: 1 }] } }); }''')
        await pg.goto(U + '#/plan/p-b')
        plus = pg.locator('button[aria-label="Éin til Kronblad"]'); await plus.wait_for()
        await plus.click(delay=0); await plus.click(delay=0); await plus.click(delay=0); await pg.wait_for_timeout(700)
        c = (await pg.evaluate(GET, ['projects', 'p-b']))['counts'].get('c1'); print('B8 three fast taps ->', c); assert c == 3

        # A3: two devices. B is up to date except that one PDF's file is missing (same change stamp).
        # A saves a sync file with «Ta med alle mønster-PDF-ane»: on B it carries nothing but that PDF,
        # and it must still be applied. A file with nothing at all still records the fetch.
        A = pg
        await A.evaluate('''async () => { const { db } = await import('./js/db.js');
          await db.put('attachments', { id: 'att-1', name: 'mønster.pdf', type: 'application/pdf', recipeIds: [], createdAt: Date.now(), blob: new Blob(['%PDF-1.4 test'], { type: 'application/pdf' }) }); }''')
        await A.goto(U + '#/settings'); await A.click('button:has-text("Synkroniser …")'); await A.wait_for_selector('dialog[open] .sync-step')
        await A.check('dialog[open] label:has-text("Ta med alle") input'); await A.click('dialog[open] .choose-option:has-text("Hopp over")')
        await A.wait_for_selector('dialog[open] button:has-text("Lagre synk-fila")')
        async with A.expect_download() as d: await A.click('dialog[open] button:has-text("Lagre synk-fila")')
        path = f'{DIR}/a.zip'; await (await d.value).save_as(path)
        ctxB = await b.new_context(viewport={'width': 390, 'height': 844}, accept_downloads=True)
        asks = []
        B = await ctxB.new_page(); B.on('dialog', lambda d: (asks.append(d.message), asyncio.ensure_future(d.accept()))); B.on('pageerror', lambda e: errors.append('B: ' + str(e)))
        async def fetch():
            asks.clear()
            await B.goto(U + '#/settings'); await B.click('button:has-text("Synkroniser …")'); await B.wait_for_selector('dialog[open] .sync-step')
            await B.set_input_files('dialog[open] input[type=file]', path)
            await B.wait_for_selector('dialog[open] button:has-text("Lagre synk-fila")')
            info = ' '.join((await B.locator('dialog[open] .sync-step:not([hidden]) p').first.text_content()).split())
            await B.click('dialog[open] button:has-text("Lukk")'); await B.wait_for_timeout(200)
            return info
        PDF = "async () => { const { db } = await import('./js/db.js'); return (await db.getRaw('attachments', 'att-1'))?.blob?.size ?? null; }"
        await B.goto(U + '#/'); await B.wait_for_selector('.hero')
        print('A3 first fetch:', await fetch(), '| PDF:', await B.evaluate(PDF))
        # the file goes missing on B, the record stays (as after a restore without PDFs)
        await B.evaluate("async () => { const { db } = await import('./js/db.js'); const a = await db.getRaw('attachments', 'att-1'); await db.tx(['attachments'], (st) => st.attachments.put({ ...a, blob: null }), { track: false, sync: false }); }")
        assert await B.evaluate(PDF) is None
        info = await fetch(); size = await B.evaluate(PDF)
        print('A3 only the PDF:', info, '| asked:', ' '.join(' '.join(asks).split())[:70], '| PDF:', size)
        assert size and size > 0 and any('0 nye, 1 endra' in x for x in asks)
        s0 = await B.evaluate("async () => (await (await import('./js/store.js')).getSettings()).syncInAt")
        info = await fetch()
        s1 = await B.evaluate("async () => (await (await import('./js/store.js')).getSettings()).syncInAt")
        print('A3 nothing new:', info, '| fetch recorded:', s1 > s0); assert s1 > s0 and not asks and 'Ingenting nytt' in info
        await b.close()
    print('errors', errors)
asyncio.run(main())
