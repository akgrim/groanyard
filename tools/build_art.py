"""Builds game-ready sheets from the generated art in art-src/ (magenta-keyed JPGs).
Run: python3 tools/build_art.py   -> writes public/assets/hd/*.png
Upper bodies are generated art; legs are drawn here so ONLY the legs animate (GTA2 style)."""
import math
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter, ImageEnhance, ImageOps
import numpy as np

ROOT = Path(__file__).resolve().parent.parent
SRC, OUT = ROOT / 'art-src', ROOT / 'public/assets/hd'
OUT.mkdir(parents=True, exist_ok=True)

def key(im):
    a = np.asarray(im.convert('RGB')).astype(np.int32)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    mag = (r > 100) & (b > 80) & (g < 0.5 * np.minimum(r, b)) & (np.abs(r - b) < 120)
    alpha = np.where(mag, 0, 255).astype(np.uint8)
    out = np.dstack([a.astype(np.uint8), alpha])
    img = Image.fromarray(out, 'RGBA')
    # erode 1px to kill magenta fringe, then despill
    al = img.split()[3].filter(ImageFilter.MinFilter(3))
    img.putalpha(al)
    arr = np.asarray(img).astype(np.int32)
    r, g, b = arr[..., 0], arr[..., 1], arr[..., 2]
    spill = (r > g + 40) & (b > g + 40)
    m = np.minimum(r, b)
    lim = g + 30
    arr[..., 0] = np.where(spill, np.minimum(r, lim + (r - m)), r)
    arr[..., 2] = np.where(spill, np.minimum(b, lim), b)
    return Image.fromarray(arr.clip(0, 255).astype(np.uint8), 'RGBA')

def components(img, min_area=4000):
    """Split a keyed sheet into separate objects (left-to-right, then top-to-bottom)."""
    al = np.asarray(img.split()[3]) > 0
    h, w = al.shape
    lab = np.zeros((h, w), np.int32); n = 0; boxes = []
    for y0 in range(0, h, 2):
        for x0 in range(0, w, 2):
            if al[y0, x0] and not lab[y0, x0]:
                n += 1; st = [(y0, x0)]; lab[y0, x0] = n; xs = []; ys = []
                while st:
                    y, x = st.pop(); xs.append(x); ys.append(y)
                    for dy, dx in ((1,0),(-1,0),(0,1),(0,-1),(2,0),(0,2),(-2,0),(0,-2)):
                        yy, xx = y+dy, x+dx
                        if 0 <= yy < h and 0 <= xx < w and al[yy, xx] and not lab[yy, xx]:
                            lab[yy, xx] = n; st.append((yy, xx))
                if len(xs) >= min_area // 4:
                    boxes.append((min(xs), min(ys), max(xs)+1, max(ys)+1, len(xs)))
    # merge overlapping boxes (fingers etc.)
    merged = []
    for b in sorted(boxes, key=lambda b: -b[4]):
        for i, m in enumerate(merged):
            if b[0] < m[2] + 12 and b[2] > m[0] - 12 and b[1] < m[3] + 12 and b[3] > m[1] - 12:
                merged[i] = (min(b[0], m[0]), min(b[1], m[1]), max(b[2], m[2]), max(b[3], m[3]), m[4] + b[4]); break
        else: merged.append(b)
    return [img.crop(b[:4]) for b in merged]

def by_x(imgs_boxes): return imgs_boxes

