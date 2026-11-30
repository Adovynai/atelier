# Bead room «+ Ny»: same sheet as the knitting room – file, pasted ChatGPT/Claude answer, typed in,
# and «Korleis lagar eg fila?» with the instruction. Wrong kinds of file are refused.
import asyncio, os, json
from playwright.async_api import async_playwright
U = 'http://localhost:8765/'
ANSWER = 'Her er oppskrifta:\n```json\n' + json.dumps({"type": "perleoppskrift", "recipes": [{
    "name": "Kornblom", "collection": "Mine", "level": "Nybyrjar", "yields": "1 stilk", "sourceFile": "kornblom.pdf",
    "materials": [{"label": "blå", "gramsPerUnit": 4}, {"label": "grøn", "gramsPerUnit": 3}],
    "supplyNeeds": [{"category": "wire", "spec": "0,4 mm", "label": "0,4 mm tråd"}],
    "components": [{"name": "Kronblad", "qtyPerUnit": 8, "colours": ["blå"], "facts": ["40 cm tråd", "3 rundar"], "instructions": "• Grunnramme med 5 blå.\n• 3 rundar.", "pages": "4", "techniques": ["tk-grunnramme", "tk-oppdikta"]},
                   {"name": "Blad", "qtyPerUnit": 2, "colours": ["grøn", "lilla"], "instructions": "• Løkkesett."}]}]}, ensure_ascii=False) + '\n```\nLykke til!'
async def main():
    errors = []
    async with async_playwright() as p:
        b = await getattr(p, os.environ.get('BROWSER', 'chromium')).launch(executable_path=(os.environ.get('CHROME') or None) if os.environ.get('BROWSER', 'chromium') == 'chromium' else None)
        ctx = await b.new_context(viewport={'width': 390, 'height': 844})
        if os.environ.get('BROWSER', 'chromium') == 'chromium': await ctx.grant_permissions(['clipboard-read', 'clipboard-write'], origin=U.rstrip('/'))
        pg = await ctx.new_page(); pg.on('pageerror', lambda e: errors.append(str(e)))
        msgs = []; pg.on('dialog', lambda d: (msgs.append(d.message[:160]), asyncio.ensure_future(d.accept())))
        await pg.goto(U + '#/recipes'); await pg.click('button:has-text("+ Ny")'); await pg.wait_for_selector('dialog .choose-option')
        print('sheet:', [x.split('\n')[0] for x in await pg.locator('dialog .choose-option').all_inner_texts()])
        await pg.click('dialog summary:has-text("Korleis lagar eg fila?")'); await pg.click('dialog button:has-text("Kopier instruksjonen")'); await pg.wait_for_timeout(300)
        print('prompt copied:', (await pg.evaluate("navigator.clipboard.readText().catch(e => '(clipboard not readable here: ' + e.name + ')')"))[:60])
        await pg.screenshot(path='/tmp/hd/s15-sheet.png')
        await pg.click('dialog .choose-option:has-text("Lim inn tekst")'); await pg.fill('dialog[open] textarea[name=text]', ANSWER); await pg.click('dialog[open] button.primary')
        await pg.wait_for_selector('.recipe-detail', timeout=10000)
        print('confirm:', [m for m in msgs if 'Legge til' in m][:1])
        print('opened:', await pg.evaluate('location.hash'), '|', await pg.locator('h1').inner_text())
        r = await pg.evaluate("(async()=>{const {db}=await import('./js/db.js'); const r=(await db.all('recipes')).find(x=>x.name==='Kornblom'); return {level:r.level, roles:r.materials.map(m=>m.role), comps:r.components.map(c=>[c.id,c.qtyPerUnit,c.roles,c.techniques]), supply:r.supplyNeeds, src:r.sourceFile}})()")
        print('saved:', r)
        if r['level'] != 'beginner' or r['comps'][0][3] != ['tk-grunnramme'] or r['comps'][1][2] != [r['roles'][1]] or r['src'] != 'kornblom.pdf': errors.append(f'mapping {r}')
        # wrong kinds
        for label, text in [('knit', json.dumps({"type": "strikkemønster", "name": "Lue", "sizes": ["S"], "sections": []})), ('yarn', json.dumps({"type": "garn", "name": "Peer Gynt", "ballGrams": 50})), ('nothing', 'Eg kunne ikkje lese fila.')]:
            msgs.clear()
            await pg.goto(U + '#/recipes'); await pg.click('button:has-text("+ Ny")'); await pg.click('dialog .choose-option:has-text("Lim inn tekst")')
            await pg.fill('dialog[open] textarea[name=text]', text); await pg.click('dialog[open] button.primary'); await pg.wait_for_timeout(600)
            print(f'{label}:', msgs[-1].replace('\n', ' ')[:110] if msgs else None)
        # a backup given as a file is refused
        msgs.clear()
        await pg.goto(U + '#/recipes'); await pg.click('button:has-text("+ Ny")'); await pg.set_input_files('dialog input[type=file]', '/tmp/hd/backup.zip'); await pg.wait_for_timeout(800)
        print('backup:', msgs[-1].replace('\n', ' ')[:110] if msgs else None)
        # «Send videoen til Mac-en»: the share sheet gets the video link (stubbed here), also from work mode
        await pg.evaluate('''async () => { const { db } = await import('./js/db.js'); await db.put('recipes', { id: 'r-vid', name: 'Med video', video: 'https://youtu.be/abc', materials: [{ role: 'kvit', label: 'kvit', color: 'kvit', gramsPerUnit: 1 }], components: [{ id: 'k', name: 'Kronblad', qtyPerUnit: 1, roles: ['kvit'], facts: [], instructions: 'x' }] }); }''')
        await pg.goto(U + '#/recipes/r-vid'); await pg.wait_for_selector('.recipe-detail')
        await pg.evaluate("window.__shared = []; navigator.share = async (d) => { window.__shared.push(d); }")
        await pg.click('button:has-text("Send videoen til Mac-en")'); await pg.wait_for_timeout(200)
        await pg.goto(U + '#/arbeid/r-r-vid'); await pg.wait_for_selector('.work-top')
        await pg.evaluate("window.__shared = window.__shared || []; navigator.share = async (d) => { window.__shared.push(d); }")
        await pg.click('.work-video button:has-text("Send til Mac-en")'); await pg.wait_for_timeout(200)
        shared = await pg.evaluate('window.__shared')
        print('shared:', shared)
        if not shared or shared[-1].get('url') != 'https://youtu.be/abc': errors.append(f'share {shared}')
        await b.close()
    print('errors', errors)
asyncio.run(main())
