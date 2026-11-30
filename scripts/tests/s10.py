# Backups: lossless round trip of every store (long texts, many counters, photos, PDFs), save confirmation,
# rejection of damaged files without touching data, warnings for gaps, PDFs kept when the copy lacks them.
import asyncio, os, json, zipfile, struct, hashlib
from playwright.async_api import async_playwright
U='http://localhost:8765/'
LONG = 'Lang tekst. ' * 6000  # ~72 000 characters

SEED = '''async (LONG) => {
  const { db } = await import('./js/db.js');
  const jpg = await (await fetch('/fixtures-p0.jpg').catch(() => null))?.blob?.();
  const png = new Blob([Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='), c => c.charCodeAt(0))], { type: 'image/png' });
  const pdf = new Blob([new TextEncoder().encode('%PDF-1.4\\n%test\\n')], { type: 'application/pdf' });
  const now = 1764400000000;
  await db.put('photos', { id: 'ph1', blob: png, createdAt: now });
  await db.put('photos', { id: 'ph2', blob: png, createdAt: now });
  await db.put('beads', { id: 'b1', name: 'Grøn', color: '#22aa77', size: '11/0', finish: 'matt', maker: 'Miyuki', code: '11-0146', shop: 'Perlehuset', level: 'half', grams: 12, location: 'A1', notes: LONG, updatedAt: now });
  await db.put('supplies', { id: 's1', category: 'wire', name: 'Myrtetråd', spec: '0,4', amount: '2 rullar', have: true, location: 'skuff', notes: 'x', updatedAt: now });
  await db.put('recipes', { id: 'r1', name: 'Valmue', collection: 'Eigne', level: 'beginner', yields: '1', materials: [{ role: 'raud', label: 'raud', color: 'raud', gramsPerUnit: 3 }], components: [{ id: 'k', name: 'Kronblad', qtyPerUnit: 5, facts: ['a'], roles: ['raud'], instructions: LONG, pages: '3', warning: '', techniques: [] }], beadList: [], parts: [], supplyNeeds: [{ category: 'wire', spec: '0,4', label: 'tråd' }], steps: LONG, video: 'https://example.com/v', source: 'Meg', warnings: [], photoId: 'ph2', revision: 2, editedByUser: true, updatedAt: now });
  await db.put('notes', { id: 'n1', recipeId: 'r1', componentId: 'k', text: LONG, updatedAt: now });
  await db.put('projects', { id: 'p1', name: 'Bukett', status: 'active', notes: LONG, items: [{ id: 'i1', text: 'kjøp', done: false }], recipeId: 'r1', qty: 2, assignments: { raud: 'b1' }, counts: { k: 3 }, snapshot: { recipeName: 'Valmue', yields: '1', revision: 2, components: [{ id: 'k', name: 'Kronblad', qtyPerUnit: 5, facts: [], roles: ['raud'], instructions: LONG, pages: '', warning: '', techniques: [] }], materials: [{ role: 'raud', label: 'raud', color: 'raud', gramsPerUnit: 3 }], supplyNeeds: [] }, createdAt: now, finishedAt: null, updatedAt: now, workIndex: 1, uses: [] });
  await db.put('journal', { id: 'j1', date: '2026-11-29', title: 'Første', text: LONG, photoIds: ['ph1'], projectId: 'p1', updatedAt: now });
  await db.put('inspiration', { id: 'in1', title: 'Sett på marknad', note: LONG, url: 'https://example.com', photoId: null, recipeId: 'r1', createdAt: now, updatedAt: now });
  await db.put('shopping', { id: 'sh1', text: 'Raud 11/0', done: false, createdAt: now, projectId: 'p1', inspirationId: null, kind: 'bead', key: 'bead:raud', data: { colour: 'raud' } });
  await db.put('attachments', { id: 'a1', name: 'valmue.pdf', size: pdf.size, type: 'application/pdf', recipeIds: ['r1'], createdAt: now, blob: pdf });
  await db.put('yarns', { id: 'y1', brand: 'Sandnes', name: 'Peer Gynt', fibre: 'ull', ballGrams: 50, ballMetres: 91, needleMm: '4', gauge: '22 m', care: 'handvask', url: '', photoId: null, notes: LONG, updatedAt: now });
  await db.put('yarnStock', { id: 'k1', yarnId: 'y1', colourCode: '1012', colourName: 'Natur', color: '#eeeeee', lot: '2231', shop: 'Husfliden', grams: 300, photoId: null, purchased: '2026-11', notes: 'x', updatedAt: now });
  await db.put('needles', { id: 'nd1', kind: 'circular', mm: 4, cm: 80, material: 'bambus', brand: 'KnitPro', count: 1, system: '', tipsMm: [], cablesCm: [], name: '', notes: '', updatedAt: now });
  const sizes = ['XS','S','M','L','XL','2XL','3XL','4XL','5XL','6XL','7XL','8XL','9XL','10XL'];
  const body = { sizes, gauge: '22', yarns: [{ id: 'y', label: 'Hovud', yarnName: 'Peer Gynt', yarnId: 'y1', unit: 'g', amounts: sizes.map((_, i) => 300 + i * 50) }], needles: [{ id: 'n', label: 'Rund', mm: 4, cm: 80 }], measures: [{ id: 'm', label: 'Vidde', values: sizes.map((_, i) => String(80 + i * 4)) }], sections: [{ id: 's1', name: 'Bol', text: LONG }] };
  await db.put('recipes', { id: 'kp1', kind: 'knit', atelier: 'strikk', name: 'Genser', designer: 'D', category: 'genser', source: '', url: '', notes: LONG, sizePick: 2, updatedAt: now, ...body });
  await db.put('projects', { id: 'kpr1', kind: 'knit', atelier: 'strikk', name: 'Genser til meg', status: 'active', notes: LONG, recipeId: 'kp1', sizeIndex: 2, sizeLabel: 'M', snapshot: { recipeName: 'Genser', ...body }, done: [], current: 's1', rows: { s1: 120 },
    counters: Array.from({ length: 30 }, (_, i) => ({ id: 'c' + i, name: 'Teljar ' + i, max: 8, follow: i % 2 === 0, value: i % 8 })),
    reminders: Array.from({ length: 60 }, (_, i) => ({ id: 'r' + i, sectionId: 's1', text: 'Minne ' + i, every: 4, from: i })),
    colours: { y: 'k1' }, items: [], createdAt: now, finishedAt: null, updatedAt: now });
  await db.put('journal', { id: 'j2', atelier: 'strikk', date: '2026-11-28', title: 'Strikk', text: LONG, photoIds: [], projectId: 'kpr1', updatedAt: now });
  return true;
}'''

