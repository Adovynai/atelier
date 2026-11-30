import asyncio, zipfile, json
from playwright.async_api import async_playwright
U='http://localhost:8765/'
DUMP = """() => new Promise(res => { const q = indexedDB.open('beadwork'); q.onsuccess = async () => { const d=q.result; const out={};
  for (const s of ['journal','projects']) out[s] = await new Promise(r => { const t=d.transaction(s).objectStore(s).getAll(); t.onsuccess=()=>r(t.result.map(x=>[x.title||x.name, x.atelier||'-'])); }); d.close(); res(out); }; })"""
async def main():
    async with async_playwright() as p:
        b = await getattr(p, __import__('os').environ.get('BROWSER', 'chromium')).launch(executable_path=(__import__('os').environ.get('CHROME') or None) if __import__('os').environ.get('BROWSER', 'chromium') == 'chromium' else None)
        ctx = await b.new_context(viewport={'width':390,'height':844}, accept_downloads=True); pg = await ctx.new_page()
        pg.on('dialog', lambda d: asyncio.ensure_future(d.accept()))
        await pg.goto(U+'#/journal'); await pg.wait_for_timeout(500); await pg.click('text=+ Nytt'); await pg.fill('dialog input[name=title]','Perle-innlegg'); await pg.click('dialog button.primary'); await pg.wait_for_timeout(1200)
        await pg.goto(U+'?rom=strikk'); await pg.wait_for_selector('.room-switch'); await pg.wait_for_timeout(500)
        await pg.goto(U+'#/journal'); await pg.wait_for_timeout(500); await pg.click('text=+ Nytt'); await pg.fill('dialog input[name=title]','Strikke-innlegg'); await pg.click('dialog button.primary'); await pg.wait_for_timeout(1200)
        await pg.goto(U+'#/settings'); await pg.wait_for_timeout(600)
        async with pg.expect_download() as d: await pg.click('text=Eksporter tryggleikskopi')
        z=await d.value; await z.save_as('/tmp/hd/rooms.zip')
        m=json.loads(zipfile.ZipFile('/tmp/hd/rooms.zip').read('data.json')); print('backup journal:', [(j['title'], j.get('atelier')) for j in m['data']['journal']])
        c2 = await b.new_context(); p2 = await c2.new_page(); p2.on('dialog', lambda d: asyncio.ensure_future(d.accept()))
        await p2.goto(U+'#/settings'); await p2.wait_for_selector('text=Hent fram tryggleikskopi')
        await p2.set_input_files('input[type=file]', '/tmp/hd/rooms.zip'); await p2.wait_for_selector('.choose-option'); await p2.click('.choose-option:has-text("utan kopi")'); await p2.wait_for_timeout(1500)
        print('restored:', await p2.evaluate(DUMP))
        await p2.goto(U+'#/journal'); await p2.wait_for_timeout(600); print('restored room:', await p2.evaluate('document.documentElement.dataset.atelier'), await p2.locator('.entry-plate .label-title').all_inner_texts())
        await b.close()
asyncio.run(main())
