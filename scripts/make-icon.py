#!/usr/bin/env python3
# Usage: python3 scripts/make-icon.py docs/design/app-icon-1024.png docs/design/app-icon-framed-1024.png 0.065
# Then the PNG sizes in app/icons are made from the framed file (see docs/decisions.md, «Ikon»).
# Gold-framed app icon for iOS: a wide gold band (follows the iOS superellipse), a dark hairline,
# the art inside. The whole square is gold outside the art, so wherever iOS's mask cuts, it cuts gold.
import sys, numpy as np
from PIL import Image, ImageFilter, ImageDraw
SRC, OUT, FRAME = sys.argv[1], sys.argv[2], float(sys.argv[3])  # FRAME = band width as a fraction of the side
S = 1024; SS = 4; N = 5.0

def squircle(size, inset):
    # anti-aliased superellipse mask of (size - 2*inset) centred in size
    n = size * SS
    a = (size - 2 * inset) * SS / 2
    y, x = np.mgrid[0:n, 0:n] + 0.5
    c = n / 2
    v = np.abs((x - c) / a) ** N + np.abs((y - c) / a) ** N
    m = (v <= 1).astype(np.uint8) * 255
    return Image.fromarray(m).resize((size, size), Image.LANCZOS)

# metallic gold: diagonal light-to-dark with a soft sheen
y, x = np.mgrid[0:S, 0:S] / S
t = (x * 0.55 + y * 0.45)
sheen = np.exp(-((x - 0.28) ** 2 + (y - 0.18) ** 2) / 0.06)
base_light, base_dark = np.array([240, 214, 148]), np.array([168, 128, 62])
gold = base_light * (1 - t[..., None]) + base_dark * t[..., None] + sheen[..., None] * 28
gold = Image.fromarray(np.clip(gold, 0, 255).astype(np.uint8))

band = int(round(S * FRAME))
art = Image.open(SRC).convert('RGB')
inner = S - 2 * band
art = art.resize((inner, inner), Image.LANCZOS)
icon = gold.copy()
# dark hairline + slight inner shadow at the edge of the art
line = squircle(S, band - max(3, S // 300))
icon.paste(Image.new('RGB', (S, S), (70, 52, 24)), (0, 0), line)
icon.paste(art, (band, band), squircle(S, band).crop((band, band, band + inner, band + inner)))
shadow = squircle(S, band).filter(ImageFilter.GaussianBlur(S / 120))
inv = Image.eval(shadow, lambda v: 255 - v)
edge = Image.composite(Image.new('RGB', (S, S), (0, 0, 0)), icon, Image.eval(inv, lambda v: v // 3))
icon = Image.composite(edge, icon, squircle(S, band))
icon.save(OUT)