DUMP = '''async () => {
  const { db, STORES } = await import('./js/db.js');
  const out = {};
  for (const s of STORES) {
    const rows = await db.allRaw(s);
    out[s] = await Promise.all(rows.map(async (r) => {
      const c = { ...r };
      if (c.blob instanceof Blob) { const b = new Uint8Array(await c.blob.arrayBuffer()); let h = 0; for (const x of b) h = (h * 31 + x) >>> 0; c.blob = `${c.blob.type}:${b.length}:${h}`; }
      return c;
    }));
  }
  return JSON.parse(JSON.stringify(out));
}'''

def strip(rec):
    if isinstance(rec, dict): return {k: strip(v) for k, v in rec.items() if v is not None and v != [] and v != {} and v != ''}
    if isinstance(rec, list): return [strip(x) for x in rec]
    return rec

def diff(a, b):
    out = []
    for s in a:
        if s == 'settings': continue
        A = {r['id']: strip(r) for r in a[s]}; B = {r['id']: strip(r) for r in b.get(s, [])}
        for i in set(A) | set(B):
            if A.get(i) != B.get(i):
                ka, kb = A.get(i) or {}, B.get(i) or {}
                keys = [k for k in set(ka) | set(kb) if ka.get(k) != kb.get(k)]
                out.append(f'{s}/{i}: {keys}')
    return out

def rezip(src, dst, edit):
    z = zipfile.ZipFile(src); items = [(n, z.read(n)) for n in z.namelist()]
    items = edit(items)
    with zipfile.ZipFile(dst, 'w', zipfile.ZIP_STORED) as o:
        for n, d in items: o.writestr(n, d)

