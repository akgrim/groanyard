#!/usr/bin/env python3
"""Procedural Starter Pack: texture atlases, JSON index, and placeholder sprites.
Simple, readable, consistent palette. No logos or copied assets."""
from __future__ import annotations
import json, math, os, random
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter, ImageFont, ImageChops

ROOT = Path('/workspace/groanyard-web')
PACK = ROOT / 'public' / 'starter-pack'
ASSETS = ROOT / 'public' / 'assets' / 'starter'
PACK.mkdir(parents=True, exist_ok=True)
ASSETS.mkdir(parents=True, exist_ok=True)

T = 64  # tile size

def clamp(v): return 0 if v < 0 else 255 if v > 255 else int(v)

def rgb(c):
    if isinstance(c, tuple): return c[:3]
    n = int(c.lstrip('#'), 16)
    return ((n >> 16) & 255, (n >> 8) & 255, n & 255)

def mix(a, b, t):
    a, b = rgb(a), rgb(b)
    return tuple(int(a[i] + (b[i] - a[i]) * t) for i in range(3))

def shade(c, k):
    a = rgb(c)
    if k >= 0:
        return tuple(clamp(a[i] + (255 - a[i]) * k) for i in range(3))
    return tuple(clamp(a[i] * (1 + k)) for i in range(3))

def new(w, h, c=(0, 0, 0, 255)):
    if len(c) == 3: c = c + (255,)
    return Image.new('RGBA', (w, h), c)

def noise(im, amt=14, seed=1, alpha=False):
    rnd = random.Random(seed)
    px = im.load(); w, h = im.size
    for y in range(h):
        for x in range(w):
            p = px[x, y]
            k = rnd.randint(-amt, amt)
            px[x, y] = (clamp(p[0] + k), clamp(p[1] + k), clamp(p[2] + k), p[3] if not alpha else p[3])
    return im

def grain(im, amt=10, seed=1):
    return noise(im, amt, seed)

def fill(im, c):
    ImageDraw.Draw(im).rectangle([0, 0, im.size[0], im.size[1]], fill=rgb(c) + (255,))

def plank(im, base, gap=8, vert=False, seed=2):
    fill(im, base); w, h = im.size; d = ImageDraw.Draw(im); rnd = random.Random(seed)
    dark = shade(base, -0.25); light = shade(base, 0.18)
    if vert:
        x = 0
        while x < w:
            ww = gap + rnd.randint(-1, 2)
            d.rectangle([x, 0, x, h], fill=dark)
            d.line([x + 1, 0, x + 1, h], fill=light)
            x += ww
    else:
        y = 0
        while y < h:
            hh = gap + rnd.randint(-1, 2)
            d.rectangle([0, y, w, y], fill=dark)
            d.line([0, y + 1, w, y + 1], fill=light)
            y += hh
    grain(im, 11, seed)

