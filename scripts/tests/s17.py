# Diary month headings: one per month with entries (newest first), pinned while scrolling,
# «Gå til månad» index sheet, search keeps only months with hits, both rooms.
import asyncio, os
from playwright.async_api import async_playwright
U='http://localhost:8765/'

SEED = '''async (rows) => {
  const { db, uid } = await import('./js/db.js');
  for (const [date, title] of rows) await db.put('journal', { id: uid(), date, title, text: 'notat ' + title, photoIds: [], updatedAt: Date.now() });
}'''

async def main():
    errors=[]
    async with async_playwright() as p:
        b = await getattr(p, os.environ.get('BROWSER', 'chromium')).launch(executable_path=(os.environ.get('CHROME') or None) if os.environ.get('BROWSER', 'chromium') == 'chromium' else None)
        ctx = await b.new_context(viewport={'width':390,'height':844})
        pg = await ctx.new_page()
        pg.on('pageerror', lambda e: errors.append(str(e)))

        # Empty diary: no jump button
        await pg.goto(U+'#/journal'); await pg.wait_for_selector('.empty')
        assert await pg.locator('.month-jump').is_hidden(), 'jump shown on empty diary'
        assert await pg.locator('.to-top').is_hidden(), 'to-top shown on empty diary'

        rows = [('2025-03-%02d' % d, 'Valmue %d' % d) for d in range(1, 9)] \
             + [('2025-05-%02d' % d, 'Rose %d' % d) for d in range(1, 6)] \
             + [('2026-11-%02d' % d, 'Lilje %d' % d) for d in range(1, 13)] \
             + [('2026-12-%02d' % d, 'Tulipan %d' % d) for d in range(1, 4)] \
             + [('', 'Utan dato-innlegg')]
        await pg.evaluate(SEED, rows)
        await pg.reload(); await pg.wait_for_selector('.month-head')
        heads = await pg.locator('.month-head').all_inner_texts()
        print('headings:', heads)
        assert [x.strip().lower() for x in heads] == ['desember 2026', 'november 2026', 'mai 2025', 'mars 2025', 'utan dato'], heads
        counts = await pg.evaluate("[...document.querySelectorAll('section.month')].map(s => s.querySelectorAll('.entry-plate').length)")
        print('plates per month:', counts); assert counts == [3, 12, 5, 8, 1]
        # Plate numbers still run over the whole diary (oldest dated = Pl. 1 ... newest = highest)
        first = await pg.locator('section.month').first.locator('.label-head span').first.inner_text()
        print('first plate no:', first); assert first.endswith(str(len(rows)))

        # Jump sheet
        await pg.click('.month-jump'); await pg.wait_for_selector('dialog.sheet[open] .month-index')
        years = await pg.locator('.month-year h3').all_inner_texts()
        btns = await pg.locator('.month-btn').all_inner_texts()
        print('index years:', years, '| months:', btns)
        assert years == ['2026', '2025', 'Utan dato'] and btns[0].startswith('desember') and '(12)' in btns[1]
        await pg.screenshot(path='/tmp/hd/s17-index.png')
        await pg.click('.month-btn:has-text("mars")'); await pg.wait_for_timeout(300)
        assert await pg.locator('dialog[open]').count() == 0
        top = await pg.evaluate("document.querySelector('section.month[data-month=\"2025-03\"]').getBoundingClientRect().top")
        print('mars 2025 section top after jump:', round(top)); assert abs(top) < 4

        # Pinned heading: scroll into the middle of November, its heading sits at the top
        await pg.evaluate("(() => { const s = document.querySelector('section.month[data-month=\"2026-11\"]'); window.scrollTo(0, s.offsetTop + 900); })()")
        await pg.wait_for_timeout(200)
        pinned = await pg.evaluate("(() => { const h = document.querySelector('section.month[data-month=\"2026-11\"] .month-head'); return [h.getBoundingClientRect().top, document.elementFromPoint(100, 10)?.closest('.month-head')?.textContent]; })()")
        print('pinned:', pinned); assert abs(pinned[0]) < 2 and 'ovember' in pinned[1]
        await pg.screenshot(path='/tmp/hd/s17-pinned.png')

        # «Til toppen»: visible far down, takes her to the top, hidden there
        assert await pg.locator('.to-top').is_visible(), 'to-top hidden far down'
        await pg.click('.to-top'); await pg.wait_for_timeout(300)
        print('scrollY after to-top:', await pg.evaluate('scrollY')); assert await pg.evaluate('scrollY') == 0
        await pg.wait_for_timeout(100)
        assert await pg.locator('.to-top').is_hidden(), 'to-top visible at top'

        # Search: only months with hits, index follows, single month hides the button
        await pg.evaluate('window.scrollTo(0,0)')
        await pg.fill('input[type=search]', 'rose')
        heads = await pg.locator('.month-head').all_inner_texts()
        print('search heads:', heads); assert [x.lower() for x in heads] == ['mai 2025']
        assert await pg.locator('.month-jump').is_hidden()
        await pg.fill('input[type=search]', 'notat')  # every entry
        await pg.fill('input[type=search]', 'i')      # Lilje, Tulipan and the undated entry
        await pg.click('.month-jump')
        print('index while searching:', await pg.locator('.month-btn').all_inner_texts())
        assert not any(x.startswith('mai') for x in await pg.locator('.month-btn').all_inner_texts())
        await pg.keyboard.press('Escape'); await pg.wait_for_timeout(200)
        assert await pg.locator('dialog[open]').count() == 0

        # Back from an entry: same place («‹ Dagbok» link and the Back button), same search; elsewhere → top
        await pg.fill('input[type=search]', '')
        await pg.evaluate("window.scrollTo(0, document.querySelector('section.month[data-month=\"2025-05\"]').offsetTop + 300)")
        await pg.wait_for_timeout(200)
        y0 = await pg.evaluate('scrollY')
        await pg.evaluate("t => [...document.querySelectorAll('.entry-plate')].find(a => a.querySelector('.label-title').textContent === t).click()", 'Rose 3'); await pg.wait_for_selector('article.post')
        await pg.click('a.back'); await pg.wait_for_selector('.month-head'); await pg.wait_for_timeout(200)
        y1 = await pg.evaluate('scrollY'); print('place after «‹ Dagbok»:', y0, y1); assert abs(y1 - y0) < 3
        await pg.evaluate("t => [...document.querySelectorAll('.entry-plate')].find(a => a.querySelector('.label-title').textContent === t).click()", 'Rose 3'); await pg.wait_for_selector('article.post')
        await pg.go_back(); await pg.wait_for_selector('.month-head'); await pg.wait_for_timeout(200)
        y2 = await pg.evaluate('scrollY'); print('place after Back:', y2); assert abs(y2 - y0) < 3
        await pg.fill('input[type=search]', 'lilje'); await pg.evaluate('window.scrollTo(0, 1500)'); await pg.wait_for_timeout(150)
        y0 = await pg.evaluate('scrollY')
        await pg.evaluate("t => [...document.querySelectorAll('.entry-plate')].find(a => a.querySelector('.label-title').textContent === t).click()", 'Lilje 9'); await pg.wait_for_selector('article.post')
        await pg.click('a.back'); await pg.wait_for_selector('.month-head'); await pg.wait_for_timeout(200)
        print('search kept:', await pg.input_value('input[type=search]'), '| y:', y0, await pg.evaluate('scrollY'))
        assert await pg.input_value('input[type=search]') == 'lilje' and abs(await pg.evaluate('scrollY') - y0) < 3
        await pg.evaluate("t => [...document.querySelectorAll('.entry-plate')].find(a => a.querySelector('.label-title').textContent === t).click()", 'Lilje 4'); await pg.wait_for_selector('article.post')
        await pg.goto(U+'#/'); await pg.wait_for_selector('.hero')
        await pg.goto(U+'#/journal'); await pg.wait_for_selector('.month-head'); await pg.wait_for_timeout(200)
        print('via home → top:', await pg.evaluate('scrollY'), '| search:', repr(await pg.input_value('input[type=search]')))
        assert await pg.evaluate('scrollY') == 0 and await pg.input_value('input[type=search]') == ''

        # Knitting room has its own diary and headings
        await pg.goto(U+'?rom=strikk#/journal'); await pg.wait_for_selector('.empty')
        await pg.evaluate(SEED, [('2027-01-05', 'Lue'), ('2026-10-02', 'Votter')])
        await pg.reload(); await pg.wait_for_selector('.month-head')
        print('strikk headings:', await pg.locator('.month-head').all_inner_texts())
        assert [x.lower() for x in await pg.locator('.month-head').all_inner_texts()] == ['januar 2027', 'oktober 2026']
        await b.close()
    print('errors', errors)
asyncio.run(main())
