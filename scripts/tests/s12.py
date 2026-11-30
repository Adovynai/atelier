# Correctness: needle compatibility, colour-aware yarn readiness, shared stock, uncertain yarn matches,
# conservative size runs, room boundaries for single records, reserved ids, unsafe links in frozen records,
# bundles never overwriting the other room, local dates, counters.
import asyncio, os, json
from playwright.async_api import async_playwright
U = 'http://localhost:8765/'

READY = r'''async () => {
  const k = await import('./js/knit.js');
  const lib = (needles = [], yarns = [], stock = []) => ({ yarns, stock, needles, sizes: k.needleSizes(needles) });
  const st = (rows) => rows.map((x) => (x.ok === true ? 'ok' : x.ok === false ? 'mangel' : 'sjekk') + (x.note ? ` (${x.note})` : ''));
  const pat = (needles, yarns = []) => ({ sizes: ['S', 'M'], needles, yarns });
  const out = {};
  // Needles
  const N = (needles, row) => st(k.readiness(pat([row]), 0, lib(needles)).needles)[0];
  out.circ80_has40 = N([{ id: 'a', kind: 'circular', mm: 4, cm: 40 }], { label: 'Rundpinne', mm: 4, cm: 80 });
  out.circ80_has80 = N([{ id: 'a', kind: 'circular', mm: 4, cm: 80 }], { label: 'Rundpinne', mm: 4, cm: 80 });
  out.circ_hook = N([{ id: 'a', kind: 'crochet', mm: 4 }], { label: 'Rundpinne', mm: 4, cm: 80 });
  out.circ_tips_nocable = N([{ id: 'a', kind: 'set', name: 'KnitPro', tipsMm: [4], cablesCm: [] }], { label: 'Rundpinne', mm: 4, cm: 80 });
  out.circ_tips_cable80 = N([{ id: 'a', kind: 'set', name: 'KnitPro', tipsMm: [4], cablesCm: [60, 80] }], { label: 'Rundpinne', mm: 4, cm: 80 });
  out.dpn_has_straight = N([{ id: 'a', kind: 'straight', mm: 3 }], { label: 'Strømpepinnar', mm: 3 });
  out.dpn_has_circ = N([{ id: 'a', kind: 'circular', mm: 3, cm: 80 }], { label: 'Strømpepinnar', mm: 3 });
  out.hook_has_hook = N([{ id: 'a', kind: 'crochet', mm: 4 }], { label: 'Heklenål', mm: 4 });
  // Yarn: three colours of 100 g, a jumper needs 300 g
  const y = [{ id: 'y1', brand: 'Sandnes Garn', name: 'Peer Gynt', ballGrams: 50 }];
  const three = [{ id: 's1', yarnId: 'y1', colourName: 'Raud', grams: 100 }, { id: 's2', yarnId: 'y1', colourName: 'Blå', grams: 100 }, { id: 's3', yarnId: 'y1', colourName: 'Natur', grams: 100 }];
  const one = (rows, stock, chosen) => st(k.readiness(pat([], rows), 0, lib([], y, stock), chosen).yarns);
  out.three_colours = one([{ id: 'r', label: 'Hovud', yarnName: 'Peer Gynt', unit: 'g', amounts: [300] }], three);
  out.one_colour_two_lots = one([{ id: 'r', label: 'Hovud', yarnName: 'Peer Gynt', unit: 'g', amounts: [150] }], [{ id: 'a', yarnId: 'y1', colourName: 'Natur', lot: '1', grams: 100 }, { id: 'b', yarnId: 'y1', colourName: 'Natur', lot: '2', grams: 100 }]);
  out.shared_stock = one([{ id: 'r1', label: 'Bol', yarnName: 'Peer Gynt', unit: 'g', amounts: [200] }, { id: 'r2', label: 'Ermar', yarnName: 'Peer Gynt', unit: 'g', amounts: [150] }], [{ id: 'a', yarnId: 'y1', colourName: 'Natur', grams: 250 }]);
  out.shared_chosen = one([{ id: 'r1', label: 'Bol', yarnName: 'Peer Gynt', unit: 'g', amounts: [200] }, { id: 'r2', label: 'Ermar', yarnName: 'Peer Gynt', unit: 'g', amounts: [150] }], three, { r1: 's1', r2: 's1' });
  out.substring_match = one([{ id: 'r', label: 'Hovud', yarnName: 'Peer Gynt Tweed', unit: 'g', amounts: [50] }], [{ id: 'a', yarnId: 'y1', colourName: 'Natur', grams: 250 }]);
  // Size runs
  const runs = (line, kk) => k.sizeRuns(line, kk).filter((r) => r.nums).map((r) => r.nums.join('|'));
  out.range_two_sizes = runs('Strikk 4–6 cm vrangbord', 2);
  out.dash_two_sizes = runs('Legg opp 88-96 m', 2);
  out.dash_three = runs('Legg opp 88-96-104 m', 3);
  out.parens = runs('Legg opp 88 (96) 104 (112) m', 4);
  out.parens_trailing = runs('Auk 88 (96) 104 (112) 4 gonger', 4);
  out.parens_too_long = runs('Strikk 1 (2) 3 (4) 5 (6) omgangar', 4);
  return out;
}'''

