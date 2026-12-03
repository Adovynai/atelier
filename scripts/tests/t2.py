import asyncio, json, zipfile
from playwright.async_api import async_playwright
U='http://localhost:8765/'

async def skip_shop(pg):
    """Close the «Manglar du noko?» shopping question if it comes up."""
    try:
        await pg.wait_for_selector('dialog[open] button:has-text("Ikkje no")', timeout=1500)
        await pg.click('dialog[open] button:has-text("Ikkje no")'); await pg.wait_for_timeout(300)
    except Exception:
        pass
BUNDLE=__import__('os').environ['REPO'] + '/private/henri-purnell-oppskrifter.json'
DUMP = """() => new Promise(res => { const q = indexedDB.open('beadwork'); q.onsuccess = async () => { const d=q.result; const out={};
  for (const s of d.objectStoreNames) out[s] = await new Promise(r => { const t=d.transaction(s).objectStore(s).getAll(); t.onsuccess=()=>r(t.result.map(x => { if (x.blob) { x.blob = x.blob.size; } else if (x.blobData) { x.blob = x.blobData.byteLength; delete x.blobData; delete x.blobType; } return x; })); }); d.close(); res(out); }; })"""
async def main():
    async with async_playwright() as p:
        b = await getattr(p, __import__('os').environ.get('BROWSER', 'chromium')).launch(executable_path=(__import__('os').environ.get('CHROME') or None) if __import__('os').environ.get('BROWSER', 'chromium') == 'chromium' else None)
        ctx = await b.new_context(viewport={'width':390,'height':844}, accept_downloads=True)
        if __import__('os').environ.get('BROWSER', 'chromium') == 'chromium': await ctx.grant_permissions(['clipboard-read','clipboard-write'], origin=U)  # WebKit has no clipboard permissions
        pg = await ctx.new_page()
        errs=[]; pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('console', lambda m: m.type=='error' and errs.append(m.text))
        msgs=[]
        async def ondlg(d): msgs.append(d.message.replace('\n',' / ')[:200]); await d.accept()
        pg.on('dialog', lambda d: asyncio.ensure_future(ondlg(d)))
        T = lambda sel='main': pg.inner_text(sel)
        async def shot(n): await pg.wait_for_timeout(400); await pg.screenshot(path=f'/tmp/hd/v5-{n}.png', full_page=True)
        dump = lambda: pg.evaluate(DUMP)

        await pg.goto(U+'#/settings'); await pg.wait_for_selector('text=Hent fram tryggleikskopi')
        await pg.set_input_files('input[type=file]', BUNDLE); await pg.wait_for_timeout(1500)
        print('1 bundle:', msgs[-2][:160])
        d = await dump(); tk = {r['id']: (bool(r.get('steps')), r.get('placeholder')) for r in d['recipes'] if r.get('kind')=='technique'}
        print('1 techniques (text?, placeholder):', tk)

        # beads
        print('1 tube text:', await pg.locator('text=Eit fullt rør rommar').count(), await pg.locator('input[placeholder="t.d. 20"]').count())
        await pg.goto(U+'#/beads'); await pg.wait_for_selector('.tube'); await pg.locator('.tube').nth(0).click()
        for n,c,lv in [('hvit','#ffffff','full'),('grønn','#4a7d4a','half'),('gull','#d4a537','low'),('lyserosa','#e8b3bd','full')]:
            await pg.fill('dialog input[name=name]', n); await pg.fill('dialog input[name=color]', c); await pg.click(f'dialog label.choice:has(input[value="{lv}"])')
            await pg.click('dialog button:has-text("Lagre og neste")'); await pg.wait_for_timeout(250)
        await pg.click('dialog button:has-text("Avbryt")')

        # favourites, recent, reading position, text size
        await pg.goto(U+'#/recipes/hp-prestekrage'); await pg.wait_for_selector('.recipe-detail')
        await pg.click('button.fav'); await pg.wait_for_timeout(300)
        print('2 ready line:', await T('.ready-line'))
        await pg.click('details.component >> nth=1 >> summary'); await pg.wait_for_timeout(300)
        await pg.click('button.text-size'); await pg.wait_for_timeout(200)
        print('2 text size:', await pg.evaluate('document.documentElement.dataset.text'))
        await pg.goto(U+'#/recipes/hp-valmue'); await pg.wait_for_selector('.recipe-detail')
        await pg.goto(U+'#/recipes'); await pg.wait_for_timeout(500)
        print('2 list top:', (await T())[:220].replace('\n',' | '))
        await pg.goto(U+'#/recipes/hp-prestekrage'); await pg.wait_for_timeout(700)
        print('2 resume:', await T('.resume'), '| open:', await pg.locator('details.component[open] summary').all_inner_texts())
        await pg.reload(); await pg.wait_for_timeout(500); print('2 text size after reload:', await pg.evaluate('document.documentElement.dataset.text'))
        await shot('recipe')
        await pg.click('.resume button'); await pg.wait_for_timeout(300); print('2 after Til start open:', await pg.locator('details.component[open]').count())
        # technique link from component
        print('2 tech links:', await pg.locator('.tech-links a').first.inner_text())
        # note + search
        await pg.fill('.my-notes textarea', 'Prøv dobbel tråd på midten neste gong'); await pg.click('text=Lagre notat'); await pg.wait_for_timeout(300)
        await pg.goto(U+'#/recipes'); await pg.fill('input[type=search]', 'DOBBEL'); await pg.wait_for_timeout(700)
        print('3 search:', (await T())[:300].replace('\n',' | '))
        await pg.fill('input[type=search]', ''); await pg.click('text=Bruk det eg har'); await pg.wait_for_timeout(1500)
        print('3 use mine:', [x.replace('\n',' ') for x in await pg.locator('.ready-group h2').all_inner_texts()])
        await shot('usemine')

        # inspiration from recipe and standalone
        await pg.goto(U+'#/recipes/hp-valmue'); await pg.click('text=Lagre til inspirasjon'); await pg.fill('dialog textarea', 'Til ein sommerbukett'); await pg.click('dialog button.primary'); await skip_shop(pg); await pg.wait_for_selector('.inspo-detail')
        print('4 inspo from recipe:', (await T())[:260].replace('\n',' | '))
        await pg.goto(U+'#/plan/inspirasjon'); await pg.click('text=+ Ny inspirasjon')
        await pg.fill('dialog input[name=title]', 'Ranunkel'); await pg.set_input_files('dialog input[name=photo]','/tmp/p2.jpg'); await pg.fill('dialog textarea','Til ein vårbukett'); await pg.fill('dialog input[name=url]','javascript:alert(1)')
        await pg.click('dialog button.primary'); await pg.wait_for_selector('.inspo-detail')
        print('4 bad link dropped:', await pg.locator('text=Opne lenken').count() == 0)
        await pg.goto(U+'#/plan/inspirasjon'); await pg.wait_for_timeout(500); await shot('inspo')
        print('4 grid:', await pg.locator('.inspo-plate').count())

        # project, undo, typed count, substitution, duplicate
        await pg.goto(U+'#/recipes/hp-prestekrage'); await pg.click('text=Byrj å lage'); await pg.fill('dialog input[name=qty]','2'); await pg.click('dialog button.primary'); await skip_shop(pg); await pg.wait_for_selector('.work-card')
        pid = (await pg.evaluate('location.hash')).split('/')[-1]
        await pg.click('.big-counter button:has-text("+")'); await pg.wait_for_timeout(400)
        print('5 toast after plain + (expect 0):', await pg.locator('.toast').count())
        await pg.click('button.count-display'); await pg.fill('dialog input[name=n]','0'); await pg.click('dialog button.primary'); await pg.wait_for_selector('.toast')
        print('5 toast after typed:', await pg.inner_text('.toast')); await pg.click('.toast button'); await pg.wait_for_timeout(400)
        print('5 after undo (expect 1):', (await pg.inner_text('.count-display')).replace('\n',' '))
        await pg.click('button.count-display'); await pg.fill('dialog input[name=n]','2'); await pg.click('dialog button.primary'); await pg.wait_for_timeout(400)
        print('5 typed:', (await pg.inner_text('.count-display')).replace('\n',' '))
        await pg.goto(U+f'#/plan/{pid}'); await pg.wait_for_selector('.counter-list')
        await pg.click('summary:has-text("Perler og utstyr")'); await pg.locator('button.bead-choice').nth(0).click()
        print('5 picker sections:', await pg.locator('dialog h3').all_inner_texts())
        await pg.click('dialog .bead-option:has-text("lyserosa")'); await pg.wait_for_timeout(400)
        d = await dump(); pj = next(x for x in d['projects'] if x['id']==pid); print('5 assignments:', pj['assignments'])
        await pg.click('text=Lag ein kopi'); await pg.fill('dialog input[name=qty]','3'); await pg.click('dialog button.primary'); await pg.wait_for_timeout(600)
        d = await dump(); cp = [x for x in d['projects'] if x['id']!=pid][0]; print('5 copy:', cp['name'], cp['qty'], cp['assignments'], cp['counts'])
        await pg.goto(U+f'#/plan/{cp["id"]}'); await pg.click('summary:has-text("Perler og utstyr")'); await pg.locator('button.bead-choice').nth(0).click()
        print('5 history in picker:', await pg.locator('dialog h3').first.inner_text()); await pg.click('dialog button:has-text("Avbryt")')

        # collection + bouquet uses
        await pg.goto(U+'#/recipes/hp-pyntekurv'); await pg.click('text=Byrj å lage'); await pg.fill('dialog input[name=qty]','5'); await pg.click('dialog button.primary'); await skip_shop(pg); await pg.wait_for_selector('.work-card')
        fid = (await pg.evaluate('location.hash')).split('/')[-1]
        await pg.goto(U+f'#/plan/{fid}'); await pg.click('text=Merk som ferdig'); await pg.click('.choose-option:has-text("ikkje no")'); await pg.wait_for_selector('text=Kvar er blomane no?')
        await pg.click('button:has-text("Hald oversikt")'); await pg.wait_for_timeout(600)
        await pg.click('button:has-text("Gitt bort")'); await pg.fill('dialog input[name=n]','1'); await pg.click('dialog button.primary'); await pg.wait_for_timeout(300)
        print('6 flower:', await T('.whereabouts p'))
        await pg.goto(U+'#/recipes/hp-garden-bouquet'); await pg.click('text=Byrj å lage'); await pg.click('dialog button.primary'); await skip_shop(pg); await pg.wait_for_timeout(800)
        bid = (await pg.evaluate('location.hash')).split('/')[-1]
        await pg.goto(U+f'#/plan/{bid}'); await pg.wait_for_selector('.counter-list')
        btn = pg.locator('button:has-text("Bruk ferdige")')
        print('6 use buttons:', await btn.all_inner_texts())
        await btn.first.click(); await pg.fill('dialog input[name=n]','3'); await pg.click('dialog button.primary'); await pg.wait_for_timeout(400)
        print('6 bouquet rows:', [x.replace('\n',' ') for x in await pg.locator('.counter-list li').all_inner_texts()][:3])
        await pg.goto(U+f'#/plan/{fid}'); await pg.wait_for_selector('.whereabouts'); print('6 flower after:', await T('.whereabouts'))
        await pg.goto(U+'#/plan/ferdige/samling'); await pg.wait_for_timeout(400); print('6 collection:', (await T('.collection-list')).replace('\n',' | ')); await shot('collection')

        # shopping copy
        await pg.goto(U+'#/beads/handleliste'); await pg.fill('.shop input[type=text]','Floristtape grøn'); await pg.click('.shop button:has-text("Legg til")'); await pg.wait_for_timeout(300)
        await pg.click('text=Kopier handlelista'); await pg.wait_for_timeout(300)
        print('7 clipboard:', repr(await pg.evaluate("navigator.clipboard.readText().catch(e => '(clipboard not readable here: ' + e.name + ')')")))

        # PDF attach
        await pg.goto(U+'#/recipes/hp-prestekrage'); await pg.wait_for_selector('.pattern-pdf')
        await pg.set_input_files('.pattern-pdf input[type=file]', '/tmp/test.pdf'); await pg.wait_for_timeout(800)
        print('8 confirm:', msgs[-1][:120])
        print('8 pdf section:', (await T('.pattern-pdf')).replace('\n',' | '))
        d = await dump(); print('8 attachments:', [(a['id'][:12], len(a['recipeIds']), a['blob']) for a in d['attachments']])
        await pg.goto(U+f'#/arbeid/{pid}'); await pg.wait_for_selector('.work-card'); print('8 work pdf link:', await pg.locator('button:has-text("Mønsteret s.")').count())
        # bad pdf
        open('/tmp/fake.pdf','w').write('not a pdf'); await pg.goto(U+'#/recipes/hp-valmue'); await pg.set_input_files('.pattern-pdf input[type=file]', '/tmp/fake.pdf'); await pg.wait_for_timeout(500); print('8 fake:', msgs[-1][:60])

        # journal + plate image + herbarium
        for i,(img,title,text) in enumerate([('/tmp/p0.jpg','Prestekrage','Første forsøk. Løkkene vart litt ujevne.'),('/tmp/p3.jpg','Valmue','Rød og fin.')]):
            await pg.goto(U+'#/journal'); await pg.click('text=+ Nytt'); await pg.set_input_files('dialog input[name=photo]', img); await pg.fill('dialog input[name=title]', title); await pg.fill('dialog textarea[name=text]', text)
            await pg.fill('dialog input[name=date]', f'2026-11-2{i+1}'); await pg.click('dialog button.primary'); await pg.wait_for_timeout(700)
        await pg.goto(U+'#/journal'); await pg.locator('.entry-plate').first.click(); await pg.wait_for_selector('text=Del som bilete')
        async with pg.expect_download() as dl: 
            await pg.click('text=Del som bilete'); await pg.click('dialog button.primary')
        f = await dl.value; await f.save_as('/tmp/hd/plate.jpg'); 
        from PIL import Image; im = Image.open('/tmp/hd/plate.jpg'); print('9 plate image:', f.suggested_filename, im.size)
        await pg.goto(U+'#/herbarium'); await pg.wait_for_selector('.herb-form'); await pg.click('text=Førehandsvis og skriv ut'); await pg.wait_for_selector('.book-overlay')
        await pg.wait_for_timeout(800); print('9 pages:', await pg.locator('.book .page').count(), '| imgs:', await pg.locator('.book img').count())
        await pg.screenshot(path='/tmp/hd/v5-herb-preview.png')
        if __import__('os').environ.get('BROWSER', 'chromium') == 'chromium':  # only Chromium can print to PDF in tests
            await pg.emulate_media(media='print'); await pg.pdf(path='/tmp/hd/herbarium.pdf', prefer_css_page_size=True, print_background=True); await pg.emulate_media(media='screen')
        await pg.click('.book-bar button:has-text("Lukk")')
        async with pg.expect_download() as dl2: await pg.click('text=Lagre som fil')
        f2 = await dl2.value; await f2.save_as('/tmp/hd/herbarium.html'); html=open('/tmp/hd/herbarium.html').read()
        print('9 html file:', f2.suggested_filename, len(html)//1024, 'KB', 'fonts' if '@font-face' in html else 'NO FONTS', html.count('data:image'), 'images', 'Pl. 2' in html)

        # ex libris, season
        await pg.goto(U); await pg.click('.title-link'); await pg.wait_for_selector('.bookplate'); print('10 exlibris ok, season:', await pg.evaluate('document.documentElement.dataset.season'))
        await pg.goto(U); print('10 sprig:', await pg.locator('.season-sprig').count()); await shot('home')

        # backup without and with PDFs
        await pg.goto(U+'#/settings'); await pg.wait_for_selector('text=Ta med mønster-PDF-ane')
        async with pg.expect_download() as d1: await pg.click('text=Lagre tryggleikskopi')
        z1 = await d1.value; await z1.save_as('/tmp/hd/b-nopdf.zip')
        await pg.check('text=Ta med mønster-PDF-ane'); 
        async with pg.expect_download() as d2: await pg.click('text=Lagre tryggleikskopi')
        z2 = await d2.value; await z2.save_as('/tmp/hd/b-pdf.zip')
        for zp in ['/tmp/hd/b-nopdf.zip','/tmp/hd/b-pdf.zip']:
            z = zipfile.ZipFile(zp); n = z.namelist(); m = json.loads(z.read('data.json'))
            print('11', zp.split('/')[-1], 'vedlegg:', [x for x in n if x.startswith('vedlegg/')], 'schema', m['schemaVersion'], {k: len(v) for k,v in m['data'].items()})
        before = await dump()
        print('errors A', errs)

        for zp, label in [('/tmp/hd/b-nopdf.zip','no pdf'), ('/tmp/hd/b-pdf.zip','with pdf')]:
            c2 = await b.new_context(viewport={'width':390,'height':844}); p2 = await c2.new_page(); e2=[]; p2.on('pageerror', lambda e: e2.append(str(e)))
            m2=[]
            async def od(d): m2.append(d.message[:120]); await d.accept()
            p2.on('dialog', lambda d: asyncio.ensure_future(od(d)))
            await p2.goto(U+'#/settings'); await p2.wait_for_selector('text=Hent fram tryggleikskopi')
            await p2.set_input_files('input[type=file]', zp); await p2.wait_for_selector('.choose-option'); await p2.click('.choose-option:has-text("utan kopi")'); await p2.wait_for_timeout(1500)
            after = await p2.evaluate(DUMP)
            same = {k: (len(before[k]), len(after[k])) for k in before if len(before[k]) != len(after[k])}
            print(f'12 restore ({label}): differences', same, '| pdf blob:', [a['blob'] for a in after['attachments']], '| msgs', m2[:2])
            await p2.goto(U+'#/recipes/hp-prestekrage'); await p2.wait_for_selector('.pattern-pdf'); print('   pdf section:', (await p2.inner_text('.pattern-pdf'))[:90].replace('\n',' | '))
            if label == 'no pdf':
                await p2.set_input_files('.pattern-pdf input[type=file]', '/tmp/test.pdf'); await p2.wait_for_timeout(800)
                a2 = await p2.evaluate(DUMP); print('   re-attached:', [(len(a['recipeIds']), a['blob']) for a in a2['attachments']])
            print('   errors', e2)
            await c2.close()
        await b.close()
asyncio.run(main())
