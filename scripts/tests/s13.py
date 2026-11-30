# Print: long notes continue on extra pages in all three books, nothing is cut off.
# iPhone NFC: the tag opened in Safari shows the way to the home-screen app.
import asyncio, os
from playwright.async_api import async_playwright
U = 'http://localhost:8765/'
LONG = ' '.join(f'Ord{i}' for i in range(2500)) + ' SLUTT'

SEED = '''async (LONG) => {
  const { db } = await import('./js/db.js');
  await db.put('journal', { id: 'jp', date: '2026-11-01', title: 'Lang plansje', text: LONG, photoIds: [] });
  await db.put('journal', { id: 'jp2', date: '2026-11-02', title: 'Kort', text: 'Kort notat.', photoIds: [] });
  await db.put('journal', { id: 'jk', atelier: 'strikk', date: '2026-11-03', title: 'Lang strikk', text: LONG, photoIds: [] });
}'''

CHECK = '''() => {
  const notes = [...document.querySelectorAll('.book-preview .notes')];
  const text = notes.map((n) => n.textContent.replace(/ …$/, '')).join(' ');
  return {
    pages: document.querySelectorAll('.book-preview .page').length,
    cont: document.querySelectorAll('.book-preview .page.cont').length,
    clipped: notes.filter((n) => n.scrollHeight > n.clientHeight + 2).length,
    words: (text.match(/Ord\\d+/g) || []).length, end: text.includes('SLUTT'),
  };
}'''

async def main():
    errors = []
    async with async_playwright() as p:
        b = await getattr(p, os.environ.get('BROWSER', 'chromium')).launch(executable_path=(os.environ.get('CHROME') or None) if os.environ.get('BROWSER', 'chromium') == 'chromium' else None)
        ctx = await b.new_context(viewport={'width': 390, 'height': 844})
        pg = await ctx.new_page(); pg.on('pageerror', lambda e: errors.append(str(e)))
        await pg.goto(U + '#/'); await pg.wait_for_selector('.hero')
        await pg.evaluate(SEED, LONG)
        for room, scope, label in [('perler', None, 'herbarium'), ('strikk', None, 'strikkeboka'), ('perler', 'both', 'med hjarte og hender')]:
            await pg.goto(U + f'?rom={room}#/herbarium'); await pg.wait_for_selector('.herb-form')
            if scope: await pg.check(f'input[value={scope}]')
            await pg.click('text=Førehandsvis og skriv ut'); await pg.wait_for_selector('.book-preview .page', timeout=20000); await pg.wait_for_timeout(500)
            await pg.evaluate("document.querySelector('.book-preview').style.setProperty('--zoom', '1')"); await pg.wait_for_timeout(200)
            r = await pg.evaluate(CHECK)
            print(f'{label}: {r}')
            if r['clipped'] or not r['end'] or r['words'] < (2500 if scope != 'both' else 5000) or not r['cont']: errors.append(f'{label} {r}')
            if label == 'strikkeboka': await pg.screenshot(path='/tmp/hd/s13-cont.png')
            await pg.click('.book-bar button:has-text("Lukk")')

        # «Sjekk telefonen»
        await pg.goto(U + '#/settings'); await pg.click('button:has-text("Sjekk telefonen")'); await pg.wait_for_selector('.selftest-list li', timeout=20000)
        rows = await pg.locator('.selftest-list li').all_inner_texts()
        print('selftest:', [r.replace('\n', ' ')[:70] for r in rows])
        if any(r.startswith('✗') and 'Safari' not in r and 'heimeskjermen' not in r for r in rows): errors.append('selftest failed: ' + str(rows))
        left = await pg.evaluate("(async()=>{const {db}=await import('./js/db.js'); return !!(await db.getRaw('photos','__selftest'))})()")
        print('selftest left a photo behind:', left)
        if left: errors.append('selftest residue')

        # NFC handoff (forced with ?handoff, since the test browser is not an iPhone)
        await pg.goto(U + '?rom=perler&handoff#/'); await pg.wait_for_selector('.handoff')
        print('handoff:', (await pg.inner_text('.handoff')).replace('\n', ' | ')[:200])
        await pg.click('button:has-text("Bruk her likevel")'); await pg.wait_for_selector('.hero')
        print('after «Bruk her likevel»: home shown')
        await b.close()
    print('errors', errors)
asyncio.run(main())
