# Colour matching across Nynorsk/Bokmål and remembered choices; details of materials in finished projects.
import asyncio, os, json
from playwright.async_api import async_playwright
U='http://localhost:8765/'
P = '{"type":"strikkemønster","name":"Lue","category":"lue","sizes":["S","M"],"yarns":[{"label":"Hovudfarge","yarnName":"Skappel Suri","unit":"g","amounts":[50,100]}],"needles":[{"label":"Rundpinne","mm":4,"cm":40}],"sections":[{"name":"Lue","text":""}]}'
Y = '{"type":"garn","brand":"Skappel","name":"Suri","fibre":"60 % lammeull, 40 % bomull","ballGrams":50,"ballMetres":135,"care":"Handvask","colourName":"Kvit","colourCode":"1001","lot":"104902","color":"#f4f1ea"}'
async def main():
    errors=[]
    async with async_playwright() as p:
        b = await getattr(p, os.environ.get('BROWSER', 'chromium')).launch(executable_path=(os.environ.get('CHROME') or None) if os.environ.get('BROWSER', 'chromium') == 'chromium' else None)
        pg = await (await b.new_context(viewport={'width':390,'height':844})).new_page()
        pg.on('dialog', lambda d: asyncio.ensure_future(d.accept())); pg.on('pageerror', lambda e: errors.append(str(e)))
        await pg.goto(U+'?rom=perler'); await pg.wait_for_timeout(800)
        res = await pg.evaluate('''async () => {
          const m = await import('./js/model.js');
          const beads = [{id:'a',name:'Grønn matt',level:'half'},{id:'b',name:'Grønn',level:'empty'},{id:'c',name:'Hvit AB',level:'full'},{id:'d',name:'Lyserosa',level:'full'},{id:'e',name:'Mørk grøn',level:'full'},{id:'f',name:'Gullfarget',level:'full'}];
          const q = ['grøn','kvit','lys rosa','lysegrøn','mørkegrønn','gull','raud'];
          const out = {}; for (const x of q) out[x] = m.suggestBead(x, beads)?.name || null;
          await m.rememberColourChoice('Grøn', 'a'); out['grøn after choice'] = m.suggestBead('grønn', beads)?.name;
          await m.rememberColourChoice('grøn', null);
          return out; }''')
        print('matches:', json.dumps(res, ensure_ascii=False))
        # bead details in a finished project
        await pg.goto(U+'#/beads'); await pg.wait_for_timeout(500)
        await pg.wait_for_selector('.tube'); await pg.locator('.tube').nth(0).click(); await pg.fill('dialog input[name=name]','Grønn'); await pg.evaluate("document.querySelectorAll('dialog[open] details.more-fields').forEach(d => d.open = true)"); await pg.fill('dialog input[name=maker]','Miyuki'); await pg.fill('dialog input[name=code]','11-0146'); await pg.fill('dialog input[name=shop]','Perlehuset'); await pg.click('dialog button.primary'); await pg.wait_for_timeout(500)
        await pg.goto(U+'#/plan'); await pg.wait_for_timeout(400); await pg.click('button:has-text("+ Ny")'); await pg.click('dialog button:has-text("Start utan oppskrift")'); await pg.fill('dialog input[name=name]','Test'); await pg.click('dialog button.primary'); await pg.wait_for_timeout(600)
        # give it a snapshot with one material via the DB (scratch projects have none)
        await pg.evaluate('''async () => { const {db} = await import('./js/db.js'); const ps = await db.all('projects'); const p = ps[0];
          p.snapshot = { components: [], materials: [{ role: 'grønn', label: 'grøn', color: 'grøn', gramsPerUnit: 4 }] }; p.qty = 2; await db.put('projects', p); }''')
        await pg.reload(); await pg.wait_for_timeout(600)
        await pg.click('text=Merk som ferdig'); await pg.click('.choose-option >> nth=-1'); await pg.wait_for_timeout(800)
        await pg.click('summary:has-text("Perler som vart brukte")'); await pg.locator('.used-item summary').first.click(); await pg.wait_for_timeout(300)
        print('bead used:', (await pg.locator('.used').inner_text()).replace('\n',' | '))
        # knitting: yarn with dye lot and shop, finished project shows it
        await pg.goto(U+'?rom=strikk#/garn'); await pg.wait_for_timeout(600)
        await pg.click('text=+ Nytt garn'); await pg.click('dialog .choose-option:has-text("Lim inn")'); await pg.fill('dialog textarea[name=text]', Y); await pg.click('dialog button.primary'); await pg.fill('dialog input[name=amount]','4'); await pg.click('dialog button.primary'); await pg.wait_for_timeout(600)
        await pg.locator('.stock-main').first.click(); await pg.evaluate("document.querySelectorAll('dialog[open] details.more-fields').forEach(d => d.open = true)"); await pg.fill('dialog input[name=shop]','Husfliden Trondheim'); await pg.click('dialog button.primary'); await pg.wait_for_timeout(400)
        await pg.goto(U+'#/recipes'); await pg.wait_for_timeout(300); await pg.click('text=+ Nytt mønster'); await pg.click('dialog .choose-option:has-text("Lim inn")'); await pg.fill('dialog textarea[name=text]', P); await pg.click('dialog button.primary'); await pg.wait_for_selector('.size-picker')
        await pg.click('text=Byrj å strikke'); await pg.click('dialog button.primary'); await pg.wait_for_timeout(500)
        if await pg.locator('dialog[open] button:has-text("Ikkje no")').count(): await pg.click('dialog[open] button:has-text("Ikkje no")')
        await pg.wait_for_timeout(500); await pg.click('text=Merk som ferdig'); await pg.click('.choose-option:has-text("ikkje no")'); await pg.wait_for_timeout(800)
        if await pg.locator('dialog[open]').count(): await pg.click('dialog[open] button.primary')
        await pg.wait_for_timeout(400); await pg.locator('.used-item summary').first.click(); await pg.wait_for_timeout(300)
        print('knit used:', (await pg.locator('.used').inner_text()).replace('\n',' | '))
        # details survive deleting the yarn
        await pg.goto(U+'#/garn'); await pg.wait_for_timeout(300); await pg.locator('.yarn-card').first.click(); await pg.click('text=Rediger'); await pg.click('dialog button.danger'); await pg.wait_for_timeout(600)
        await pg.goto(U+'#/plan/ferdige'); await pg.wait_for_timeout(400); await pg.locator('.project-card').first.click(); await pg.wait_for_timeout(500); await pg.locator('.used-item summary').first.click()
        print('after yarn deleted:', (await pg.locator('.used-item').first.inner_text()).replace('\n',' | ')[:200])
        await pg.screenshot(path='/tmp/used.png', full_page=True)
        await b.close()
    print('errors', errors)
asyncio.run(main())