ROOMS = r'''async () => {
  const { db, setAtelier } = await import('./js/db.js');
  setAtelier('perler');
  await db.put('journal', { id: 'jb', title: 'Perler', date: '2026-11-01', photoIds: [] });
  setAtelier('strikk');
  const seen = await db.get('journal', 'jb');
  await db.put('journal', { id: 'jb', title: 'Overskrive frå strikk', date: '2026-11-01', photoIds: [] });
  await db.del('journal', 'jb');
  const raw = await db.getRaw('journal', 'jb');
  await db.put('journal', { id: 'jk', title: 'Strikk', date: '2026-11-01', photoIds: [] });
  setAtelier('perler');
  const k = await db.getRaw('journal', 'jk');
  return { getFromOtherRoom: seen === undefined, stillThere: !!raw, room: raw?.atelier || 'perler', newInStrikk: k?.atelier };
}'''

SAN = r'''async () => {
  const { cleanStores } = await import('./js/sanitize.js');
  const { data } = cleanStores({ journal: [{ id: '__proto__', title: 'x' }, { id: 'constructor', title: 'y' }, { id: 'ok-1', title: 'z' }],
    projects: [{ id: 'p', kind: 'knit', rows: { toString: 4, s1: 3 }, colours: { constructor: 'k1' }, snapshot: { sections: 'nope' } }] });
  const r2 = cleanStores({ recipes: [{ id: 'r', name: 'x', materials: [{ role: 'grøn', label: 'grøn' }], components: [{ id: 'k', name: 'K', roles: ['grøn', 'blå'] }] }],
    projects: [{ id: 'q', name: 'p', assignments: { 'grøn': 'b-1', 'blå': 'b-2' } }] }).data;
  return { journal: data.journal.map((j) => j.id), rows: Object.keys(data.projects[0].rows), colours: Object.keys(data.projects[0].colours), sections: data.projects[0].snapshot.sections,
    roles: r2.recipes[0].components[0].roles, assign: Object.keys(r2.projects[0].assignments) };
}'''

