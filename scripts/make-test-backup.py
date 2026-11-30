#!/usr/bin/env python3
"""Make test backups for trying the app on a phone (no licensed content, everything made up).

  python3 scripts/make-test-backup.py OUTDIR

  testkopi.zip       a small, realistic library in both rooms: beads, recipes with parts and a PDF,
                     knit pattern and project with counters, journal with photos, one very long note.
  testkopi-stor.zip  the same plus 300 photos and five 20 MB PDFs (≈ 200 MB): memory test for
                     export and restore on the phone.

To get them onto a phone without AirDrop: in OUTDIR run  python3 -m http.server 8000  and open
http://<laptop-ip>:8000 in Safari on the phone (same Wi-Fi), tap the file, «Last ned», then pick it
in the app under Innstillingar → «Hent fram tryggleikskopi …».
"""
import io, json, os, random, sys, zipfile, datetime
from PIL import Image

OUT = sys.argv[1] if len(sys.argv) > 1 else '.'
FIX = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'tests', 'fixtures')
NOW = int(datetime.datetime(2026, 12, 1, 12).timestamp() * 1000)
day = lambda d: (datetime.date(2026, 12, 1) - datetime.timedelta(days=d)).isoformat()


def pdf(title, pad=0):
    """A small valid one-page PDF; pad adds a comment block so the file gets big but still opens."""
    text = f'BT /F1 28 Tf 72 720 Td ({title}) Tj ET BT /F1 14 Tf 72 680 Td (Testside - ikkje ei ekte oppskrift) Tj ET'.encode()
    objs = [b'<< /Type /Catalog /Pages 2 0 R >>', b'<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
            b'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
            b'<< /Length %d >>\nstream\n' % len(text) + text + b'\nendstream', b'<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>']
    out = io.BytesIO(); out.write(b'%PDF-1.4\n'); offs = []
    for i, o in enumerate(objs, 1):
        offs.append(out.tell()); out.write(b'%d 0 obj\n' % i + o + b'\nendobj\n')
    x = out.tell(); out.write(b'xref\n0 %d\n0000000000 65535 f \n' % (len(objs) + 1))
    for o in offs: out.write(b'%010d 00000 n \n' % o)
    out.write(b'trailer\n<< /Size %d /Root 1 0 R >>\nstartxref\n%d\n%%%%EOF\n' % (len(objs) + 1, x))
    if pad:
        rnd = random.Random(1)
        while out.tell() < pad: out.write(b'%' + bytes(rnd.choice(b'abcdefghijklmnopqrstuvwxyz') for _ in range(1023)) + b'\n')
    return out.getvalue()


def photo(i, size=(1280, 960)):
    rnd = random.Random(i)
    im = Image.effect_noise(size, 40 + i % 30).convert('RGB')
    tint = Image.new('RGB', size, (rnd.randrange(80, 230), rnd.randrange(80, 230), rnd.randrange(80, 230)))
    b = io.BytesIO(); Image.blend(im, tint, 0.6).save(b, 'JPEG', quality=82); return b.getvalue()