def checker(im, a, b, s=16):
    d = ImageDraw.Draw(im); w, h = im.size
    for y in range(0, h, s):
        for x in range(0, w, s):
            d.rectangle([x, y, x + s - 1, y + s - 1], fill=rgb(a if (x // s + y // s) % 2 == 0 else b))
    grain(im, 8, 3)

def dots(im, c, n=40, r=2, seed=4):
    rnd = random.Random(seed); d = ImageDraw.Draw(im); w, h = im.size
    col = rgb(c)
    for i in range(n):
        x, y = rnd.randint(0, w - 1), rnd.randint(0, h - 1)
        d.ellipse([x - r, y - r, x + r, y + r], fill=col + (180,))

def veins(im, c, n=8, seed=5):
    rnd = random.Random(seed); d = ImageDraw.Draw(im); w, h = im.size
    col = rgb(c)
    for i in range(n):
        pts = []
        x, y = rnd.randint(0, w), rnd.randint(0, h)
        for k in range(12):
            pts.append((x, y))
            x += rnd.randint(-8, 8); y += rnd.randint(-8, 8)
        if len(pts) > 1: d.line(pts, fill=col + (120,), width=1)

def bricks(im, base, mortar, bw=18, bh=10, seed=6):
    fill(im, mortar); d = ImageDraw.Draw(im); w, h = im.size; rnd = random.Random(seed)
    row = 0; y = 0
    while y < h:
        off = (bw // 2) if row % 2 else 0
        x = -off
        while x < w:
            col = shade(base, rnd.uniform(-0.08, 0.08))
            d.rectangle([x + 1, y + 1, x + bw - 2, y + bh - 2], fill=col)
            x += bw
        y += bh; row += 1
    grain(im, 9, seed)

def metal(im, base, seed=7):
    fill(im, base); d = ImageDraw.Draw(im); w, h = im.size
    for i in range(0, h, 4):
        d.line([0, i, w, i], fill=shade(base, 0.08 if i % 8 == 0 else -0.06))
    # rivets
    for y in (8, h - 9):
        for x in range(8, w, 16):
            d.ellipse([x - 2, y - 2, x + 2, y + 2], fill=shade(base, 0.25), outline=shade(base, -0.3))
    grain(im, 10, seed)

def carpet(im, base, seed=8):
    fill(im, base); w, h = im.size; px = im.load(); rnd = random.Random(seed)
    for y in range(h):
        for x in range(w):
            k = 8 if (x + y) % 3 == 0 else -6
            p = px[x, y]
            px[x, y] = (clamp(p[0] + k + rnd.randint(-4, 4)), clamp(p[1] + k + rnd.randint(-4, 4)), clamp(p[2] + k), 255)
    d = ImageDraw.Draw(im)
    d.rectangle([2, 2, w - 3, h - 3], outline=shade(base, -0.25))

def grass(im, seed=9):
    fill(im, '#2a4a28'); d = ImageDraw.Draw(im); rnd = random.Random(seed); w, h = im.size
    for i in range(220):
        x, y = rnd.randint(0, w - 1), rnd.randint(0, h - 1)
        col = shade('#3d6a32', rnd.uniform(-0.2, 0.35))
        d.line([x, y, x + rnd.randint(-1, 1), y - rnd.randint(3, 8)], fill=col, width=1)
    grain(im, 8, seed)

def dirt(im, seed=10):
    fill(im, '#4a3a28'); veins(im, '#2e2418', 10, seed); dots(im, '#6a5a40', 50, 2, seed + 1); grain(im, 16, seed)

def concrete(im, seed=11):
    fill(im, '#6a6a66'); veins(im, '#555550', 7, seed); dots(im, '#8a8a84', 30, 1, seed); grain(im, 12, seed)

def tile_grout(im, base, grout, s=16, seed=12):
    fill(im, grout); d = ImageDraw.Draw(im); w, h = im.size; rnd = random.Random(seed)
    for y in range(0, h, s):
        for x in range(0, w, s):
            col = shade(base, rnd.uniform(-0.05, 0.05))
            d.rectangle([x + 1, y + 1, x + s - 2, y + s - 2], fill=col)
    grain(im, 7, seed)

def blood(im, seed=13, heavy=False):
    im = im.convert('RGBA')
    d = ImageDraw.Draw(im); rnd = random.Random(seed); w, h = im.size
    n = 18 if heavy else 8
    for i in range(n):
        x, y = rnd.randint(0, w), rnd.randint(0, h)
        r = rnd.randint(4, 16 if heavy else 9)
        col = (120 + rnd.randint(0, 40), 10, 12, rnd.randint(80, 180))
        d.ellipse([x - r, y - r, x + r, y + r], fill=col)
        if rnd.random() < 0.5:
            d.line([x, y, x + rnd.randint(-10, 10), y + rnd.randint(6, 18)], fill=col, width=rnd.randint(1, 3))
    return im

def cracks(im, seed=14):
    d = ImageDraw.Draw(im); rnd = random.Random(seed); w, h = im.size
    for i in range(5):
        x, y = rnd.randint(0, w), rnd.randint(0, h)
        pts = [(x, y)]
        for k in range(8):
            x += rnd.randint(-7, 7); y += rnd.randint(-7, 7); pts.append((x, y))
        d.line(pts, fill=(20, 20, 20, 140), width=1)
    return im

# -------- build floor / wall / detail sheets --------
floor_specs = [
    ('oak', 'Oak boards', lambda im: plank(im, '#8a6238', 9, False, 1)),
    ('pine', 'Pine boards', lambda im: plank(im, '#b08950', 8, False, 2)),
    ('walnut', 'Walnut boards', lambda im: plank(im, '#5a3a22', 10, False, 3)),
    ('plank_vert', 'Vertical planks', lambda im: plank(im, '#7a5a34', 8, True, 4)),
    ('dirty_wood', 'Dirty wood', lambda im: (plank(im, '#6a4e30', 9, False, 5), blood(im, 15), cracks(im, 16))),
    ('parquet', 'Parquet', lambda im: checker(im, '#8a6238', '#6e4c2c', 16)),
    ('tile_white', 'White tile', lambda im: tile_grout(im, '#d8d4cc', '#9a968e', 16, 20)),
    ('tile_check', 'Checker tile', lambda im: checker(im, '#e8e4dc', '#2a2a2a', 16)),
    ('tile_blue', 'Blue tile', lambda im: tile_grout(im, '#4a6a8a', '#2a3a4a', 16, 21)),
    ('tile_green', 'Green tile', lambda im: tile_grout(im, '#4a6a4a', '#2a3a2a', 16, 22)),
    ('concrete', 'Concrete', lambda im: concrete(im, 30)),
    ('concrete_crack', 'Cracked concrete', lambda im: (concrete(im, 31), cracks(im, 32))),
    ('stone', 'Stone slab', lambda im: (fill(im, '#6a655c'), veins(im, '#4a453c', 9, 33), grain(im, 14, 33))),
    ('dirt', 'Dirt', lambda im: dirt(im, 40)),
    ('dirt_dark', 'Dark dirt', lambda im: (dirt(im, 41), ImageDraw.Draw(im).rectangle([0,0,63,63], fill=None))),
    ('grass', 'Grass', lambda im: grass(im, 50)),
    ('grass_worn', 'Worn grass', lambda im: (grass(im, 51), dirt(im.crop((16,16,48,48)).resize((64,64))) if False else None)),
    ('moss', 'Moss', lambda im: (grass(im, 52), dots(im, '#2a5a28', 40, 3, 53))),
    ('carpet_red', 'Red carpet', lambda im: carpet(im, '#7a2430', 60)),
    ('carpet_blue', 'Blue carpet', lambda im: carpet(im, '#24345a', 61)),
    ('carpet_gold', 'Gold carpet', lambda im: carpet(im, '#8a6a28', 62)),
    ('carpet_worn', 'Worn carpet', lambda im: (carpet(im, '#5a3a38', 63), blood(im, 64), cracks(im, 65))),
    ('metal', 'Metal plate', lambda im: metal(im, '#6a7074', 70)),
    ('metal_rust', 'Rusty metal', lambda im: (metal(im, '#6a5040', 71), dots(im, '#8a3a18', 40, 3, 72))),
    ('grate', 'Floor grate', lambda im: checker(im, '#2a2a2c', '#5a5a5e', 8)),
    ('linoleum', 'Linoleum', lambda im: (fill(im, '#8a8a6e'), veins(im, '#7a7a5e', 4, 80), grain(im, 8, 80))),
    ('blood_floor', 'Bloody floor', lambda im: (plank(im, '#5a3a28', 9, False, 81), blood(im, 82, True))),
    ('stage', 'Stage boards', lambda im: plank(im, '#3a2a1c', 11, False, 83)),
    ('asphalt', 'Asphalt', lambda im: (fill(im, '#2a2a2c'), dots(im, '#3a3a3c', 80, 1, 84), grain(im, 14, 84))),
    ('sand', 'Sand', lambda im: (fill(im, '#c2a878'), dots(im, '#a89060', 60, 1, 85), grain(im, 16, 85))),
    ('marble', 'Marble', lambda im: (fill(im, '#d0ccc4'), veins(im, '#9a968e', 12, 86), grain(im, 6, 86))),
    ('hex_tile', 'Hex tile', lambda im: tile_grout(im, '#5a5a58', '#2a2a28', 21, 87)),
]

# fix grass_worn / dirt_dark to be real
def grass_worn(im):
    grass(im, 51)
    d = ImageDraw.Draw(im)
    rnd = random.Random(51)
    for i in range(30):
        x, y = rnd.randint(0, 63), rnd.randint(0, 63)
        d.ellipse([x - 4, y - 3, x + 4, y + 3], fill=shade('#4a3a28', rnd.uniform(-0.1, 0.1)))
    grain(im, 10, 51)

def dirt_dark(im):
    dirt(im, 41)
    # darken
    px = im.load()
    for y in range(64):
        for x in range(64):
            p = px[x, y]
            px[x, y] = (p[0] * 3 // 4, p[1] * 3 // 4, p[2] * 3 // 4, 255)

floor_specs = [(k, n, fn) for k, n, fn in floor_specs if k not in ('grass_worn', 'dirt_dark')]
floor_specs[14:14] = []  # no-op keep list, we replace by name below
# rebuild clean list with functions only
floor_list = []
for item in [
    ('oak', 'Oak boards', lambda im: plank(im, '#8a6238', 9, False, 1)),
    ('pine', 'Pine boards', lambda im: plank(im, '#b08950', 8, False, 2)),
    ('walnut', 'Walnut boards', lambda im: plank(im, '#5a3a22', 10, False, 3)),
    ('plank_vert', 'Vertical planks', lambda im: plank(im, '#7a5a34', 8, True, 4)),
    ('dirty_wood', 'Dirty wood', lambda im: (plank(im, '#6a4e30', 9, False, 5), blood(im, 15), cracks(im, 16))),
    ('parquet', 'Parquet', lambda im: checker(im, '#8a6238', '#6e4c2c', 16)),
    ('tile_white', 'White tile', lambda im: tile_grout(im, '#d8d4cc', '#9a968e', 16, 20)),
    ('tile_check', 'Checker tile', lambda im: checker(im, '#e8e4dc', '#2a2a2a', 16)),
    ('tile_blue', 'Blue tile', lambda im: tile_grout(im, '#4a6a8a', '#2a3a4a', 16, 21)),
    ('tile_green', 'Green tile', lambda im: tile_grout(im, '#4a6a4a', '#2a3a2a', 16, 22)),
    ('concrete', 'Concrete', lambda im: concrete(im, 30)),
    ('concrete_crack', 'Cracked concrete', lambda im: (concrete(im, 31), cracks(im, 32))),
    ('stone', 'Stone slab', lambda im: (fill(im, '#6a655c'), veins(im, '#4a453c', 9, 33), grain(im, 14, 33))),
    ('dirt', 'Dirt', lambda im: dirt(im, 40)),
    ('dirt_dark', 'Dark dirt', dirt_dark),
    ('grass', 'Grass', lambda im: grass(im, 50)),
    ('grass_worn', 'Worn grass', grass_worn),
    ('moss', 'Moss', lambda im: (grass(im, 52), dots(im, '#2a5a28', 40, 3, 53))),
    ('carpet_red', 'Red carpet', lambda im: carpet(im, '#7a2430', 60)),
    ('carpet_blue', 'Blue carpet', lambda im: carpet(im, '#24345a', 61)),
    ('carpet_gold', 'Gold carpet', lambda im: carpet(im, '#8a6a28', 62)),
    ('carpet_worn', 'Worn carpet', lambda im: (carpet(im, '#5a3a38', 63), blood(im, 64), cracks(im, 65))),
    ('metal', 'Metal plate', lambda im: metal(im, '#6a7074', 70)),
    ('metal_rust', 'Rusty metal', lambda im: (metal(im, '#6a5040', 71), dots(im, '#8a3a18', 40, 3, 72))),
    ('grate', 'Floor grate', lambda im: checker(im, '#2a2a2c', '#5a5a5e', 8)),
    ('linoleum', 'Linoleum', lambda im: (fill(im, '#8a8a6e'), veins(im, '#7a7a5e', 4, 80), grain(im, 8, 80))),
    ('blood_floor', 'Bloody floor', lambda im: (plank(im, '#5a3a28', 9, False, 81), blood(im, 82, True))),
    ('stage', 'Stage boards', lambda im: plank(im, '#3a2a1c', 11, False, 83)),
    ('asphalt', 'Asphalt', lambda im: (fill(im, '#2a2a2c'), dots(im, '#3a3a3c', 80, 1, 84), grain(im, 14, 84))),
    ('sand', 'Sand', lambda im: (fill(im, '#c2a878'), dots(im, '#a89060', 60, 1, 85), grain(im, 16, 85))),
    ('marble', 'Marble', lambda im: (fill(im, '#d0ccc4'), veins(im, '#9a968e', 12, 86), grain(im, 6, 86))),
    ('hex_tile', 'Hex tile', lambda im: tile_grout(im, '#5a5a58', '#2a2a28', 21, 87)),
]:
    floor_list.append(item)

wall_list = [
    ('brick_red', 'Red brick', lambda im: bricks(im, '#8a3a2a', '#c8c0b4', 18, 10, 1)),
    ('brick_brown', 'Brown brick', lambda im: bricks(im, '#6a3a22', '#b0a898', 18, 10, 2)),
    ('brick_dark', 'Dark brick', lambda im: bricks(im, '#3a2a28', '#6a5a50', 18, 10, 3)),
    ('plaster', 'Plaster', lambda im: (fill(im, '#c8c2b4'), veins(im, '#b0aa9c', 6, 10), grain(im, 10, 10))),
    ('plaster_peel', 'Peeling plaster', lambda im: (fill(im, '#c8c2b4'), veins(im, '#b0aa9c', 6, 11), cracks(im, 12), dots(im, '#8a7a60', 20, 4, 13), grain(im, 10, 11))),
    ('wallpaper_red', 'Red wallpaper', lambda im: (fill(im, '#6a2430'), dots(im, '#8a3a40', 50, 2, 20), grain(im, 6, 20))),
    ('wallpaper_green', 'Green wallpaper', lambda im: (fill(im, '#2a4a32'), dots(im, '#3a6a42', 50, 2, 21), grain(im, 6, 21))),
    ('wallpaper_gold', 'Gold wallpaper', lambda im: (fill(im, '#6a5a28'), dots(im, '#8a7a38', 40, 2, 22), grain(im, 6, 22))),
    ('concrete_wall', 'Concrete wall', lambda im: concrete(im, 30)),
    ('metal_wall', 'Metal wall', lambda im: metal(im, '#5a6064', 31)),
    ('wood_panel', 'Wood panel', lambda im: plank(im, '#5a3a22', 16, True, 32)),
    ('bath_tile', 'Bathroom tile', lambda im: tile_grout(im, '#d0e0e0', '#809090', 16, 33)),
    ('theater_gold', 'Theater gold', lambda im: (fill(im, '#6a5020'), veins(im, '#8a7030', 8, 34), grain(im, 8, 34))),
    ('painted_blue', 'Blue paint', lambda im: (fill(im, '#3a4a6a'), grain(im, 9, 35))),
    ('painted_grey', 'Grey paint', lambda im: (fill(im, '#6a6a68'), grain(im, 9, 36))),
    ('prison', 'Cinder block', lambda im: bricks(im, '#7a7a76', '#5a5a56', 28, 14, 37)),
    ('ivy', 'Ivy wall', lambda im: (bricks(im, '#8a3a2a', '#c8c0b4', 18, 10, 38), dots(im, '#2a5a28', 80, 2, 39))),
    ('blood_wall', 'Bloody wall', lambda im: (fill(im, '#c8c2b4'), blood(im, 40, True), cracks(im, 41))),
    ('stripe_warn', 'Warning stripe', lambda im: checker(im, '#d8c020', '#1a1a1a', 12)),
    ('crate_wood', 'Crate wood', lambda im: plank(im, '#8a6a38', 12, False, 42)),
    ('stage_curtain', 'Curtain', lambda im: (fill(im, '#6a1020'), plank(im, '#6a1020', 6, True, 43) if False else None) or [ImageDraw.Draw(im).line([x,0,x,63], fill=shade('#6a1020', 0.15 if x%8<4 else -0.15)) for x in range(0,64,2)] or True),
    ('trim_gold', 'Gold trim', lambda im: (fill(im, '#c8a838'), veins(im, '#8a7018', 5, 44), grain(im, 6, 44))),
    ('vent', 'Vent plate', lambda im: metal(im, '#4a4a4c', 45)),
    ('window_frame', 'Window frame', lambda im: (fill(im, '#3a2a1c'), ImageDraw.Draw(im).rectangle([8,8,55,55], fill='#87a0aa'), ImageDraw.Draw(im).rectangle([8,8,55,55], outline='#2a1a10', width=3))),
]

# fix curtain
def curtain(im):
    fill(im, '#6a1020')
    d = ImageDraw.Draw(im)
    for x in range(0, 64, 2):
        d.line([x, 0, x, 63], fill=shade('#6a1020', 0.18 if (x // 6) % 2 == 0 else -0.18))
    grain(im, 7, 43)

wall_list = [(k, n, (curtain if k == 'stage_curtain' else fn)) for k, n, fn in wall_list]

detail_list = [
    ('blood_splatter', 'Blood splatter', lambda im: (fill(im, (0, 0, 0, 0)), blood(im, 1, True))),
    ('blood_hand', 'Blood smear', lambda im: (fill(im, (0, 0, 0, 0)), blood(im, 2, False))),
    ('cracks', 'Cracks', lambda im: (fill(im, (0, 0, 0, 0)), cracks(im, 3))),
    ('scuff', 'Scuff marks', lambda im: (fill(im, (0, 0, 0, 0)), veins(im, '#2a2a2a', 10, 4))),
    ('mold', 'Mold', lambda im: (fill(im, (0, 0, 0, 0)), dots(im, '#3a5a28', 70, 3, 5))),
    ('bullet_holes', 'Bullet holes', lambda im: bullet_holes(im)),
    ('poster_blank', 'Torn poster', lambda im: poster(im)),
    ('warning', 'Warning sign', lambda im: warning(im)),
    ('graffiti_x', 'X mark', lambda im: mark_x(im)),
    ('vent_cover', 'Vent cover', lambda im: vent_cover(im)),
    ('pipe', 'Pipe', lambda im: pipe(im)),
    ('stain', 'Stain', lambda im: stain(im)),
    ('rubble', 'Rubble', lambda im: rubble(im)),
    ('chalk_arrow', 'Chalk arrow', lambda im: chalk_arrow(im)),
    ('footprints', 'Footprints', lambda im: footprints(im)),
    ('oil', 'Oil stain', lambda im: oil(im)),
]

def bullet_holes(im):
    fill(im, (0,0,0,0)); d=ImageDraw.Draw(im); rnd=random.Random(6)
    for i in range(7):
        x,y=rnd.randint(8,56),rnd.randint(8,56); r=rnd.randint(2,4)
        d.ellipse([x-r,y-r,x+r,y+r], fill=(20,20,20,220))
        d.ellipse([x-r+1,y-r+1,x+r-2,y+r-2], fill=(40,40,40,200))

def poster(im):
    fill(im, (0,0,0,0)); d=ImageDraw.Draw(im)
    d.polygon([(8,6),(54,8),(52,58),(10,56)], fill=(200,196,180,230), outline=(40,30,20,255))
    d.rectangle([16,16,46,28], fill=(80,30,30,200))
    d.line([(12,8),(14,54)], fill=(40,30,20,200), width=1)

def warning(im):
    fill(im, (0,0,0,0)); d=ImageDraw.Draw(im)
    d.polygon([(32,6),(58,54),(6,54)], fill=(220,180,20,255), outline=(20,20,20,255))
    d.rectangle([30,20,34,36], fill=(20,20,20,255))
    d.ellipse([30,40,34,44], fill=(20,20,20,255))

def mark_x(im):
    fill(im, (0,0,0,0)); d=ImageDraw.Draw(im)
    d.line([(10,10),(54,54)], fill=(40,10,10,200), width=4)
    d.line([(54,10),(10,54)], fill=(40,10,10,200), width=4)

def vent_cover(im):
    fill(im, (0,0,0,0)); d=ImageDraw.Draw(im)
    d.rectangle([8,12,56,52], fill=(60,60,64,255), outline=(20,20,20,255), width=2)
    for y in range(18, 50, 6):
        d.rectangle([14,y,50,y+3], fill=(20,20,24,255))

def pipe(im):
    fill(im, (0,0,0,0)); d=ImageDraw.Draw(im)
    d.rectangle([20,0,44,63], fill=(90,90,80,255), outline=(40,40,36,255))
    d.line([24,0,24,63], fill=(140,140,120,180))
    d.rectangle([18,20,46,28], fill=(70,70,64,255))

def stain(im):
    fill(im, (0,0,0,0)); d=ImageDraw.Draw(im); rnd=random.Random(9)
    for i in range(8):
        x,y=rnd.randint(10,54),rnd.randint(10,54); r=rnd.randint(6,14)
        d.ellipse([x-r,y-r,x+r,y+r], fill=(40,50,30,100))

def rubble(im):
    fill(im, (0,0,0,0)); d=ImageDraw.Draw(im); rnd=random.Random(10)
    for i in range(14):
        x,y=rnd.randint(4,56),rnd.randint(20,60)
        d.polygon([(x,y),(x+rnd.randint(4,12),y+rnd.randint(-2,2)),(x+rnd.randint(2,8),y+rnd.randint(4,10))], fill=shade('#6a655c', rnd.uniform(-0.2,0.1))+(255,))

def chalk_arrow(im):
    fill(im, (0,0,0,0)); d=ImageDraw.Draw(im)
    d.line([(32,52),(32,14)], fill=(230,230,220,230), width=3)
    d.polygon([(32,8),(22,22),(42,22)], fill=(230,230,220,230))

def footprints(im):
    fill(im, (0,0,0,0)); d=ImageDraw.Draw(im)
    d.ellipse([18,10,30,28], fill=(40,30,20,140))
    d.ellipse([34,30,46,48], fill=(40,30,20,140))

def oil(im):
    fill(im, (0,0,0,0)); d=ImageDraw.Draw(im)
    d.ellipse([12,16,52,50], fill=(20,20,18,160))
    d.ellipse([20,22,44,44], fill=(40,40,30,100))

def sheet(items, cols, name):
    rows = math.ceil(len(items) / cols)
    im = new(cols * T, rows * T, (0, 0, 0, 0))
    tiles = []
    for i, (key, title, fn) in enumerate(items):
        cx, cy = i % cols, i // cols
        tile = new(T, T, (0, 0, 0, 0))
        fn(tile)
        if tile.mode != 'RGBA': tile = tile.convert('RGBA')
        im.paste(tile, (cx * T, cy * T), tile)
        tiles.append({'key': key, 'name': title, 'sheet': name, 'sx': cx * T, 'sy': cy * T, 'sw': T, 'sh': T, 'group': name})
    path = PACK / f'{name}.png'
    im.save(path, 'PNG')
    print('wrote', path, im.size, 'tiles', len(tiles))
    return tiles

# -------- sprites / props --------
def save(im, name, dest=ASSETS):
    path = dest / f'{name}.png'
    im.save(path, 'PNG')
    return path

def body_sheet(name, frames, size, draw_fn, scale_note=0.5):
    im = new(size * frames, size, (0,0,0,0))
    for i in range(frames):
        fr = new(size, size, (0,0,0,0))
        draw_fn(fr, i, frames)
        im.paste(fr, (i * size, 0), fr)
    save(im, name)
    return {'file': f'starter/{name}.png', 'frameWidth': size, 'frameHeight': size, 'scale': scale_note}

def circle(d, xy, r, fill, outline=None, w=2):
    x, y = xy
    d.ellipse([x-r, y-r, x+r, y+r], fill=fill, outline=outline, width=w if outline else 0)

def draw_player(im, i, n):
    """Top-down person facing east: head, shoulders, swinging arms and legs. No baked gun."""
    d = ImageDraw.Draw(im); s = im.size[0]
    down = i == 8
    walk = 1 <= i <= 4
    shoot = i == 5
    reload = i in (6, 7)
    ph = {1: 0, 2: 1, 3: 0, 4: -1}.get(i, 0)
    bob = 1 if walk and i in (2, 4) else 0
    cx, cy = s//2 - 2, s//2 + bob
    skin, skinl = (224, 176, 137, 255), (90, 58, 40, 255)
    shirt, shirtl = (61, 124, 174, 255), (29, 59, 80, 255)
    pants, boot, hair = (42, 58, 74, 255), (26, 20, 16, 255), (43, 28, 20, 255)
    def limb(x0,y0,x1,y1,w,col):
        d.line([(x0,y0),(x1,y1)], fill=col, width=w)
        d.ellipse([x1-w//3,y1-w//3,x1+w//3,y1+w//3], fill=col)
    if down:
        limb(cx-10, cy+2, cx-18, cy+10, 6, pants)
        limb(cx+2, cy+4, cx+14, cy+10, 6, pants)
        d.ellipse([cx-11, cy-6, cx+11, cy+8], fill=shirt, outline=shirtl, width=2)
        limb(cx-8, cy-2, cx-16, cy-8, 4, skin)
        limb(cx+8, cy, cx+16, cy-6, 4, skin)
        circle(d, (cx+2, cy-6), 7, skin, skinl, 2)
        d.ellipse([cx-5, cy-12, cx+9, cy-6], fill=hair)
        return
    # legs
    hipx, hipy = cx-6, cy+2
    limb(hipx, hipy, hipx-7, hipy+9, 6, pants); circle(d, (hipx-7, hipy+10), 3, boot)
    limb(hipx, hipy, hipx-7, hipy-9, 6, pants); circle(d, (hipx-7, hipy-10), 3, boot)
    # torso / shoulders
    d.ellipse([cx-11, cy-9, cx+11, cy+9], fill=shirt, outline=shirtl, width=2)
    # arms
    larm, rarm, lf, rf = -ph*8, ph*8, -2, -2
    if shoot: larm, rarm, lf, rf = 3, -3, 11, 13
    if reload:
        tug = 1 if i==7 else 0.4
        larm, rarm, lf, rf = 4, -10*tug, 6, -4-4*tug
    limb(cx+2, cy-9, cx+2+lf, cy-9+larm, 4, skin)
    limb(cx+2, cy+9, cx+2+rf, cy+9+rarm, 4, skin)
    # head (east)
    hx, hy = cx+10, cy-1
    circle(d, (hx, hy), 7, skin, skinl, 2)
    d.ellipse([hx-6, hy-8, hx+6, hy-2], fill=hair)
    d.ellipse([hx+2, hy-3, hx+5, hy], fill=(26,20,16,255))
    d.ellipse([hx+2, hy+1, hx+5, hy+4], fill=(26,20,16,255))

def draw_zombie(im, i, n, col=(90, 140, 70), line=(30, 50, 20), r=18):
    d = ImageDraw.Draw(im); s = im.size[0]; bob = (i % 2) * 2
    cx, cy = s//2, s//2 + bob
    circle(d, (cx, cy), r, col+(255,), line+(255,), 2)
    # arms
    d.line([cx+r-2, cy, cx+r+10, cy-4 + (i%3-1)*2], fill=col+(255,), width=4)
    d.ellipse([cx+6, cy-7, cx+12, cy-1], fill=(20, 20, 20, 255))  # eye
    d.arc([cx+4, cy+2, cx+14, cy+12], 200, 20, fill=(40, 10, 10, 255), width=2)

def draw_dog(im, i, n):
    d = ImageDraw.Draw(im); s = im.size[0]; cx, cy = s//2 + (i%2), s//2
    # body oval, facing east
    d.ellipse([cx-14, cy-8, cx+14, cy+10], fill=(40, 30, 32, 255), outline=(20, 12, 12, 255))
    d.ellipse([cx+8, cy-10, cx+22, cy+4], fill=(40, 30, 32, 255), outline=(20, 12, 12, 255))  # head
    d.polygon([(cx+20, cy-2), (cx+28, cy+2), (cx+20, cy+4)], fill=(30, 20, 20, 255))  # snout
    d.ellipse([cx+16, cy-7, cx+19, cy-4], fill=(200, 40, 40, 255))  # eye
    # legs
    for lx in (cx-8, cx-2, cx+4, cx+8):
        d.rectangle([lx, cy+6, lx+3, cy+14 + (i%2)], fill=(30, 22, 22, 255))
    # ear
    d.polygon([(cx+10, cy-10), (cx+16, cy-16), (cx+16, cy-8)], fill=(30, 20, 22, 255))

def draw_brute(im, i, n):
    draw_zombie(im, i, n, col=(110, 90, 150), line=(40, 30, 60), r=26)

def icon(w, h, fn):
    im = new(w, h, (0,0,0,0)); fn(im); return im

def station_box(im, fillc, accent, letter=None, label=None):
    d = ImageDraw.Draw(im); w, h = im.size
    d.rounded_rectangle([4, 6, w-5, h-5], 6, fill=fillc, outline=(20,20,20,255), width=2)
    d.rectangle([8, 10, w-9, 22], fill=accent)
    if letter:
        # crude block letter
        d.text((w//2, h//2+6), letter, fill=(255,255,240,255), anchor='mm')

def make_stations():
    items = {}
    # wall buy chalk outline
    im = new(64, 64, (0,0,0,0)); d=ImageDraw.Draw(im)
    d.rounded_rectangle([8, 10, 56, 54], 4, outline=(220, 220, 200, 230), width=2)
    d.line([(16,36),(48,36)], fill=(220,220,200,200), width=2)  # gun silhouette
    d.rectangle([18, 32, 44, 38], outline=(220,220,200,200))
    d.rectangle([40, 30, 52, 34], fill=(220,220,200,200))
    items['station_gun'] = im

    # perk machines 4 colors
    colors = {
        'perk_jugg': ((140, 20, 30), (200, 40, 50), 'J'),
        'perk_speedy': ((20, 90, 50), (40, 180, 80), 'S'),
        'perk_tapioca': ((30, 50, 140), (60, 100, 220), 'D'),
        'perk_revive': ((30, 110, 150), (80, 200, 220), 'Q'),
    }
    for k,(base,acc,let) in colors.items():
        im = new(64, 80, (0,0,0,0)); d=ImageDraw.Draw(im)
        d.rounded_rectangle([10, 8, 54, 74], 6, fill=base+(255,), outline=(20,20,20,255), width=2)
        d.rectangle([16, 14, 48, 30], fill=acc+(255,))
        d.ellipse([24, 36, 40, 54], fill=acc+(255,), outline=(255,255,240,200))
        d.rectangle([22, 58, 42, 66], fill=(30,30,30,255))  # drip tray
        items[k] = im
    # generic perk
    items['station_perk'] = items['perk_jugg'].copy()

    # power switch
    im = new(64, 64, (0,0,0,0)); d=ImageDraw.Draw(im)
    d.rounded_rectangle([14, 8, 50, 56], 4, fill=(40, 50, 70, 255), outline=(20,20,20,255), width=2)
    d.rectangle([22, 16, 42, 28], fill=(200, 180, 40, 255))
    d.rectangle([28, 26, 36, 48], fill=(180, 180, 190, 255), outline=(20,20,20,255))
    d.ellipse([26, 18, 38, 30], fill=(255, 220, 60, 255))
    items['station_power'] = im

    # pack-a-lunch
    im = new(80, 80, (0,0,0,0)); d=ImageDraw.Draw(im)
    d.rounded_rectangle([10, 8, 70, 74], 8, fill=(80, 50, 120, 255), outline=(20,20,20,255), width=2)
    d.rectangle([18, 16, 62, 32], fill=(180, 140, 220, 255))
    d.polygon([(40, 36), (24, 56), (56, 56)], fill=(255, 220, 80, 255), outline=(20,20,20,255))
    d.rectangle([28, 58, 52, 66], fill=(30,20,40,255))
    items['station_bench'] = im

    # mystery box
    im = new(80, 64, (0,0,0,0)); d=ImageDraw.Draw(im)
    d.rounded_rectangle([8, 18, 72, 58], 4, fill=(90, 60, 28, 255), outline=(30, 18, 8, 255), width=2)
    d.rectangle([8, 18, 72, 30], fill=(120, 80, 36, 255))
    d.line([(40,18),(40,58)], fill=(200, 160, 60, 255), width=3)
    d.ellipse([32, 8, 48, 24], fill=(200, 160, 60, 255), outline=(30,18,8,255))
    items['station_crate'] = im

    # teddy
    im = new(48, 48, (0,0,0,0)); d=ImageDraw.Draw(im)
    d.ellipse([14, 16, 34, 40], fill=(160, 100, 50, 255))  # body
    d.ellipse([14, 4, 34, 24], fill=(160, 100, 50, 255))  # head
    d.ellipse([10, 2, 20, 12], fill=(140, 80, 40, 255))
    d.ellipse([28, 2, 38, 12], fill=(140, 80, 40, 255))
    d.ellipse([18, 10, 22, 14], fill=(20,20,20,255))
    d.ellipse([26, 10, 30, 14], fill=(20,20,20,255))
    d.ellipse([22, 16, 26, 19], fill=(80,40,20,255))
    items['teddy'] = im

    # doors
    im = new(48, 64, (0,0,0,0)); d=ImageDraw.Draw(im)
    d.rectangle([6, 4, 42, 60], fill=(80, 50, 28, 255), outline=(20,10,8,255), width=2)
    d.rectangle([10, 8, 38, 30], fill=(50, 30, 16, 255))
    d.rectangle([10, 34, 38, 54], fill=(50, 30, 16, 255))
    d.ellipse([32, 30, 38, 36], fill=(200, 180, 40, 255))
    items['door_closed'] = im
    im = new(48, 64, (0,0,0,0)); d=ImageDraw.Draw(im)
    d.rectangle([20, 4, 44, 60], fill=(80, 50, 28, 255), outline=(20,10,8,255), width=2)
    d.rectangle([6, 4, 18, 60], fill=(30, 20, 14, 255))
    items['door_open'] = im
    # debris
    im = new(64, 48, (0,0,0,0)); d=ImageDraw.Draw(im)
    for i, box in enumerate([(4,20,28,44),(20,10,50,40),(40,22,62,46)]):
        d.rectangle(box, fill=shade('#6a5a3a', (i-1)*0.1)+(255,), outline=(20,15,8,255))
    items['debris'] = im

    # window + boards
    im = new(64, 64, (0,0,0,0)); d=ImageDraw.Draw(im)
    d.rectangle([8, 8, 56, 56], fill=(20, 24, 28, 255), outline=(80, 60, 30, 255), width=4)
    d.line([(32,8),(32,56)], fill=(80,60,30,255), width=3)
    d.line([(8,32),(56,32)], fill=(80,60,30,255), width=3)
    items['window_empty'] = im
    im = items['window_empty'].copy(); d=ImageDraw.Draw(im)
    for y in (14, 24, 34, 44):
        d.rectangle([10, y, 54, y+6], fill=(120, 90, 50, 255), outline=(40, 28, 12, 255))
    items['window_board'] = im

    # power-ups
    def drop(color, glyph):
        im = new(48, 48, (0,0,0,0)); d=ImageDraw.Draw(im)
        d.polygon([(24,4),(44,24),(24,44),(4,24)], fill=color+(255,), outline=(20,20,20,255))
        glyph(d)
        return im
    def ammo(d):
        d.rectangle([18,16,22,32], fill=(20,20,20,255)); d.rectangle([26,16,30,32], fill=(20,20,20,255))
    def dbl(d):
        d.text((24,24), 'x2', fill=(20,40,20,255), anchor='mm')
    def nuke(d):
        d.ellipse([16,16,32,32], fill=(20,20,20,255)); d.line([(24,16),(24,10)], fill=(20,20,20,255), width=2)
    def insta(d):
        d.polygon([(24,12),(30,24),(24,22),(18,24)], fill=(20,20,40,255))
        d.polygon([(24,36),(18,24),(24,26),(30,24)], fill=(20,20,40,255))
    def carp(d):
        d.rectangle([14,22,34,28], fill=(40,20,10,255)); d.rectangle([22,14,26,34], fill=(40,20,10,255))
    items['drop_fullclip'] = drop((255, 216, 74), ammo)
    items['drop_twicenice'] = drop((95, 224, 138), dbl)
    items['drop_bigboom'] = drop((255, 106, 61), nuke)
    items['drop_onetap'] = drop((143, 183, 255), insta)
    items['drop_boardblitz'] = drop((217, 160, 102), carp)

    # fx
    im = new(32, 32, (0,0,0,0)); d=ImageDraw.Draw(im)
    d.polygon([(4,16),(22,10),(28,16),(22,22)], fill=(255, 220, 80, 200))
    items['fx_muzzle'] = im
    im = new(24, 24, (0,0,0,0)); d=ImageDraw.Draw(im)
    d.line([(4,4),(20,20)], fill=(255,240,180,200), width=2)
    d.line([(20,4),(4,20)], fill=(255,240,180,200), width=2)
    items['fx_spark'] = im
    im = new(32, 32, (0,0,0,0)); d=ImageDraw.Draw(im)
    d.ellipse([6,6,26,26], fill=(80, 140, 50, 160))
    items['fx_goo'] = im
    return items


def make_blood_sheets():
    # spray droplets
    spray = new(16*8, 16, (0,0,0,0)); ds = ImageDraw.Draw(spray)
    for i in range(8):
        x0=i*16
        ds.ellipse([x0+4, 4, x0+12, 14], fill=(140-i*8, 16, 16, 200-i*10))
        ds.ellipse([x0+8, 2, x0+13, 8], fill=(90, 8, 8, 180))
    save(spray, 'fx_blood')
    save(spray, 'fx_blood', PACK)
    # floor decals
    dec = new(32*6, 32, (0,0,0,0)); dd = ImageDraw.Draw(dec)
    for i in range(6):
        x0=i*32
        dd.ellipse([x0+2, 6, x0+30, 26], fill=(90, 10, 10, 140-i*10))
        dd.ellipse([x0+8, 10, x0+20, 22], fill=(60, 6, 6, 120))
    save(dec, 'fx_blood_decal')
    save(dec, 'fx_blood_decal', PACK)
    return ['fx_blood', 'fx_blood_decal']

def make_prop_sheet():
    # 32 tiles at 64px, left to right, matches PROP_DEFS tile order
    names = ['table','chair','couch','bed','desk','shelf','bookcase','cabinet','counter','piano',
             'crate_wood','barrel','sandbag','car','wreck','fence','lamp','tree','bush','rock','fridge',
             'carpet','rug','blood_pool','debris','papers','puddle','glass','crack','grime','dirt_patch']
    cols = 8
    rows = (len(names)+cols-1)//cols
    im = new(cols*64, rows*64, (0,0,0,0)); d=ImageDraw.Draw(im)
    pal = {
        'table':(107,79,51),'chair':(90,63,42),'couch':(74,58,90),'bed':(90,74,58),'desk':(92,64,48),
        'shelf':(74,56,40),'bookcase':(58,42,28),'cabinet':(74,64,48),'counter':(106,90,72),'piano':(26,20,16),
        'crate_wood':(122,90,50),'barrel':(90,64,48),'sandbag':(122,106,64),'car':(58,74,90),'wreck':(74,58,48),
        'fence':(106,90,64),'lamp':(200,176,96),'tree':(42,90,40),'bush':(58,106,48),'rock':(106,106,96),'fridge':(200,200,192),
        'carpet':(106,32,48),'rug':(74,48,64),'blood_pool':(90,16,16),'debris':(90,80,64),'papers':(232,224,200),
        'puddle':(58,80,96),'glass':(192,208,216),'crack':(42,42,40),'grime':(58,56,40),'dirt_patch':(74,58,40)
    }
    for i,name in enumerate(names):
        x,y = (i%cols)*64, (i//cols)*64
        col = pal[name]+(255,)
        if name in ('carpet','rug','blood_pool','debris','papers','puddle','glass','crack','grime','dirt_patch'):
            d.ellipse([x+6,y+12,x+58,y+52], fill=col)
        elif name=='barrel':
            d.ellipse([x+16,y+12,x+48,y+52], fill=col, outline=(20,20,20,255), width=2)
        elif name=='lamp':
            d.ellipse([x+22,y+16,x+42,y+48], fill=col, outline=(40,30,10,255), width=2)
        else:
            d.rounded_rectangle([x+8,y+14,x+56,y+50], 4, fill=col, outline=(20,20,20,255), width=2)
    save(im, 'props')
    save(im, 'props', PACK)
    return names

def make_meteor():
    im = new(48, 48, (0,0,0,0)); d=ImageDraw.Draw(im)
    d.polygon([(10,28),(18,12),(34,10),(42,22),(36,38),(16,40)], fill=(90,80,50,255), outline=(40,30,16,255))
    d.ellipse([18,16,30,28], fill=(180,230,90,230))
    d.ellipse([22,20,28,26], fill=(240,255,180,255))
    save(im, 'egg_meteor')
    save(im, 'egg_meteor', PACK)

def main():
    # fix a couple of floor lambdas that return tuples — they still mutate `im`, fine
    floor_tiles = sheet(floor_list, 8, 'floors')
    wall_tiles = sheet(wall_list, 8, 'walls')
    detail_tiles = sheet(detail_list, 8, 'details')

    # spritesheets
    sprites = {
        'player': body_sheet('player', 9, 64, draw_player, 0.7),
        'zombie_walker': body_sheet('zombie_walker', 8, 64, lambda im,i,n: draw_zombie(im,i,n), 0.7),
        'zombie_brute': body_sheet('zombie_brute', 8, 96, draw_brute, 0.7),
        'zombie_skitter': body_sheet('zombie_skitter', 6, 48, draw_dog, 0.85),
    }
    # fix anim frame lists in manifest later

    props = make_stations()
    for k, im in props.items():
        save(im, k)
        # also in pack folder for the library preview
        save(im, k, PACK)
    make_blood_sheets(); make_prop_sheet(); make_meteor()

    index = {
        'pack': 'Starter Pack',
        'readme': 'Procedurally generated placeholder art. Consistent, simple, readable. No logos or copied assets.',
        'tileSize': T,
        'sheets': {
            'floors': 'starter-pack/floors.png',
            'walls': 'starter-pack/walls.png',
            'details': 'starter-pack/details.png'
        },
        'tiles': floor_tiles + wall_tiles + detail_tiles,
        'sprites': {k: f'starter-pack/{k}.png' for k in props}
    }
    (PACK / 'index.json').write_text(json.dumps(index, indent=2) + '\n')
    print('index tiles', len(index['tiles']))

    # update assets manifest
    man_path = ROOT / 'public' / 'assets' / 'manifest.json'
    man = json.loads(man_path.read_text())
    man['version'] = man.get('version', 1) + 1
    man['sprites']['player']['file'] = 'starter/player.png'
    man['sprites']['player']['frameWidth'] = 64
    man['sprites']['player']['frameHeight'] = 64
    man['sprites']['player']['scale'] = 0.7
    man['sprites']['zombie_walker']['file'] = 'starter/zombie_walker.png'
    man['sprites']['zombie_walker']['scale'] = 0.7
    man['sprites']['zombie_brute']['file'] = 'starter/zombie_brute.png'
    man['sprites']['zombie_brute']['scale'] = 0.7
    man['sprites']['zombie_skitter']['file'] = 'starter/zombie_skitter.png'
    man['sprites']['zombie_skitter']['scale'] = 0.85
    for k in man['images']:
        if k.startswith('_'): continue
        if k in props or k in ('station_gun','station_perk','station_power','station_bench','station_crate','door_closed','window_board',
            'drop_fullclip','drop_twicenice','drop_bigboom','drop_onetap','drop_boardblitz','fx_muzzle','fx_spark','fx_goo','fx_blood','fx_blood_decal','egg_meteor'):
            man['images'][k] = f'starter/{k}.png'

    if 'fx_blood' not in man.get('sprites', {}):
        man.setdefault('sprites', {})
        man['sprites']['fx_blood'] = {'file': 'starter/fx_blood.png', 'frameWidth': 16, 'frameHeight': 16, 'scale': 1}
        man['sprites']['fx_blood_decal'] = {'file': 'starter/fx_blood_decal.png', 'frameWidth': 32, 'frameHeight': 32, 'scale': 1}
        man['sprites']['props'] = {'file': 'starter/props.png', 'frameWidth': 64, 'frameHeight': 64, 'scale': 1}
    man.setdefault('images', {})
    man['images']['egg_meteor'] = 'starter/egg_meteor.png'
    # fx_blood* stay in sprites only (same key cannot also be an image)
    man_path.write_text(json.dumps(man, indent=2) + '\n')
    print('updated manifest', man['version'])

if __name__ == '__main__':
    main()