async def main():
    errors = []
    async with async_playwright() as p:
        b = await getattr(p, os.environ.get('BROWSER', 'chromium')).launch(executable_path=(os.environ.get('CHROME') or None) if os.environ.get('BROWSER', 'chromium') == 'chromium' else None)
        pg = await (await b.new_context(viewport={'width': 390, 'height': 844})).new_page()
        msgs = []; pg.on('dialog', lambda d: (msgs.append(d.message[:160]), asyncio.ensure_future(d.accept()))); pg.on('pageerror', lambda e: errors.append(str(e)))
        await pg.goto(U + '#/'); await pg.wait_for_selector('.hero')
        r = await pg.evaluate(READY)
        for k, v in r.items(): print(f'{k}: {v}')
        expect = {
            'circ80_has40': 'sjekk', 'circ80_has80': 'ok', 'circ_hook': 'mangel', 'circ_tips_nocable': 'sjekk', 'circ_tips_cable80': 'ok',
            'dpn_has_straight': 'mangel', 'dpn_has_circ': 'sjekk', 'hook_has_hook': 'ok',
        }
        for k, want in expect.items():
            if not r[k] or not r[k].startswith(want): errors.append(f'{k}: {r[k]} (want {want})')
        if r['three_colours'][0].startswith('ok'): errors.append('three colours summed')
        if not r['one_colour_two_lots'][0].startswith('sjekk'): errors.append('lots')
        if any(x.startswith('ok') for x in r['shared_stock']): errors.append('shared stock counted twice')
        if not r['substring_match'][0].startswith('sjekk'): errors.append('substring match counted as sure')
        if r['range_two_sizes'] or r['dash_two_sizes']: errors.append('range read as sizes')
        if r['dash_three'] != ['88|96|104'] or r['parens'] != ['88|96|104|112'] or r['parens_trailing'] != ['88|96|104|112'] or r['parens_too_long']: errors.append('size runs')

        rooms = await pg.evaluate(ROOMS); print('rooms:', rooms)
        if not (rooms['getFromOtherRoom'] and rooms['stillThere'] and rooms['room'] == 'perler' and rooms['newInStrikk'] == 'strikk'): errors.append(f'rooms {rooms}')
        san = await pg.evaluate(SAN); print('sanitize:', san)
        if san['journal'] != ['ok-1'] or san['rows'] != ['s1'] or san['colours'] or san['sections'] != [] or san['roles'] != ['grøn', 'blå'] or san['assign'] != ['grøn', 'blå']: errors.append(f'sanitize {san}')

        # A frozen record with a javascript: link renders no link
        await pg.evaluate('''async () => { const { db } = await import('./js/db.js'); await db.put('projects', { id: 'pf', kind: 'knit', atelier: 'strikk', name: 'Ferdig', status: 'done', snapshot: { sizes: [], yarns: [], needles: [], sections: [] },
          used: { kind: 'knit', yarns: [{ label: 'Hovud', yarn: { name: 'X', url: 'javascript:alert(1)' }, colour: { colourName: 'Raud', color: 'red;background:url(x)' } }], needles: 'nope' } }); }''')
        await pg.goto(U + '?rom=strikk#/plan/pf'); await pg.wait_for_selector('.used')
        await pg.evaluate("document.querySelectorAll('.used, .used-item').forEach(d => d.open = true)")
        print('unsafe link rendered:', await pg.locator('.used a[href^="javascript"]').count(), '| bad colour in style:', await pg.locator('.used [style*="url("]').count())
        if await pg.locator('.used a[href^="javascript"]').count(): errors.append('unsafe link')

        # Counters: «−» at 0 doesn't move a following counter; direct entry moves it by the real change
        await pg.evaluate('''async () => { const { db } = await import('./js/db.js'); await db.put('projects', { id: 'pc', kind: 'knit', atelier: 'strikk', name: 'Teljar', status: 'active', current: 's1', rows: { s1: 0 },
          snapshot: { sizes: [], yarns: [], needles: [], sections: [{ id: 's1', name: 'Bol', text: '' }] }, counters: [{ id: 'c', name: 'Rapport', max: 8, follow: true, value: 5 }], reminders: [] }); }''')
        await pg.goto(U + '#/arbeid/pc'); await pg.wait_for_selector('.row-count')
        await pg.click('[aria-label="Ein mindre"]'); await pg.wait_for_timeout(300)
        val = lambda: pg.evaluate("(async()=>{const {db}=await import('./js/db.js');const p=await db.get('projects','pc');return [p.rows.s1,p.counters[0].value]})()")
        print('after − at 0:', await val())
        await pg.click('text=Skriv inn tal'); await pg.fill('dialog[open] input', '10'); await pg.click('dialog[open] button.primary'); await pg.wait_for_timeout(400)
        print('after typing 10:', await val())
        msgs.clear(); await pg.click('text=Nullstill'); await pg.wait_for_timeout(500)
        print('reset asks about followers:', [m for m in msgs if 'følgjer' in m][:1], '| now:', await val())
        if (await val()) != [0, 0]: errors.append('reset')

        # Local date just after midnight
        d = await pg.evaluate("(async()=>{const {today}=await import('./js/ui.js'); return today(new Date(2026, 11, 13, 0, 30))})()")
        print('today() at 00:30 on 13 Dec:', d)
        if d != '2026-12-13': errors.append('today')
        await b.close()
    print('errors', errors)
asyncio.run(main())
