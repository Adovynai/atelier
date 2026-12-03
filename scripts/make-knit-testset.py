#!/usr/bin/env python3
"""Make a small, realistic test backup for Britas strikkestove (the knitting room).

  python3 scripts/make-knit-testset.py OUTDIR      ->  OUTDIR/strikketest.zip  (≈ 0.5 MB)

Three free patterns that exist online, each with its YouTube video. The pattern texts are short
notes in our own words with our own numbers (as she would type them) – not copies of the originals,
which are linked from each pattern. Two finished projects and one in progress, a diary, and a
yarn and needle library that covers what the projects need. The photos are drawn here (knitted
fabric), no real pictures. Restore it in the app under Innstillingar → «Hent fram tryggleikskopi …»;
it replaces what is on the phone.
"""
import datetime, io, json, math, os, random, sys, zipfile
from PIL import Image, ImageDraw, ImageFilter

OUT = sys.argv[1] if len(sys.argv) > 1 else '.'
ms = lambda y, m, d, hh=20: int(datetime.datetime(y, m, d, hh).timestamp() * 1000)
NOW = ms(2026, 12, 2, 21)
K = {'atelier': 'strikk'}


# ------------------------------------------------------------------ drawn photos

def _tiles(sw=34, rh=28, ss=3):
    """Grey-scale stitch tiles (knit V and purl bump), drawn large and shrunk for soft edges."""
    W, H = sw * ss, rh * ss
    def leg(angle):
        t = Image.new('L', (W, int(H * 1.5)), 0); d = ImageDraw.Draw(t)
        cx, cy, a, b = W * 0.3, H * 0.78, W * 0.24, H * 0.8
        for k in range(8, 0, -1):  # shaded: bright core, darker rim
            d.ellipse([cx - a * k / 8, cy - b * k / 8, cx + a * k / 8, cy + b * k / 8], fill=int(120 + 135 * (1 - k / 8) ** 0.6))
        return t.rotate(angle, center=(cx, cy), resample=Image.BICUBIC)
    l = leg(28)
    knit = Image.new('L', l.size, 0); knit.paste(l, (int(W * 0.04), 0), l)
    r = l.transpose(Image.FLIP_LEFT_RIGHT); knit.paste(r, (-int(W * 0.04), 0), r)
    purl = Image.new('L', (W, int(H * 1.5)), 0); d = ImageDraw.Draw(purl)
    for k in range(8, 0, -1):
        d.ellipse([W * 0.5 - W * 0.48 * k / 8, H * 0.5 - H * 0.36 * k / 8, W * 0.5 + W * 0.48 * k / 8, H * 0.5 + H * 0.36 * k / 8], fill=int(110 + 130 * (1 - k / 8) ** 0.6))
    sz = (sw, int(rh * 1.5))
    return knit.resize(sz, Image.LANCZOS), purl.resize(sz, Image.LANCZOS)


