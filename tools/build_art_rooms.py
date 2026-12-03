"""Room restyle art: tileable textures (art-src/textures9.jpg) and top-down prop sprites
(art-src/props_*.jpg, magenta keyed). Run: python3 tools/build_art_rooms.py"""
import json
from pathlib import Path
import numpy as np
from PIL import Image, ImageOps
from build_art import key, split_sheet, fit, OUT, SRC, ROOT

TEX = ['wall_brick', 'lobby_carpet', 'aisle_carpet', 'stage_boards', 'herringbone', 'cobble', 'deco_marble', 'interro_concrete', 'diamond_plate']

def tileable(c, n=256):
    c = c.resize((n, n), Image.LANCZOS)
    a = np.asarray(c).astype(np.float32); m = np.asarray(ImageOps.mirror(c)).astype(np.float32); v = np.asarray(ImageOps.flip(c)).astype(np.float32)
    x = np.linspace(0, 1, n)[None, :, None]; wx = np.clip(np.minimum(x, 1 - x) * 8, 0, 1)
    y = np.linspace(0, 1, n)[:, None, None]; wy = np.clip(np.minimum(y, 1 - y) * 8, 0, 1)
    out = a * wx + (a * 0.5 + m * 0.5) * (1 - wx); out = out * wy + (out * 0.5 + v * 0.5) * (1 - wy)
    return Image.fromarray(out.clip(0, 255).astype(np.uint8))

def build_textures():
    f = Image.open(SRC / 'textures9.jpg').convert('RGB'); W, H = f.size
    for i, n in enumerate(TEX):
        cx, cy = i % 3, i // 3
        x0, y0, x1, y1 = cx * W // 3 + 20, cy * H // 3 + 20, (cx + 1) * W // 3 - 20, (cy + 1) * H // 3 - 20
        if n == 'wall_brick': y0 += 40; y1 -= 40   # drop the grey cap bands
        tileable(f.crop((x0, y0, x1, y1))).save(OUT / f'tex_{n}.jpg', quality=86)

PROPS = {
    'props_theater.jpg': ['seats', 'ticket_booth', 'stanchion', 'vanity', 'costume_rack', 'mannequin', 'projector', 'reel_cans'],
    'props_general.jpg': ['table', 'chair', 'cabinet', 'counter', 'crate_wood', 'barrel', 'piano', 'lamp'],
    'props_more.jpg': ['couch', 'bookcase', 'desk', 'dining_table', 'palm', 'easel', 'rug', 'side_table'],
}
ALIAS = {'shelf': 'bookcase', 'carpet': 'rug', 'strap_chair': 'chair'}

def build_props():
    names = []
    for sheet, ids in PROPS.items():
        for n, im in zip(ids, split_sheet(sheet, 4, 2)):
            fit(im, 256, 256).save(OUT / f'prop_{n}.png'); names.append(n)
    m = json.loads((ROOT / 'public/assets/manifest.json').read_text())
    for n in names: m['images']['prop:' + n] = f'hd/prop_{n}.png'
    for a, b in ALIAS.items(): m['images']['prop:' + a] = f'hd/prop_{b}.png'
    (ROOT / 'public/assets/manifest.json').write_text(json.dumps(m, indent=2) + '\n')
    return names

if __name__ == '__main__':
    build_textures(); print(build_props())

def clean_palm():
    p = OUT / 'prop_palm.png'; a = np.asarray(Image.open(p).convert('RGBA')).astype(int)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    a[..., 3] = np.where((r > g + 15) & (b > g + 15) & (b > 60), 0, a[..., 3])
    Image.fromarray(a.astype(np.uint8)).save(p)

if __name__ == '__main__':
    clean_palm()