def split_sheet(path, cols, rows=1):
    img = key(Image.open(SRC / path))
    W, H = img.size
    parts = []
    for r in range(rows):
        for c in range(cols):
            cell = img.crop((c * W // cols, r * H // rows, (c + 1) * W // cols, (r + 1) * H // rows))
            comps = components(cell)
            if comps:
                parts.append(max(comps, key=lambda c: (np.asarray(c.split()[3]) > 0).sum()))
            else:
                bb = cell.getbbox(); parts.append(cell.crop(bb) if bb else cell)
    return parts

def fit(img, maxw, maxh):
    s = min(maxw / img.width, maxh / img.height)
    return img.resize((max(1, int(img.width * s)), max(1, int(img.height * s))), Image.LANCZOS)

def legs(draw, cx, cy, phase, size, pants, boot, spread=0.2, length=0.55, width=0.115, run=1.0):
    """Two legs seen from above, swinging fore/aft along +x (the facing direction)."""
    for side, ph in ((-1, phase), (1, -phase)):
        y = cy + side * size * spread
        dx = ph * size * length * run
        x0, x1 = cx - size * 0.05, cx + dx
        w = size * width
        draw.line([(x0, y), (x1, y)], fill=pants, width=int(w * 2))
        draw.ellipse([x1 - w * 1.25, y - w * 0.95, x1 + w * 1.25, y + w * 0.95], fill=boot)

def frame_body(torso, F, ox, oy, phase=0.0, rot=0.0, dx=0, legs_on=True, pants=(52, 58, 40, 255), boot=(24, 20, 16, 255),
               body_frac=0.62, alpha=1.0, tint=None, run=1.0, legscale=1.0):
    canvas = Image.new('RGBA', (F, F), (0, 0, 0, 0))
    d = ImageDraw.Draw(canvas)
    cx, cy = F * 0.46 + dx, F * 0.5
    t = fit(torso, F * body_frac * 1.25, F * body_frac)
    if legs_on:
        hipx = cx - t.width * 0.45 + t.width * 0.16
        legs(d, hipx, cy, phase, F * 0.62 * legscale, pants, boot, run=run)
    if rot: t = t.rotate(rot, resample=Image.BICUBIC, expand=True)
    if tint is not None:
        a0 = t.split()[3]; t = Image.blend(t, Image.new('RGBA', t.size, tint), 0.35); t.putalpha(a0)
    if alpha < 1:
        a = t.split()[3].point(lambda v: int(v * alpha)); t.putalpha(a)
    canvas.alpha_composite(t, (int(cx - t.width * 0.45), int(cy - t.height / 2)))
    return canvas

def fit_alpha(t): return t.split()[3]

def outline(img, color=(0, 0, 0, 200), r=2):
    al = img.split()[3].filter(ImageFilter.MaxFilter(r * 2 + 1))
    base = Image.new('RGBA', img.size, color); base.putalpha(al.point(lambda v: min(v, color[3])))
    base.alpha_composite(img); return base

def sheet(frames, F):
    s = Image.new('RGBA', (F * len(frames), F), (0, 0, 0, 0))
    for i, fr in enumerate(frames): s.alpha_composite(outline(fr), (i * F, 0))
    return s

def blood_pool(F, k):
    im = Image.new('RGBA', (F, F), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
    r = F * (0.12 + 0.08 * k)
    d.ellipse([F/2 - r*1.4, F/2 - r, F/2 + r*1.2, F/2 + r], fill=(90, 10, 10, 170))
    return im

# ---------------- player ----------------
def build_player():
    torso = key(Image.open(SRC / 'player_torso.jpg')); torso = torso.crop(torso.getbbox())
    F = 128; fr = []
    fr.append(frame_body(torso, F, 0, 0, 0))                                  # idle
    for ph in (0.0, 1.0, 0.0, -1.0): fr.append(frame_body(torso, F, 0, 0, ph))  # walk 1-4: legs only
    fr.append(frame_body(torso, F, 0, 0, 0, dx=-3))                            # shoot (recoil)
    fr.append(frame_body(torso, F, 0, 0, 0, rot=8)); fr.append(frame_body(torso, F, 0, 0, 0, rot=-6))  # reload
    down = frame_body(torso, F, 0, 0, 0.6, rot=70, tint=(60, 0, 0, 255)); fr.append(down)
    sheet(fr, F).save(OUT / 'player.png')

# ---------------- zombies ----------------
ZPANTS = [(60, 56, 48, 255), (58, 44, 30, 255), (40, 52, 70, 255)]
def zombie_frames(torso, F, pants, legs_on=True, body=0.62, crawl=False):
    fr = []
    for ph in (0.0, 0.8, 0.0, -0.8): fr.append(frame_body(torso, F, 0, 0, ph, legs_on=legs_on, pants=pants, body_frac=body, dx=(2 if crawl and ph else 0), legscale=0.9))
    for ph in (0.0, 1.0, 0.0, -1.0): fr.append(frame_body(torso, F, 0, 0, ph, legs_on=legs_on, pants=pants, body_frac=body, dx=2, run=1.3, legscale=0.9))
    fr.append(frame_body(torso, F, 0, 0, 0.2, rot=7, legs_on=legs_on, pants=pants, body_frac=body, dx=3))
    fr.append(frame_body(torso, F, 0, 0, -0.2, rot=-7, legs_on=legs_on, pants=pants, body_frac=body, dx=1))
    fr.append(frame_body(torso, F, 0, 0, 0.3, legs_on=legs_on, pants=pants, body_frac=body * 1.05, dx=7))   # attack lunge
    fr.append(frame_body(torso, F, 0, 0, -0.3, legs_on=legs_on, pants=pants, body_frac=body, dx=2))
    fr.append(frame_body(torso, F, 0, 0, 0, legs_on=legs_on, pants=pants, body_frac=body, dx=-5, tint=(255, 40, 40, 255)))  # hit
    for k in range(3):                                                         # death
        pool = blood_pool(F, k)
        body_im = frame_body(torso, F, 0, 0, 0, rot=25 + 30 * k, legs_on=legs_on, pants=pants, body_frac=body * (1 - 0.06 * k), alpha=1 - 0.2 * k, dx=-4 * k)
        pool.alpha_composite(body_im); fr.append(pool)
    return fr

def build_zombies():
    abc = split_sheet('zombies_abc.jpg', 3)
    for i, (name, t) in enumerate(zip(['zombie_walker', 'zombie_walker_b', 'zombie_walker_c'], abc)):
        sheet(zombie_frames(t, 128, ZPANTS[i]), 128).save(OUT / f'{name}.png')
    brute, crawler = split_sheet('brute_crawler.jpg', 2)
    sheet(zombie_frames(brute, 192, (70, 50, 40, 255), body=0.68), 192).save(OUT / 'zombie_brute.png')
    sheet(zombie_frames(crawler, 128, (0, 0, 0, 0), legs_on=False, body=0.66, crawl=True), 128).save(OUT / 'zombie_crawler.png')
    dog, grem = split_sheet('dog_gremlin.jpg', 2)
    # dog: legs already in the art; animate with a small stretch
    F = 96; fr = []
    for i in range(16):
        k = math.sin(i * math.pi / 2)
        t = fit(dog, F * 0.9, F * 0.6).resize((int(fit(dog, F*0.9, F*0.6).width * (1 + 0.05 * k)), fit(dog, F*0.9, F*0.6).height))
        c = Image.new('RGBA', (F, F), (0, 0, 0, 0))
        if i >= 13: t = t.rotate(30 * (i - 12), expand=True)
        if i == 12: t = Image.blend(t, Image.new('RGBA', t.size, (255, 60, 60, 255)), 0.3)
        c.alpha_composite(t, (int(F / 2 - t.width / 2 + (3 if i in (10,) else 0)), int(F / 2 - t.height / 2)))
        fr.append(c)
    sheet(fr, F).save(OUT / 'zombie_skitter.png')
    sheet(zombie_frames(grem, 128, (0, 0, 0, 0), legs_on=False, body=0.5, crawl=True), 128).save(OUT / 'zombie_gremlin.png')

# ---------------- stations ----------------
def hue_shift(img, deg):
    rgb = img.convert('RGB'); a = img.split()[3]
    hsv = np.asarray(rgb.convert('HSV')).astype(np.int32)
    hsv[..., 0] = (hsv[..., 0] + int(deg / 360 * 255)) % 256
    out = Image.fromarray(hsv.astype(np.uint8), 'HSV').convert('RGB').convert('RGBA'); out.putalpha(a); return out

def square(img, S=160, pad=0.9):
    t = fit(img, S * pad, S * pad); c = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    c.alpha_composite(t, ((S - t.width) // 2, (S - t.height) // 2)); return outline(c, (0, 0, 0, 220), 2)

def build_stations():
    p = split_sheet('stations.jpg', 3, 2)
    pap, red, green, chest, lever, yellow = p
    square(pap).save(OUT / 'station_bench.png')
    square(red).save(OUT / 'perk_jugg.png')
    square(green).save(OUT / 'perk_speedy.png')
    square(yellow).save(OUT / 'perk_tapioca.png')
    square(hue_shift(red, 215)).save(OUT / 'perk_revive.png')
    square(hue_shift(red, 270)).save(OUT / 'station_perk.png')
    square(chest).save(OUT / 'station_crate.png')
    square(lever).save(OUT / 'station_power.png')

def build_menu():
    room = Image.open(SRC / 'menu_room.jpg').convert('RGB'); room.save(OUT / 'menu_room.jpg', quality=86)
    seated, free = split_sheet('mason.jpg', 2)
    fit(seated, 420, 520).save(OUT / 'mason_seated.png')
    fit(free, 300, 520).save(OUT / 'mason_free.png')

def build_floors():
    f = Image.open(SRC / 'floors.jpg').convert('RGB'); W, H = f.size
    for i, n in enumerate(['concrete', 'wood', 'carpet', 'checker']):
        c = f.crop(((i % 2) * W // 2 + 6, (i // 2) * H // 2 + 6, (i % 2 + 1) * W // 2 - 6, (i // 2 + 1) * H // 2 - 6)).resize((256, 256), Image.LANCZOS)
        # make tileable: mirror-blend edges
        a = np.asarray(c).astype(np.float32); m = np.asarray(ImageOps.mirror(c)).astype(np.float32); v = np.asarray(ImageOps.flip(c)).astype(np.float32)
        x = np.linspace(0, 1, 256)[None, :, None]; wx = np.clip(np.minimum(x, 1 - x) * 8, 0, 1)
        y = np.linspace(0, 1, 256)[:, None, None]; wy = np.clip(np.minimum(y, 1 - y) * 8, 0, 1)
        out = a * wx + (a * 0.5 + m * 0.5) * (1 - wx); out = out * wy + (out * 0.5 + v * 0.5) * (1 - wy)
        Image.fromarray(out.clip(0, 255).astype(np.uint8)).save(OUT / f'floor_{n}.jpg', quality=85)

if __name__ == '__main__':
    build_player(); build_zombies(); build_stations(); build_menu(); build_floors()
    for p in sorted(OUT.iterdir()): print(p.name, Image.open(p).size)

def build_menu2():
    Image.open(SRC / 'room_wide.jpg').convert('RGB').save(OUT / 'room_wide.jpg', quality=84)
    tv = key(Image.open(SRC / 'tv.jpg'))
    # restore the frame edges the 1px erosion ate; screen stays transparent
    bb = tv.getbbox(); tv = tv.crop(bb)
    tv = fit(tv, 1000, 800); tv.save(OUT / 'tv.png')
    al = np.asarray(tv.split()[3]) > 0
    h, w = al.shape
    rows = np.where(~al[:, w // 3])[0]; rows = rows[(rows > 10) & (rows < h - 10)]
    cols = np.where(~al[h // 2, :])[0]; cols = cols[(cols > 10) & (cols < w - 10)]
    print('TV screen pct left %.1f top %.1f width %.1f height %.1f' % (cols.min() / w * 100, rows.min() / h * 100, (cols.max() - cols.min()) / w * 100, (rows.max() - rows.min()) / h * 100), tv.size)

if __name__ == '__main__':
    build_menu2()

def build_icons():
    names = ['station_trap', 'station_pad', 'station_tel', 'station_nade', 'station_clay', 'station_sticky', 'station_howie', 'feel_reel']
    for n, im in zip(names, split_sheet('icons.jpg', 4, 2)):
        square(im, 128).save(OUT / f'{n}.png')

if __name__ == '__main__':
    build_icons()

def build_chair():
    c = key(Image.open(SRC / 'chair.jpg')); c = c.crop(c.getbbox()); fit(c, 360, 480).save(OUT / 'chair.png')

if __name__ == '__main__':
    build_chair()
