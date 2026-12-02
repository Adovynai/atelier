# «Synkroniser»: two devices (A = phone, B = Mac) kept the same through sync files.
# Changes on both sides meet, deletions travel (and are not brought back), the newest edit wins,
# photos and PDFs travel, a sync file can be restored as a backup, wrong files are refused.
import asyncio, os, json, zipfile
from playwright.async_api import async_playwright
U = 'http://localhost:8765/'
DIR = '/tmp/hd/sync'; os.makedirs(DIR, exist_ok=True)

DUMP = '''async () => {
  const { db, SYNCED } = await import('./js/db.js');
  const out = {};
  for (const s of [...SYNCED, 'tombstones']) {
    const rows = await db.allRaw(s);
    out[s] = await Promise.all(rows.map(async (r) => { const c = { ...r }; if (c.blob instanceof Blob) c.blob = c.blob.size; return c; }));
    out[s].sort((a, b) => (a.id < b.id ? -1 : 1));
  }
  // Compare what the records mean: both sides through the same cleaning (fills in defaults),
  // and without the placeholders' local creation time.
  const { cleanStores } = await import('./js/sanitize.js');
  const clean = cleanStores(out).data;
  for (const s of Object.keys(clean)) if (s !== 'settings') out[s] = clean[s].map((r) => (r.kind === 'technique' ? { ...r, updatedAt: 0 } : r)).sort((a, b) => (a.id < b.id ? -1 : 1));
  for (const a of out.attachments) a.blob = (await db.getRaw('attachments', a.id))?.blob?.size ?? null;
  delete out.settings;
  return JSON.parse(JSON.stringify(out));
}'''

async def sync(pg, name, pick=None):
    """One full «Synkroniser»: fetch the other device's file (or skip), then save our own."""
    await pg.goto(U + '#/settings'); await pg.wait_for_selector('button:has-text("Synkroniser …")')
    await pg.click('button:has-text("Synkroniser …")'); await pg.wait_for_selector('dialog[open] .sync-step')
    if pick: await pg.set_input_files('dialog[open] input[type=file]', pick)
    else: await pg.click('dialog[open] .choose-option:has-text("Hopp over")')
    await pg.wait_for_selector('dialog[open] button:has-text("Lagre synk-fila")', timeout=20000)
    info = await pg.locator('dialog[open] .sync-step:not([hidden])').inner_text()
    async with pg.expect_download() as d: await pg.click('dialog[open] button:has-text("Lagre synk-fila")')
    path = f'{DIR}/{name}.zip'; await (await d.value).save_as(path); await pg.wait_for_timeout(600)
    return path, info.replace('\n', ' | ')