def library(extra_photos=0, big_pdfs=0):
    photos, files = [], []
    def add_photo(pid, data):
        name = f'bilder/{pid}.jpg'; files.append((name, data)); photos.append({'id': pid, 'file': name, 'type': 'image/jpeg', 'createdAt': NOW})
    for i in range(4):
        add_photo(f'ph-test{i}', open(os.path.join(FIX, f'p{i}.jpg'), 'rb').read())
    long_note = ' '.join(f'Notat {i}: tråden glapp ved runde {i % 9}, prøv 0,4 mm neste gong.' for i in range(500)) + ' SLUTT'
    beads = [
        {'id': 'b-1', 'name': 'Grøn matt', 'color': '#3f7a3a', 'size': '11/0', 'finish': 'matt', 'maker': 'Miyuki', 'code': '11-2008', 'shop': 'Perlehuset', 'level': 'half', 'location': 'A1', 'updatedAt': NOW},
        {'id': 'b-2', 'name': 'Kvit perlemor', 'color': '#f2efe6', 'size': '11/0', 'finish': 'perlemor', 'maker': 'Miyuki', 'code': '11-0420', 'level': 'full', 'location': 'A2', 'updatedAt': NOW},
        {'id': 'b-3', 'name': 'Raud', 'color': '#b3262c', 'size': '11/0', 'maker': 'Toho', 'code': '11-5', 'level': 'low', 'location': 'A3', 'updatedAt': NOW},
        {'id': 'b-4', 'name': 'Gul', 'color': '#e7c13c', 'size': '11/0', 'level': 'empty', 'location': 'A4', 'updatedAt': NOW},
    ]
    comp = lambda cid, name, q, roles, pages: {'id': cid, 'name': name, 'qtyPerUnit': q, 'roles': roles, 'facts': ['60 cm tråd', '5 rundar'],
        'instructions': '• Klipp 60 cm tråd og lag ei stopparløkke.\n• Grunnramme med 5 perler.\n• Fem rundar rundt.', 'pages': pages, 'warning': '', 'techniques': ['tk-grunnramme']}
    recipes = [
        {'id': 'r-test-valmue', 'name': 'Testvalmue', 'collection': 'Testoppskrifter', 'level': 'beginner', 'yields': '1 blome', 'source': 'Laga for testing',
         'sourceFile': 'testmonster.pdf', 'video': 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
         'materials': [{'role': 'raud', 'label': 'raud', 'color': 'raud', 'gramsPerUnit': 6}, {'role': 'grøn', 'label': 'grøn matt', 'color': 'grøn matt', 'gramsPerUnit': 3}],
         'components': [comp('kronblad', 'Kronblad', 5, ['raud'], '1'), comp('blad', 'Blad', 2, ['grøn'], '2')],
         'supplyNeeds': [{'category': 'wire', 'spec': '0,4 mm', 'label': '0,4 mm perletråd'}], 'photoId': 'ph-test3', 'revision': 1, 'updatedAt': NOW},
        {'id': 'r-test-kvitveis', 'name': 'Testkvitveis', 'collection': 'Testoppskrifter', 'level': 'intermediate', 'yields': '1 stilk', 'sourceFile': 'testmonster.pdf',
         'materials': [{'role': 'kvit', 'label': 'kvit perlemor', 'color': 'kvit perlemor', 'gramsPerUnit': 4}, {'role': 'gul', 'label': 'gul', 'color': 'gul', 'gramsPerUnit': 1}],
         'components': [comp('kronblad', 'Kronblad', 6, ['kvit'], '3'), comp('midte', 'Midte', 1, ['gul'], '4')], 'revision': 1, 'updatedAt': NOW},
    ]
    sizes = ['S', 'M', 'L', 'XL']
    knit = {'id': 'k-test-genser', 'kind': 'knit', 'atelier': 'strikk', 'name': 'Testgenser', 'designer': 'Test', 'category': 'genser', 'sizes': sizes, 'sizePick': 1,
            'gauge': '22 m på 10 cm', 'yarns': [{'id': 'y', 'label': 'Hovudfarge', 'yarnName': 'Testull', 'yarnId': 'y-1', 'unit': 'g', 'amounts': [350, 400, 450, 500]}],
            'needles': [{'id': 'n1', 'label': 'Rundpinne', 'mm': 4, 'cm': 80}, {'id': 'n2', 'label': 'Strømpepinnar', 'mm': 3.5}],
            'measures': [{'id': 'm', 'label': 'Overvidde', 'values': ['88', '96', '104', '112']}],
            'sections': [{'id': 's1', 'name': 'Bol', 'text': 'Legg opp 192 (208) 224 (240) m på rundpinne 4 mm.\nStrikk vrangbord 2 r, 2 vr i 5 cm.\nStrikk glattstrikk til arbeidet måler 40 (41) 42 (43) cm.'},
                         {'id': 's2', 'name': 'Ermar', 'text': 'Legg opp 48 (52) 56 (60) m på strømpepinnar 3,5 mm.\nAuk 2 m kvar 8. omgang 10 (11) 12 (13) gonger.'}],
            'updatedAt': NOW}
    projects = [
        {'id': 'p-test-bukett', 'name': 'Testbukett', 'status': 'active', 'recipeId': 'r-test-valmue', 'qty': 3, 'assignments': {'raud': 'b-3', 'grøn': 'b-1'}, 'counts': {'kronblad': 7},
         'notes': long_note, 'snapshot': {'recipeName': 'Testvalmue', 'yields': '1 blome', 'revision': 1, 'components': recipes[0]['components'], 'materials': recipes[0]['materials'], 'supplyNeeds': recipes[0]['supplyNeeds']},
         'createdAt': NOW, 'updatedAt': NOW},
        {'id': 'p-test-genser', 'kind': 'knit', 'atelier': 'strikk', 'name': 'Testgenser til meg', 'status': 'active', 'recipeId': 'k-test-genser', 'sizeIndex': 1, 'sizeLabel': 'M',
         'snapshot': {k: knit[k] for k in ('sizes', 'gauge', 'yarns', 'needles', 'measures', 'sections')} | {'recipeName': 'Testgenser'},
         'done': [], 'current': 's1', 'rows': {'s1': 42}, 'counters': [{'id': 'c1', 'name': 'Rapport', 'max': 8, 'follow': True, 'value': 2}],
         'reminders': [{'id': 'rm1', 'sectionId': 's1', 'text': 'Auk i sidene', 'every': 10, 'from': 20}], 'colours': {'y': 'ys-1'}, 'createdAt': NOW, 'updatedAt': NOW},
    ]
    journal = [
        {'id': 'j-1', 'date': day(1), 'title': 'Første kronblada', 'text': 'Fem kronblad ferdige. Den raude blir fin mot det matte grøne.', 'photoIds': ['ph-test0'], 'projectId': 'p-test-bukett', 'updatedAt': NOW},
        {'id': 'j-2', 'date': day(3), 'title': 'Langt notat (framhaldsside)', 'text': long_note, 'photoIds': ['ph-test1'], 'updatedAt': NOW},
        {'id': 'j-3', 'atelier': 'strikk', 'date': day(2), 'title': 'Vrangborden er ferdig', 'text': 'Byrja på glattstrikken.', 'photoIds': ['ph-test2'], 'projectId': 'p-test-genser', 'updatedAt': NOW},
    ]
    for i in range(extra_photos):
        pid = f'ph-stor{i}'; add_photo(pid, photo(i))
        journal.append({'id': f'j-stor{i}', 'date': day(10 + i // 3), 'title': f'Testbilete {i + 1}', 'text': '', 'photoIds': [pid], 'updatedAt': NOW})
    attachments = [{'id': 'a-test', 'name': 'testmonster.pdf', 'size': 0, 'type': 'application/pdf', 'recipeIds': ['r-test-valmue', 'r-test-kvitveis'], 'sourceFile': 'testmonster.pdf', 'createdAt': NOW}]
    pdfs = {'a-test': pdf('Testmonster')}
    for i in range(big_pdfs):
        aid = f'a-stor{i}'; rid = f'r-stor{i}'
        recipes.append({'id': rid, 'name': f'Stor PDF {i + 1}', 'collection': 'Minnetest', 'materials': [], 'components': [], 'steps': 'Berre for å teste store PDF-ar.', 'revision': 1, 'updatedAt': NOW})
        attachments.append({'id': aid, 'name': f'stor-{i + 1}.pdf', 'size': 0, 'type': 'application/pdf', 'recipeIds': [rid], 'createdAt': NOW})
        pdfs[aid] = pdf(f'Stor PDF {i + 1}', pad=20 * 1024 * 1024)
    for a in attachments:
        a['size'] = len(pdfs[a['id']]); a['file'] = f'vedlegg/{a["id"]}.pdf'; files.append((a['file'], pdfs[a['id']]))
    data = {
        'journal': journal, 'recipes': recipes + [knit], 'projects': projects, 'beads': beads,
        'supplies': [{'id': 's-1', 'category': 'wire', 'name': 'Perletråd', 'spec': '0,4 mm', 'have': True, 'updatedAt': NOW},
                     {'id': 's-2', 'category': 'tape', 'name': 'Floristtape grøn', 'spec': '', 'have': True, 'updatedAt': NOW}],
        'notes': [{'id': 'n-1', 'recipeId': 'r-test-valmue', 'componentId': 'kronblad', 'text': 'Stram tråden etter kvar runde.', 'updatedAt': NOW}],
        'inspiration': [{'id': 'i-1', 'title': 'Kvitveis i vase', 'note': 'Sett på marknaden.', 'url': 'https://example.com', 'recipeId': 'r-test-kvitveis', 'createdAt': NOW, 'updatedAt': NOW}],
        'shopping': [{'id': 'sh-1', 'text': 'Gul 11/0', 'done': False, 'createdAt': NOW, 'projectId': None, 'kind': 'bead', 'key': 'bead:gul'}],
        'yarns': [{'id': 'y-1', 'brand': 'Testgarn', 'name': 'Testull', 'fibre': '100 % ull', 'ballGrams': 50, 'ballMetres': 100, 'needleMm': '4', 'updatedAt': NOW}],
        'yarnStock': [{'id': 'ys-1', 'yarnId': 'y-1', 'colourCode': '1012', 'colourName': 'Natur', 'color': '#ece4d4', 'lot': '2231', 'grams': 300, 'updatedAt': NOW}],
        'needles': [{'id': 'nd-1', 'kind': 'circular', 'mm': 4, 'cm': 80, 'material': 'bambus', 'count': 1, 'updatedAt': NOW},
                    {'id': 'nd-2', 'kind': 'set', 'name': 'Utskiftbart sett', 'tipsMm': [3.5, 4, 4.5, 5], 'cablesCm': [60, 80, 100], 'updatedAt': NOW}],
        'attachments': attachments,
        'settings': [{'id': 'app', 'lastAtelier': 'perler'}],
    }
    manifest = {'app': 'beadwork', 'kind': 'backup', 'schemaVersion': 6, 'exportedAt': datetime.datetime(2026, 12, 1, 12).isoformat() + 'Z', 'data': data, 'photos': photos, 'pdfsIncluded': True}
    return [('data.json', json.dumps(manifest, ensure_ascii=False).encode())] + files


def write(path, files):
    with zipfile.ZipFile(path, 'w', zipfile.ZIP_STORED) as z:
        for name, data in files: z.writestr(name, data)
    print(f'{path}: {os.path.getsize(path) / 1048576:.1f} MB')


os.makedirs(OUT, exist_ok=True)
write(os.path.join(OUT, 'testkopi.zip'), library())
write(os.path.join(OUT, 'testkopi-stor.zip'), library(extra_photos=300, big_pdfs=5))