async def main():
    errors = []
    async with async_playwright() as p:
        b = await getattr(p, os.environ.get('BROWSER', 'chromium')).launch(executable_path=(os.environ.get('CHROME') or None) if os.environ.get('BROWSER', 'chromium') == 'chromium' else None)
        ctx = await b.new_context(viewport={'width': 390, 'height': 844}, accept_downloads=True)
        pg = await ctx.new_page()
        answers = []  # next answers for native confirm (True/False); default accept
        msgs = []
        async def on_dialog(d):
            msgs.append(d.message[:140])
            if d.type == 'confirm' and answers: (await d.accept()) if answers.pop(0) else (await d.dismiss())
            else: await d.accept()
        pg.on('dialog', lambda d: asyncio.ensure_future(on_dialog(d))); pg.on('pageerror', lambda e: errors.append(str(e)))
        await pg.goto(U + '#/settings'); await pg.wait_for_selector('text=Eksporter tryggleikskopi')
        await pg.evaluate(SEED, LONG)
        before = await pg.evaluate(DUMP)

        # Export: not marked saved until she says yes
        await pg.reload(); await pg.wait_for_selector('text=Ta med mønster-PDF-ane'); await pg.check('text=Ta med mønster-PDF-ane')
        answers[:] = [False]
        async with pg.expect_download() as d: await pg.click('text=Eksporter tryggleikskopi')
        await (await d.value).save_as('/tmp/hd/rt.zip'); await pg.wait_for_timeout(600)
        print('saved-question:', [m for m in msgs if 'lagra fila' in m][:1])
        last = await pg.evaluate("(async()=>{const {getSettings}=await import('./js/store.js');return (await getSettings()).lastExport})()")
        print('lastExport after «nei»:', last)
        answers[:] = [True]
        async with pg.expect_download() as d: await pg.click('text=Eksporter tryggleikskopi')
        await (await d.value).save_as('/tmp/hd/rt.zip'); await pg.wait_for_timeout(600)
        last = await pg.evaluate("(async()=>{const {getSettings}=await import('./js/store.js');return (await getSettings()).lastExport})()")
        print('lastExport after «ja» set:', bool(last))

        # Restore into a fresh browser: everything must come back unchanged
        c2 = await b.new_context(viewport={'width': 390, 'height': 844}); p2 = await c2.new_page(); e2 = []; m2 = []
        p2.on('dialog', lambda d: (m2.append(d.message[:140]), asyncio.ensure_future(d.accept()))); p2.on('pageerror', lambda e: e2.append(str(e)))
        await p2.goto(U + '#/settings'); await p2.wait_for_selector('text=Hent fram tryggleikskopi')
        await p2.set_input_files('input[type=file]', '/tmp/hd/rt.zip'); await p2.wait_for_selector('.choose-option'); await p2.click('.choose-option:has-text("utan kopi")'); await p2.wait_for_timeout(1500)
        after = await p2.evaluate(DUMP)
        d1 = diff(before, after)
        print('round trip differences:', d1)
        print('long text kept:', len(next(r for r in after['projects'] if r['id'] == 'kpr1')['notes']), '| counters', len(next(r for r in after['projects'] if r['id'] == 'kpr1')['counters']), '| reminders', len(next(r for r in after['projects'] if r['id'] == 'kpr1')['reminders']))
        if d1: errors.append('round trip: ' + '; '.join(d1))
        errors += e2
        await c2.close()

        # Damaged files: rejected, nothing changed
        z = zipfile.ZipFile('/tmp/hd/rt.zip'); data = json.loads(z.read('data.json'))
        bad = {}
        m = dict(data); m['data'] = {k: v for k, v in data['data'].items() if k != 'journal'}
        rezip('/tmp/hd/rt.zip', '/tmp/hd/bad-nojournal.zip', lambda it: [(n, json.dumps(m) if n == 'data.json' else d) for n, d in it])
        m = dict(data); m['data'] = dict(data['data']); m['data']['beads'] = {'not': 'a list'}
        rezip('/tmp/hd/rt.zip', '/tmp/hd/bad-type.zip', lambda it: [(n, json.dumps(m) if n == 'data.json' else d) for n, d in it])
        m = dict(data); m['data'] = dict(data['data']); m['data']['beads'] = data['data']['beads'] * 2
        rezip('/tmp/hd/rt.zip', '/tmp/hd/bad-dupid.zip', lambda it: [(n, json.dumps(m) if n == 'data.json' else d) for n, d in it])
        rezip('/tmp/hd/rt.zip', '/tmp/hd/bad-dupname.zip', lambda it: it + [it[1]])
        # flip one byte inside data.json without fixing the CRC
        raw = bytearray(open('/tmp/hd/rt.zip', 'rb').read()); i = raw.find(b'"app"'); raw[i + 2] ^= 1; open('/tmp/hd/bad-crc.zip', 'wb').write(bytes(raw))
        for name in ['bad-nojournal', 'bad-type', 'bad-dupid', 'bad-dupname', 'bad-crc']:
            msgs.clear()
            await pg.goto(U + '#/settings'); await pg.wait_for_selector('text=Hent fram tryggleikskopi')
            await pg.set_input_files('input[type=file]', f'/tmp/hd/{name}.zip'); await pg.wait_for_timeout(900)
            now = await pg.evaluate(DUMP)
            print(f'{name}: rejected={any("ingenting er endra" in x.lower() for x in msgs)} unchanged={not diff(before, now)} | {msgs[-1][:110] if msgs else ""}')

        # A damaged photo and a missing photo: warned, can go ahead or stop
        def damage_photo(it):
            out = []
            for n, d in it:
                if n.startswith('bilder/ph1'): continue  # missing
                out.append((n, d))
            return out
        rezip('/tmp/hd/rt.zip', '/tmp/hd/gap.zip', damage_photo)
        raw = bytearray(open('/tmp/hd/gap.zip', 'rb').read()); i = raw.find(b'bilder/ph2'); j = raw.find(b'\x89PNG', i); raw[j + 20] ^= 0xFF; open('/tmp/hd/gap.zip', 'wb').write(bytes(raw))
        msgs.clear(); answers[:] = [False]
        await pg.goto(U + '#/settings'); await pg.wait_for_selector('text=Hent fram tryggleikskopi')
        await pg.set_input_files('input[type=file]', '/tmp/hd/gap.zip'); await pg.wait_for_timeout(900)
        print('gap warning:', [x.replace('\n', ' | ') for x in msgs if 'fullstendig' in x][:1], '| choose shown:', await pg.locator('.choose-option').count())

        # Copy made without PDFs: the PDF already on the phone stays
        async with pg.expect_download() as d:
            await pg.goto(U + '#/settings'); await pg.wait_for_selector('text=Ta med mønster-PDF-ane'); await pg.uncheck('text=Ta med mønster-PDF-ane'); await pg.click('text=Eksporter tryggleikskopi')
        await (await d.value).save_as('/tmp/hd/nopdf.zip'); await pg.wait_for_timeout(500)
        msgs.clear()
        await pg.set_input_files('input[type=file]', '/tmp/hd/nopdf.zip'); await pg.wait_for_selector('.choose-option'); await pg.click('.choose-option:has-text("utan kopi")'); await pg.wait_for_timeout(1500)
        now = await pg.evaluate(DUMP)
        print('pdf kept after restoring copy without PDFs:', [a['blob'] for a in now['attachments']], '| waiting msg:', any('var ikkje med' in x for x in msgs))

        # Empty backup: asked explicitly
        m = dict(data); m['data'] = {k: [] for k in ['journal', 'recipes', 'projects', 'beads']}; m['photos'] = []
        rezip('/tmp/hd/rt.zip', '/tmp/hd/empty.zip', lambda it: [(n, json.dumps(m) if n == 'data.json' else d) for n, d in it if not n.startswith(('bilder/', 'vedlegg/'))])
        msgs.clear(); answers[:] = [False]
        await pg.goto(U + '#/settings'); await pg.wait_for_selector('text=Hent fram tryggleikskopi')
        await pg.set_input_files('input[type=file]', '/tmp/hd/empty.zip'); await pg.wait_for_timeout(900)
        print('empty asked:', any('tom' in x for x in msgs), '| still has data:', len((await pg.evaluate(DUMP))['journal']))

        # Safety copy before restore: includes PDFs and asks whether it was saved
        msgs.clear(); answers[:] = [True]
        await pg.goto(U + '#/settings'); await pg.wait_for_selector('text=Hent fram tryggleikskopi')
        await pg.set_input_files('input[type=file]', '/tmp/hd/rt.zip'); await pg.wait_for_selector('.choose-option')
        async with pg.expect_download() as d: await pg.click('.choose-option:has-text("kopi først")')
        await (await d.value).save_as('/tmp/hd/safety.zip'); await pg.wait_for_timeout(1500)
        print('safety copy has PDF:', any(n.startswith('vedlegg/') for n in zipfile.ZipFile('/tmp/hd/safety.zip').namelist()), '| asked saved:', any('lagra fila' in x for x in msgs))
        await b.close()
    print('errors', errors)
asyncio.run(main())