async def main():
    errors = []
    async with async_playwright() as p:
        b = await getattr(p, os.environ.get('BROWSER', 'chromium')).launch(executable_path=(os.environ.get('CHROME') or None) if os.environ.get('BROWSER', 'chromium') == 'chromium' else None)
        pages = {}
        for dev in 'AB':
            ctx = await b.new_context(viewport={'width': 390, 'height': 844}, accept_downloads=True)
            pg = await ctx.new_page(); msgs = []
            pg.on('dialog', lambda d, m=msgs: (m.append(d.message[:200].replace('\n', ' ')), asyncio.ensure_future(d.accept())))
            pg.on('pageerror', lambda e: errors.append(str(e)))
            await pg.goto(U + '#/settings'); await pg.wait_for_selector('button:has-text("Synkroniser …")')
            await pg.fill('input[aria-label="Namn på denne eininga"]', 'Telefonen' if dev == 'A' else 'Mac-en'); await pg.press('input[aria-label="Namn på denne eininga"]', 'Tab'); await pg.wait_for_timeout(300)
            pages[dev] = (pg, msgs)
        A, am = pages['A']; B, bm = pages['B']
        ev = lambda pg, js: pg.evaluate('async () => { const { db } = await import("./js/db.js"); const { photoChange } = await import("./js/photos.js"); ' + js + ' }')

        # A has a library: journal, a note, a project, a bead, a photo and a PDF
        await ev(A, '''
          const png = new Blob([Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="), c => c.charCodeAt(0))], { type: "image/png" });
          const ch = photoChange(png);
          await db.put("journal", { id: "j1", date: "2026-12-01", title: "Første", text: "a", photoIds: [ch.id] }, ch);
          await db.put("journal", { id: "j2", date: "2026-12-01", title: "Andre", text: "b", photoIds: [] });
          await db.put("journal", { id: "j3", date: "2026-12-01", title: "Tredje", text: "c", photoIds: [] });
          await db.put("notes", { id: "n1", recipeId: "r", componentId: "k", text: "notat" });
          await db.put("beads", { id: "b1", name: "Grøn", color: "#22aa77", size: "11/0" });
          await db.put("projects", { id: "p1", name: "Bukett", status: "active", notes: "start", items: [] });
          await db.put("attachments", { id: "a1", name: "m.pdf", size: 16, type: "application/pdf", recipeIds: [], blob: new Blob(["%PDF-1.4\\n%test\\n"], { type: "application/pdf" }) });''')
        a1, info = await sync(A, 'a1'); print('A first save:', info[:160])
        b1, info = await sync(B, 'b1', a1); print('B fetches A:', info[:160], '| asked:', [m for m in bm if 'nye' in m][-1:])

        # changes on both sides
        await ev(B, '''const j = await db.get("journal", "j1"); await db.put("journal", { ...j, title: "Første (frå Mac-en)" });
          await db.del("notes", "n1"); await db.put("beads", { id: "b9", name: "Ny frå Mac", color: "#aa2222", size: "11/0" });
          const j3 = await db.get("journal", "j3"); await db.put("journal", { ...j3, text: "endra på Mac-en først" });''')
        await A.wait_for_timeout(50)
        await ev(A, '''const p = await db.get("projects", "p1"); await db.put("projects", { ...p, notes: "endra på telefonen" });
          const j2 = await db.get("journal", "j2"); await db.put("journal", { ...j2, title: "Andre (telefonen)" });
          await db.del("journal", "j3");''')
        await B.wait_for_timeout(50)
        await ev(B, '''const j2 = await db.get("journal", "j2"); await db.put("journal", { ...j2, title: "Andre (Mac-en, sist)" });''')

        b2, info = await sync(B, 'b2', a1)  # B saves its changes (A's old file again: nothing new)
        print('B saves:', info[:120])
        a2, info = await sync(A, 'a2', b2); print('A fetches B:', [m for m in am if 'nye' in m][-1:])
        b3, info = await sync(B, 'b3', a2); print('B fetches A:', [m for m in bm if 'nye' in m][-1:])
        da, db_ = await A.evaluate(DUMP), await B.evaluate(DUMP)
        same = json.dumps(da, sort_keys=True) == json.dumps(db_, sort_keys=True)
        get = lambda d, s, i: next((r for r in d[s] if r['id'] == i), None)
        print('A == B:', same)
        print('j1:', get(da, 'journal', 'j1')['title'], '| j2:', get(da, 'journal', 'j2')['title'], '| j3 deleted:', get(da, 'journal', 'j3') is None,
              '| n1 deleted:', get(da, 'notes', 'n1') is None, '| b9:', bool(get(da, 'beads', 'b9')), '| p1:', get(db_, 'projects', 'p1')['notes'],
              '| photo on B:', len(db_['photos']), '| pdf on B:', get(db_, 'attachments', 'a1')['blob'])
        if not same:
            for st in da:
                x = {r['id']: r for r in da[st]}; y = {r['id']: r for r in db_[st]}
                for i in set(x) | set(y):
                    if x.get(i) != y.get(i): print('   differs:', st, i, {k: (x.get(i, {}).get(k), y.get(i, {}).get(k)) for k in set(x.get(i, {})) | set(y.get(i, {})) if x.get(i, {}).get(k) != y.get(i, {}).get(k)})
            errors.append('devices differ')
        if get(da, 'journal', 'j2')['title'] != 'Andre (Mac-en, sist)' or get(da, 'journal', 'j3') or get(da, 'notes', 'n1') or get(db_, 'projects', 'p1')['notes'] != 'endra på telefonen' or not get(db_, 'attachments', 'a1')['blob']:
            errors.append('merge result')

        # an old file must not bring deleted things back or undo newer edits
        await sync(A, 'a3', a1)
        da = await A.evaluate(DUMP)
        print('after old file again: j3 back:', get(da, 'journal', 'j3') is not None, '| j1:', get(da, 'journal', 'j1')['title'])
        if get(da, 'journal', 'j3') or get(da, 'journal', 'j1')['title'] != 'Første (frå Mac-en)': errors.append('old file undid changes')

        # later files carry only new PDFs; the PDF stays on B anyway
        names = zipfile.ZipFile(a2).namelist(); print('a1 has PDF:', any(n.startswith('vedlegg/') for n in zipfile.ZipFile(a1).namelist()), '| a2 has PDF:', any(n.startswith('vedlegg/') for n in names))

        # a sync file is a full backup
        c = await b.new_context(viewport={'width': 390, 'height': 844}); C = await c.new_page(); C.on('dialog', lambda d: asyncio.ensure_future(d.accept()))
        await C.goto(U + '#/settings'); await C.wait_for_selector('text=Hent fram tryggleikskopi')
        await C.set_input_files('section:has(h2:text("Tryggleikskopi")) input[type=file]', a2); await C.wait_for_selector('.choose-option'); await C.click('.choose-option:has-text("utan kopi")'); await C.wait_for_timeout(1500)
        dc = await C.evaluate(DUMP); print('restored from sync file: journal', len(dc['journal']), '| beads', len(dc['beads']), '| photos', len(dc['photos']))

        # wrong files
        bm.clear()
        await B.goto(U + '#/settings'); await B.click('button:has-text("Synkroniser …")')
        await B.set_input_files('dialog[open] input[type=file]', '/tmp/hd/rt.zip' if os.path.exists('/tmp/hd/rt.zip') else a1.replace('a1', 'nope')) if os.path.exists('/tmp/hd/rt.zip') else None
        await B.wait_for_timeout(600); print('plain backup as sync file:', bm[-1][:100] if bm else None)
        await b.close()
    print('errors', errors)
asyncio.run(main())