def fabric(colour, kind='stocking', size=(1024, 768), seed=1):
    """Knitted fabric seen close up: stocking stitch, 1×1 rib or garter."""
    rnd = random.Random(seed)
    W, H = size
    sw, rh = 48, 36
    knit, purl = _tiles(sw, rh)
    lum = Image.new('L', size, 95)
    for row in range(-2, H // rh + 2):
        for col in range(-1, W // sw + 2):
            p = (kind == 'garter' and row % 2) or (kind == 'rib' and col % 2)
            tile = purl if p else knit
            x, y = col * sw + rnd.randint(-1, 1), row * rh + rnd.randint(-2, 2)
            if p and kind == 'rib': y += rh // 3
            v = rnd.uniform(0.85, 1.12) * (0.55 if p and kind == 'rib' else 1)
            lum.paste(tile.point(lambda q, v=v: int(min(255, q * v))), (x, y), tile)
    # Gentle light falloff and a little fibre noise.
    grad = Image.radial_gradient('L').resize(size).point(lambda q: 255 - q // 3)
    lum = Image.composite(lum, Image.new('L', size, 0), grad.point(lambda q: 255)).point(lambda q: q)
    lum = Image.blend(lum, Image.effect_noise(size, 30).convert('L'), 0.08)
    lum = Image.eval(lum, lambda q: q) .filter(ImageFilter.GaussianBlur(0.6))
    lo, hi = tuple(int(c * 0.4) for c in colour), tuple(min(255, int(c * 1.08)) for c in colour)
    from PIL import ImageOps
    im = ImageOps.colorize(lum, lo, hi)
    shade = Image.radial_gradient('L').resize(size)
    return Image.composite(im, ImageOps.colorize(lum, tuple(int(c * .32) for c in colour), tuple(int(c * .9) for c in colour)), shade.point(lambda q: 255 - q))


def table_shot(colour, kind, seed, needle=True):
    """The fabric as a piece on a wooden table, slightly rotated, with a needle."""
    W, H = 1024, 768
    rnd = random.Random(seed)
    wood = Image.new('RGB', (W, H), (150, 108, 70))
    d = ImageDraw.Draw(wood)
    for y in range(0, H, 3):
        t = int(18 * math.sin(y / 23 + seed) + rnd.uniform(-8, 8))
        d.line([(0, y), (W, y + rnd.uniform(-2, 2))], fill=(150 + t, 108 + t // 2, 70 + t // 3), width=3)
    piece = fabric(colour, kind, size=(700, 520), seed=seed).rotate(rnd.uniform(-8, 8), expand=True, fillcolor=(0, 0, 0))
    mask = piece.convert('L').point(lambda v: 255 if v > 8 else 0)
    shadow = Image.new('RGB', piece.size, (60, 40, 25))
    wood.paste(shadow, (170, 150), mask.filter(ImageFilter.GaussianBlur(10)))
    wood.paste(piece, (150, 120), mask)
    if needle:
        d = ImageDraw.Draw(wood)
        y = 120 + rnd.randint(-10, 30)
        d.line([(60, y), (W - 40, y + 40)], fill=(70, 50, 35), width=13)
        d.line([(60, y - 3), (W - 40, y + 37)], fill=(205, 170, 120), width=7)
    b = io.BytesIO(); wood.save(b, 'JPEG', quality=78); return b.getvalue()


# ------------------------------------------------------------------ library

yarns = [
    {'id': 'y-paris', 'brand': 'DROPS', 'name': 'Paris', 'fibre': '100 % bomull', 'weightClass': 'worsted', 'ballGrams': 50, 'ballMetres': 75, 'needleMm': '5', 'gauge': '17 m på 10 cm',
     'care': 'Maskinvask 60 °C', 'notes': 'Gode kluter. Blir litt stive etter første vask, mjukare etterpå.', 'updatedAt': ms(2026, 9, 10)},
    {'id': 'y-lima', 'brand': 'DROPS', 'name': 'Lima', 'fibre': '65 % ull, 35 % alpakka', 'weightClass': 'dk', 'ballGrams': 50, 'ballMetres': 100, 'needleMm': '4', 'gauge': '21 m på 10 cm',
     'care': 'Handvask', 'updatedAt': ms(2026, 10, 15)},
    {'id': 'y-nepal', 'brand': 'DROPS', 'name': 'Nepal', 'fibre': '65 % ull, 35 % alpakka', 'weightClass': 'worsted', 'ballGrams': 50, 'ballMetres': 75, 'needleMm': '5', 'gauge': '17 m på 10 cm',
     'care': 'Handvask', 'notes': 'Varm. Strikkar fast med 4 mm til vottar.', 'updatedAt': ms(2026, 11, 20)},
    {'id': 'y-peer', 'brand': 'Sandnes Garn', 'name': 'Peer Gynt', 'fibre': '100 % norsk ull', 'weightClass': 'dk', 'ballGrams': 50, 'ballMetres': 91, 'needleMm': '3,5', 'gauge': '22 m på 10 cm',
     'notes': 'Kjøpt på sal – til ein genser ein gong.', 'updatedAt': ms(2026, 8, 30)},
]
stock = [
    {'id': 'ys-paris-kvit', 'yarnId': 'y-paris', 'colourCode': '16', 'colourName': 'Kvit', 'color': '#f1eee6', 'lot': '2241', 'shop': 'Husfliden', 'grams': 55, 'purchased': '2026-09', 'updatedAt': ms(2026, 10, 2)},
    {'id': 'ys-paris-gron', 'yarnId': 'y-paris', 'colourCode': '41', 'colourName': 'Lys oliven', 'color': '#a8ad7a', 'lot': '5513', 'shop': 'Husfliden', 'grams': 100, 'purchased': '2026-09', 'updatedAt': ms(2026, 9, 10)},
    {'id': 'ys-lima-sennep', 'yarnId': 'y-lima', 'colourCode': '2923', 'colourName': 'Sennep', 'color': '#c79a2e', 'lot': '1187', 'grams': 35, 'purchased': '2026-10', 'notes': 'Rest frå lua.', 'updatedAt': ms(2026, 11, 15)},
    {'id': 'ys-lima-gra', 'yarnId': 'y-lima', 'colourCode': '0517', 'colourName': 'Grå mix', 'color': '#9a9792', 'lot': '0960', 'grams': 100, 'updatedAt': ms(2026, 10, 15)},
    {'id': 'ys-nepal-gra', 'yarnId': 'y-nepal', 'colourCode': '0501', 'colourName': 'Lys grå mix', 'color': '#b9b5ad', 'lot': '3378', 'shop': 'Husfliden', 'grams': 150, 'purchased': '2026-11', 'updatedAt': ms(2026, 11, 20)},
    {'id': 'ys-peer-raud', 'yarnId': 'y-peer', 'colourCode': '4228', 'colourName': 'Raud', 'color': '#a3262a', 'lot': '7712', 'grams': 400, 'purchased': '2026-08', 'updatedAt': ms(2026, 8, 30)},
]
needles = [
    {'id': 'nd-rund4-40', 'kind': 'circular', 'mm': 4, 'cm': 40, 'material': 'bambus', 'count': 1, 'updatedAt': ms(2026, 10, 18)},
    {'id': 'nd-strompe4', 'kind': 'dpn', 'mm': 4, 'cm': 20, 'material': 'bjørk', 'count': 1, 'updatedAt': ms(2026, 10, 18)},
    {'id': 'nd-strompe35', 'kind': 'dpn', 'mm': 3.5, 'cm': 20, 'material': 'metall', 'count': 1, 'updatedAt': ms(2026, 11, 20)},
    {'id': 'nd-rund45-80', 'kind': 'circular', 'mm': 4.5, 'cm': 80, 'material': 'metall', 'count': 1, 'notes': 'Brukar ho til kluter fram og tilbake.', 'updatedAt': ms(2026, 9, 10)},
    {'id': 'nd-sett', 'kind': 'set', 'name': 'Utskiftbart sett (arva)', 'tipsMm': [3.5, 4, 4.5, 5, 5.5, 6], 'cablesCm': [60, 80, 100], 'updatedAt': ms(2026, 8, 1)},
]

# ------------------------------------------------------------------ patterns (our own short notes)

klut = {'id': 'k-klut', **K, 'kind': 'knit', 'name': 'Diagonal kjøkkenklut', 'designer': 'Staci Perry (Very Pink Knits)', 'category': 'heim',
        'source': 'Gamal, tradisjonell oppskrift – gratis med video', 'url': 'https://verypink.com/2011/06/14/learn-to-knit-a-dishcloth/',
        'video': 'https://www.youtube.com/watch?v=F6t1upQeNAE', 'photoId': 'ph-klut2',
        'sizes': [], 'gauge': 'Ikkje viktig', 'sizePick': 0,
        'yarns': [{'id': 'y', 'label': 'Bomull', 'yarnName': 'DROPS Paris', 'yarnId': 'y-paris', 'unit': 'g', 'amounts': [35]}],
        'needles': [{'id': 'n1', 'label': 'Pinne', 'mm': 4.5}],
        'measures': [{'id': 'm', 'label': 'Storleik', 'values': ['ca. 23 × 23 cm']}],
        'sections': [
            {'id': 'auk', 'name': 'Auke', 'text': 'Legg opp 4 m. Strikk 1 pinne rett.\nKvar pinne: 2 r, kast, rett ut pinnen.\nHald fram til det er 44 m på pinnen.'},
            {'id': 'fell', 'name': 'Felle', 'text': 'Kvar pinne: 1 r, 2 r saman, kast, 2 r saman, rett ut pinnen.\nHald fram til det er 4 m att. Fell av og fest trådane.'}],
        'notes': 'Kortversjon i eigne ord. Originalen med video er gratis på lenka.', 'updatedAt': ms(2026, 9, 12)}

lue = {'id': 'k-lue', **K, 'kind': 'knit', 'name': 'Klassisk ribbelue', 'designer': 'Sheep and Stitch', 'category': 'lue',
       'source': 'Gratis mønster med video', 'url': 'https://sheepandstitch.com/pattern/how-to-knit-a-classic-ribbed-hat-free-pattern-and-video/',
       'video': 'https://www.youtube.com/watch?v=b8A0bhqt7J8', 'photoId': 'ph-lue2',
       'sizes': ['Barn', 'Vaksen'], 'gauge': '35 m × 31 omg i 1 r, 1 vr på p 4 = 10 × 10 cm', 'sizePick': 1,
       'yarns': [{'id': 'y', 'label': 'Garn', 'yarnName': 'DROPS Lima', 'yarnId': 'y-lima', 'unit': 'g', 'amounts': [70, 100]}],
       'needles': [{'id': 'n1', 'label': 'Rundpinne', 'mm': 4, 'cm': 40}, {'id': 'n2', 'label': 'Strømpepinnar', 'mm': 4}],
       'measures': [{'id': 'm1', 'label': 'Vidde (ustrekt)', 'values': ['25 cm', '30 cm']}, {'id': 'm2', 'label': 'Lengd før felling', 'values': ['15 cm', '20 cm']}],
       'sections': [
           {'id': 'bol', 'name': 'Bol', 'text': 'Legg opp 88 (104) m med elastisk oppleggskant på rundpinne 4 mm. Strikk saman til ring.\nStrikk 1 r, 1 vr til lua måler 15 (20) cm.'},
           {'id': 'fell', 'name': 'Felling', 'text': 'Set 8 markørar jamt fordelt.\nFell 2 m ved kvar markør på fellingsomgangane, med 3 omg vrangbord mellom.\nByt til strømpepinnar når det blir trongt. Fell 4 (5) gonger, til slutt til 8 m.'},
           {'id': 'slutt', 'name': 'Avslutning', 'text': 'Trekk tråden gjennom dei siste maskene. Fest trådane. Bryt opp kanten 5 cm.'}],
       'notes': 'Eigne tal rekna frå strikkefastleiken. Sjå originalen for fellingane – i kommentarane står det at ein av fellingsomgangane er feil på nettsida, bruk PDF-en eller videoen.',
       'updatedAt': ms(2026, 10, 18)}

vottar = {'id': 'k-vottar', **K, 'kind': 'knit', 'name': 'Vintervottar', 'designer': 'Veronika Stoncus', 'category': 'votter',
          'source': 'Gratis på Ravelry, video på latvisk', 'url': 'https://www.ravelry.com/patterns/library/winter-mittens-10',
          'video': 'https://youtu.be/3RaiLIw4tjs', 'sizes': [], 'gauge': '20 m × 28 omg glattstrikk på p 4 = 10 × 10 cm', 'sizePick': 0,
          'yarns': [{'id': 'y', 'label': 'Garn', 'yarnName': 'DROPS Nepal', 'yarnId': 'y-nepal', 'unit': 'g', 'amounts': [100]}],
          'needles': [{'id': 'n1', 'label': 'Strømpepinnar (vrangbord)', 'mm': 3.5}, {'id': 'n2', 'label': 'Strømpepinnar', 'mm': 4}],
          'measures': [{'id': 'm1', 'label': 'Handomkrins', 'values': ['17–20 cm']}, {'id': 'm2', 'label': 'Lengd', 'values': ['22–23 cm']}],
          'sections': [
              {'id': 'bord', 'name': 'Vrangbord', 'text': 'Legg opp 40 m på strømpepinnar 3,5 mm. Strikk 2 r, 2 vr i 7 cm.'},
              {'id': 'hand', 'name': 'Hand og tommelkile', 'text': 'Byt til 4 mm og glattstrikk.\nTommelkile: auk 2 m kvar 3. omg til kilen har 13 m.\nSet kilemaskene på ein tråd og strikk vidare til votten måler 17 cm frå vrangborden.'},
              {'id': 'topp', 'name': 'Felling på toppen', 'text': 'Fell 4 m på kvar 2. omg til det er 8 m att. Trekk tråden gjennom.'},
              {'id': 'tommel', 'name': 'Tommel', 'text': 'Ta opp maskene frå tråden pluss 3 m. Strikk 5 cm, fell 2 m saman rundt.'}],
          'notes': 'Eigne notat etter videoen. Strikk to like.', 'updatedAt': ms(2026, 11, 21)}

snap = lambda p: {k: p[k] for k in ('sizes', 'gauge', 'yarns', 'needles', 'measures', 'sections')} | {'recipeName': p['name']}
projects = [
    {'id': 'p-kluter', **K, 'kind': 'knit', 'name': 'Kluter til kjøkkenet', 'status': 'done', 'recipeId': 'k-klut', 'sizeIndex': 0, 'sizeLabel': '',
     'snapshot': snap(klut), 'done': ['auk', 'fell'], 'current': None, 'rows': {'auk': 40, 'fell': 40}, 'counters': [{'id': 'c1', 'name': 'Kluter', 'max': 0, 'follow': False, 'value': 3}],
     'reminders': [], 'colours': {'y': 'ys-paris-kvit'}, 'notes': 'Tre kvite. Den grøne venta til jul.', 'createdAt': ms(2026, 9, 12), 'finishedAt': ms(2026, 10, 2), 'updatedAt': ms(2026, 10, 2)},
    {'id': 'p-lue', **K, 'kind': 'knit', 'name': 'Ribbelue i sennep', 'status': 'done', 'recipeId': 'k-lue', 'sizeIndex': 1, 'sizeLabel': 'Vaksen',
     'snapshot': snap(lue), 'done': ['bol', 'fell', 'slutt'], 'current': None, 'rows': {'bol': 62, 'fell': 19},
     'counters': [{'id': 'c1', 'name': 'Fellingar', 'max': 5, 'follow': False, 'value': 5}],
     'reminders': [{'id': 'r1', 'sectionId': 'fell', 'text': 'Fellingsomgang', 'every': 4, 'from': 1}],
     'colours': {'y': 'ys-lima-sennep'}, 'notes': 'Brukte 65 g. Kunne vore 2 cm kortare.', 'createdAt': ms(2026, 10, 18), 'finishedAt': ms(2026, 11, 15), 'updatedAt': ms(2026, 11, 15)},
    {'id': 'p-vottar', **K, 'kind': 'knit', 'name': 'Vottar til hytta', 'status': 'active', 'recipeId': 'k-vottar', 'sizeIndex': 0, 'sizeLabel': '',
     'snapshot': snap(vottar), 'done': ['bord'], 'current': 'hand', 'rows': {'bord': 20, 'hand': 14},
     'counters': [{'id': 'c1', 'name': 'Votte', 'max': 2, 'follow': False, 'value': 1}, {'id': 'c2', 'name': 'Tommelkile-auk', 'max': 3, 'follow': True, 'value': 2}],
     'reminders': [{'id': 'r1', 'sectionId': 'hand', 'text': 'Auk 2 m i tommelkilen', 'every': 3, 'from': 3}],
     'colours': {'y': 'ys-nepal-gra'}, 'notes': '', 'createdAt': ms(2026, 11, 22), 'finishedAt': None, 'updatedAt': ms(2026, 12, 1)},
]

# ------------------------------------------------------------------ diary, photos, the rest

shots = {  # id: (colour, kind, seed)
    'ph-klut1': ((241, 238, 230), 'garter', 3), 'ph-klut2': ((236, 233, 224), 'garter', 4),
    'ph-lue1': ((199, 154, 46), 'rib', 5), 'ph-lue2': ((199, 154, 46), 'rib', 6),
    'ph-vott1': ((185, 181, 173), 'rib', 7), 'ph-vott2': ((185, 181, 173), 'stocking', 8),
}
journal = [
    {'id': 'j-k1', 'date': '2026-09-14', 'title': 'Første kluten', 'text': 'Prøvde den gamle klutoppskrifta. Kasta tok litt tid å få til, men videoen hjelpte. Litt laus i starten.', 'photoIds': ['ph-klut1'], 'projectId': 'p-kluter'},
    {'id': 'j-k2', 'date': '2026-10-02', 'title': 'Tre kluter', 'text': 'Ferdig med tre kvite. 44 m er ein god storleik. Den grøne får vente.', 'photoIds': ['ph-klut2'], 'projectId': 'p-kluter'},
    {'id': 'j-k3', 'date': '2026-10-19', 'title': 'Byrja på lua', 'text': 'Lima i sennep. Elastisk oppleggskant – måtte prøve tre gonger. Rundpinnen på 40 cm er akkurat stor nok.', 'photoIds': ['ph-lue1'], 'projectId': 'p-lue'},
    {'id': 'j-k4', 'date': '2026-11-08', 'title': 'Fellingane', 'text': 'Sjekk PDF-en før fellinga, ikkje berre nettsida. Byta til strømpepinnar etter andre fellingsomgang.', 'photoIds': [], 'projectId': 'p-lue'},
    {'id': 'j-k5', 'date': '2026-11-15', 'title': 'Lua er ferdig', 'text': 'Blokka lett. Passar fint, sjølv om ho kunne vore litt kortare. 35 g sennep att.', 'photoIds': ['ph-lue2'], 'projectId': 'p-lue'},
    {'id': 'j-k6', 'date': '2026-11-24', 'title': 'Vottar: vrangborden', 'text': 'Nepal på 3,5 mm til vrangborden. Videoen er på latvisk, men det går fint å følgje hendene.', 'photoIds': ['ph-vott1'], 'projectId': 'p-vottar'},
    {'id': 'j-k7', 'date': '2026-12-01', 'title': 'Tommelkilen', 'text': 'Halvvegs i kilen på første votten. Teljaren for aukane er gull.', 'photoIds': ['ph-vott2'], 'projectId': 'p-vottar'},
]
for j in journal:
    j.update(K); y, m, d = map(int, j['date'].split('-')); j['updatedAt'] = ms(y, m, d, 21)

data = {
    'recipes': [klut, lue, vottar], 'projects': projects, 'journal': journal, 'beads': [], 'supplies': [],
    'yarns': yarns, 'yarnStock': stock, 'needles': needles,
    'notes': [{'id': 'n-lue', **K, 'recipeId': 'k-lue', 'componentId': '', 'text': 'Neste gong: 18 cm før fellinga i vaksenstorleik.', 'updatedAt': ms(2026, 11, 15)}],
    'inspiration': [{'id': 'i-genser', **K, 'title': 'Raud genser i Peer Gynt', 'note': 'Til hausten? Garnet ligg klart.', 'url': 'https://www.sandnesgarn.no/',
                     'createdAt': ms(2026, 11, 2), 'updatedAt': ms(2026, 11, 2)}],
    'shopping': [{'id': 'sh-1', **K, 'text': 'Maskemarkørar', 'done': False, 'createdAt': ms(2026, 11, 25), 'kind': 'other'},
                 {'id': 'sh-2', **K, 'text': 'Strømpepinnar 3 mm', 'done': True, 'createdAt': ms(2026, 11, 20), 'doneAt': ms(2026, 11, 21), 'kind': 'needle'}],
    'settings': [{'id': 'app', 'lastAtelier': 'strikk', 'firstUse': ms(2026, 9, 10)}],
}
files, photos = [], []
for pid, (c, kind, seed) in shots.items():
    name = f'bilder/{pid}.jpg'; files.append((name, table_shot(c, kind, seed))); photos.append({'id': pid, 'file': name, 'type': 'image/jpeg', 'createdAt': NOW})
manifest = {'app': 'beadwork', 'kind': 'backup', 'schemaVersion': 7, 'exportedAt': datetime.datetime.fromtimestamp(NOW / 1000, datetime.timezone.utc).isoformat().replace('+00:00', 'Z'),
            'data': data, 'photos': photos, 'pdfsIncluded': True}
os.makedirs(OUT, exist_ok=True)
path = os.path.join(OUT, 'strikketest.zip')
with zipfile.ZipFile(path, 'w', zipfile.ZIP_STORED) as z:
    z.writestr('data.json', json.dumps(manifest, ensure_ascii=False))
    for n, b in files: z.writestr(n, b)
print(f'{path}: {os.path.getsize(path) / 1024:.0f} kB')
