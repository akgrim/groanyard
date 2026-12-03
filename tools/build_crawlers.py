"""Gas Gremlin (skinny, gaunt, all fours, glowing gas sacs) and the legless explosion crawler (torso dragging itself).
Run: python3 tools/build_crawlers.py  -> writes public/assets/hd/zombie_gremlin.png and zombie_crawler.png (16 frames of 128 px, facing right).
Frames: 0-3 walk/crawl, 4-7 run, 8-9 tear, 10-11 attack, 12 hit, 13-15 death. The crawler keeps the existing hand-made torso art
(art-src/crawler_base_sheet.png, frame 0) and animates it; the gremlin is drawn here from scratch."""
import math
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter, ImageChops
ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'public' / 'assets' / 'hd'
F, SS = 128, 4

def outline(img, color=(0, 0, 0, 210), r=2):
    al = img.split()[3].filter(ImageFilter.MaxFilter(r * 2 + 1))
    base = Image.new('RGBA', img.size, color); base.putalpha(al.point(lambda v: min(v, color[3])))
    base.alpha_composite(img); return base

# ---------------------------------------------------------------- Gas Gremlin
SKIN = (176, 198, 62, 255); SKIN_D = (84, 104, 22, 255); SKIN_L = (214, 232, 110, 255); BONE = (232, 238, 176, 255)
SAC = (140, 214, 30, 255); GLOW = (228, 255, 90, 255); EYE = (255, 248, 110, 255); MOUTH = (40, 24, 10, 255)

def limb(d, pts, w0, w1, col, hi=None):
    n = len(pts) - 1
    for i in range(n):
        (x0, y0), (x1, y1) = pts[i], pts[i + 1]
        w = (w0 + (w1 - w0) * i / max(1, n - 1)) * SS
        d.line([x0 * SS, y0 * SS, x1 * SS, y1 * SS], fill=col, width=int(w))
        d.ellipse([x1 * SS - w / 2, y1 * SS - w / 2, x1 * SS + w / 2, y1 * SS + w / 2], fill=col)
        if hi: d.line([x0 * SS, (y0 - 0.8) * SS, x1 * SS, (y1 - 0.8) * SS], fill=hi, width=max(1, int(w * 0.25)))
    d.ellipse([pts[0][0] * SS - w0 * SS / 2, pts[0][1] * SS - w0 * SS / 2, pts[0][0] * SS + w0 * SS / 2, pts[0][1] * SS + w0 * SS / 2], fill=col)

def claws(d, p, ang, spread=0.5, ln=7, w=1.6):
    for k in (-1, 0, 1):
        a = ang + k * spread
        d.line([p[0] * SS, p[1] * SS, (p[0] + math.cos(a) * ln) * SS, (p[1] + math.sin(a) * ln) * SS], fill=BONE, width=int(w * SS))

def gremlin(frame):
    pose = 'walk' if frame <= 3 else 'run' if frame <= 7 else 'tear' if frame <= 9 else 'attack' if frame <= 11 else 'hit' if frame == 12 else 'death'
    im = Image.new('RGBA', (F * SS, F * SS), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
    cx, cy = 56, 64
    ph = [0, 1, 0, -1][frame % 4] * (1.35 if pose == 'run' else 1.0)
    if pose in ('tear', 'attack'): ph = [-1, 1][frame % 2] * 0.8
    if pose == 'death':
        k = frame - 12
        d.ellipse([(cx - 34) * SS, (cy - 7 + 4) * SS, (cx + 30) * SS, (cy + 7 + 4) * SS], fill=(70, 90, 20, 255))   # collapsed body
        for dx in (-10, 8):
            r = 9 + k * 8
            d.ellipse([(cx + dx - r) * SS, (cy - r) * SS, (cx + dx + r) * SS, (cy + r) * SS], fill=SAC if k < 3 else (200, 255, 80, 60))
        if k >= 3:
            for rr, a in ((34, 70), (26, 110), (16, 150)): d.ellipse([(cx - rr) * SS, (cy - rr) * SS, (cx + rr) * SS, (cy + rr) * SS], fill=(190, 255, 70, a))
        return finish(im, hit=False, dim=1 - 0.15 * k)
    lunge = 5 if pose == 'attack' else 0
    arch = 2.5 if frame % 2 else 0
    bob = -arch * 0.5
    # shadow
    sh = Image.new('RGBA', im.size, (0, 0, 0, 0)); ImageDraw.Draw(sh).ellipse([(cx - 34) * SS, (cy - 5 + 9) * SS, (cx + 40) * SS, (cy + 6 + 9) * SS], fill=(0, 0, 0, 70)); im.alpha_composite(sh.filter(ImageFilter.GaussianBlur(3 * SS)))
    d = ImageDraw.Draw(im)
    # four bent limbs (hind pair, fore pair). side -1 is the far/up side in the image, +1 the near/down side
    for side in (-1, 1):
        o = side * ph
        # hind leg: hip -> knee (out and back) -> foot
        hip = (cx - 22, cy + side * 6 + bob)
        knee = (cx - 32 - o * 4, cy + side * 24)
        foot = (cx - 14 + o * 12, cy + side * 29)
        limb(d, [hip, knee, foot], 7, 3.5, SKIN_D, SKIN)
        claws(d, foot, 0 if side > 0 else 0, 0.45, 6)
        # fore arm: shoulder -> elbow (out) -> hand reaching forward
        sh_ = (cx + 22 + lunge * 0.4, cy + side * 6 + bob)
        elbow = (cx + 26 + lunge * 0.5 - o * 4, cy + side * 22)
        reach = 16 + (5 if pose == 'attack' else 0) + (o * 6 if pose == 'tear' else 0)
        hand = (cx + 26 + reach + lunge - o * 12, cy + side * 25)
        limb(d, [sh_, elbow, hand], 6.5, 3.2, SKIN_D, SKIN)
        claws(d, hand, 0, 0.5, 7)
    # spine / ribcage: long, thin, visible ribs
    body = [(cx - 28, cy + bob + arch * 0.3), (cx + 28 + lunge * 0.4, cy + bob)]
    d.line([body[0][0] * SS, body[0][1] * SS, body[1][0] * SS, body[1][1] * SS], fill=SKIN_D, width=int(15 * SS))
    for x in (body[0][0], body[1][0]): d.ellipse([x * SS - 7.5 * SS, (cy + bob) * SS - 7.5 * SS, x * SS + 7.5 * SS, (cy + bob) * SS + 7.5 * SS], fill=SKIN_D)
    d.line([body[0][0] * SS, (body[0][1] - 1.5) * SS, body[1][0] * SS, (body[1][1] - 1.5) * SS], fill=SKIN, width=int(10.5 * SS))
    d.line([body[0][0] * SS, (body[0][1] - 4) * SS, body[1][0] * SS, (body[1][1] - 4) * SS], fill=SKIN_L, width=int(2.4 * SS))
    for i in range(-4, 5):
        x = cx + i * 5.4 + lunge * 0.2
        d.line([x * SS, (cy + bob - 6) * SS, (x + 1.2) * SS, (cy + bob + 6.5) * SS], fill=SKIN_D, width=int(1.4 * SS))
    for i in range(-5, 6):
        x = cx + i * 4.8 + lunge * 0.2
        d.ellipse([(x - 1.5) * SS, (cy + bob - 0.6) * SS, (x + 1.5) * SS, (cy + bob + 2.4) * SS], fill=BONE)    # spine knobs
    # gas sacs on the back, pulsing
    pulse = 1.0 + 0.2 * (frame % 2) + (0.3 if pose == 'attack' else 0)
    for dx, r in ((-12, 8.5), (6, 7)):
        r *= pulse; x, y = cx + dx, cy + bob - 1
        halo = Image.new('RGBA', im.size, (0, 0, 0, 0)); ImageDraw.Draw(halo).ellipse([(x - r * 1.5) * SS, (y - r * 1.5) * SS, (x + r * 1.5) * SS, (y + r * 1.5) * SS], fill=(210, 255, 60, 90))
        im.alpha_composite(halo.filter(ImageFilter.GaussianBlur(3 * SS))); d = ImageDraw.Draw(im)
        d.ellipse([(x - r) * SS, (y - r) * SS, (x + r) * SS, (y + r) * SS], fill=(70, 110, 14, 255))
        d.ellipse([(x - r * 0.86) * SS, (y - r * 0.86) * SS, (x + r * 0.86) * SS, (y + r * 0.86) * SS], fill=SAC)
        d.ellipse([(x - r * 0.45) * SS, (y - r * 0.55) * SS, (x + r * 0.2) * SS, (y + r * 0.1) * SS], fill=GLOW)
        d.ellipse([(x - r * 0.3) * SS, (y - r * 0.45) * SS, (x - r * 0.05) * SS, (y - r * 0.2) * SS], fill=(255, 255, 230, 255))
    # neck and narrow skull
    hx, hy = cx + 40 + lunge, cy + bob + (2 if pose == 'hit' else 0)
    d.line([(cx + 26) * SS, (cy + bob) * SS, (hx - 4) * SS, hy * SS], fill=SKIN_D, width=int(7 * SS))
    d.ellipse([(hx - 11) * SS, (hy - 8) * SS, (hx + 13) * SS, (hy + 8) * SS], fill=SKIN_D)
    d.ellipse([(hx - 9.5) * SS, (hy - 7) * SS, (hx + 11.5) * SS, (hy + 6.2) * SS], fill=SKIN)
    d.ellipse([(hx - 6) * SS, (hy - 6.5) * SS, (hx + 4) * SS, (hy - 3.6) * SS], fill=SKIN_L)
    jaw = 4.6 if pose == 'attack' else 1.8
    d.polygon([((hx + 3) * SS, (hy - jaw * 0.2) * SS), ((hx + 13) * SS, (hy - jaw * 0.6) * SS), ((hx + 13) * SS, (hy + jaw) * SS), ((hx + 3) * SS, (hy + jaw * 0.8) * SS)], fill=MOUTH)
    for i in range(3): d.polygon([((hx + 5 + i * 2.6) * SS, (hy - jaw * 0.3) * SS), ((hx + 6.4 + i * 2.6) * SS, (hy + 1.3) * SS), ((hx + 7.8 + i * 2.6) * SS, (hy - jaw * 0.3) * SS)], fill=BONE)
    for sd in (-1, 1):
        ex, ey = hx - 2, hy + sd * 4.6
        d.ellipse([(ex - 2.6) * SS, (ey - 2.2) * SS, (ex + 2.6) * SS, (ey + 2.2) * SS], fill=(40, 50, 8, 255))
        d.ellipse([(ex - 1.6) * SS, (ey - 1.4) * SS, (ex + 1.6) * SS, (ey + 1.4) * SS], fill=EYE)
    return finish(im, hit=(pose == 'hit'))

def finish(im, hit=False, dim=1.0):
    im = im.resize((F, F), Image.LANCZOS)
    if hit:
        r, g, b, a = im.split(); red = Image.new('RGBA', im.size, (255, 50, 50, 255)); red.putalpha(a); im = Image.blend(im, red, 0.4)
    if dim < 1: im.putalpha(im.split()[3].point(lambda v: int(v * dim)))
    return outline(im)

# ------------------------------------------------- explosion crawler (legless torso, dragging itself)
def crawler_frames():
    base = Image.open(ROOT / 'art-src' / 'crawler_base_sheet.png').convert('RGBA')
    torso = base.crop((0, 0, F, F)); death = [base.crop((i * F, 0, i * F + F, F)) for i in (13, 14, 15)]
    def place(dx=0, sx=1.0, rot=0, tint=None, smear=0, bob=0):
        t = torso
        if sx != 1.0: t = t.resize((int(F * sx), F), Image.BICUBIC)
        c = Image.new('RGBA', (F, F), (0, 0, 0, 0))
        # blood smear dragged behind the stump (grows with the pull)
        if smear:
            sm = Image.new('RGBA', (F, F), (0, 0, 0, 0)); sd = ImageDraw.Draw(sm)
            sd.ellipse([4 - dx, 62 - 5 + bob, 4 - dx + 30 + smear * 10, 62 + 6 + bob], fill=(92, 12, 12, 150)); c.alpha_composite(sm.filter(ImageFilter.GaussianBlur(1.6)))
        if rot: t = t.rotate(rot, resample=Image.BICUBIC, center=(t.width // 2, t.height // 2))
        c.alpha_composite(t, (int((F - t.width) / 2 + dx), bob))
        if tint:
            r, g, b, a = c.split(); col = Image.new('RGBA', c.size, tint); col.putalpha(a); c = Image.blend(c, col, 0.4)
        return c
    fr = []
    # walk 0-3: haul (stretch + forward), rest, haul the other way with a rocking torso; run reuses a faster, longer pull
    pulls = [(0, 1.0, 0, 0), (5, 1.08, 4, 1), (0, 0.97, 0, 0), (5, 1.08, -4, 1)]
    for p in pulls: fr.append(place(dx=p[0] - 2, sx=p[1], rot=p[2], smear=p[3] + 0.4, bob=0))
    for p in pulls: fr.append(place(dx=p[0] * 1.3, sx=p[1] + 0.03, rot=p[2] * 1.4, smear=p[3] + 1, bob=-1 if p[3] else 1))
    fr.append(place(dx=4, rot=9, smear=0.8)); fr.append(place(dx=1, rot=-9, smear=0.8))         # tear: clawing the boards
    fr.append(place(dx=10, sx=1.13, rot=3, smear=1.4)); fr.append(place(dx=3, sx=1.0, rot=-3, smear=0.6))   # attack: lunge
    fr.append(place(dx=-5, tint=(255, 50, 50, 255)))                                          # hit
    fr.extend(death)
    return fr

def sheet(frames):
    s = Image.new('RGBA', (F * len(frames), F), (0, 0, 0, 0))
    for i, fr in enumerate(frames): s.alpha_composite(fr, (i * F, 0))
    return s

if __name__ == '__main__':
    sheet([gremlin(i) for i in range(16)]).save(OUT / 'zombie_gremlin.png')
    sheet(crawler_frames()).save(OUT / 'zombie_crawler.png')
    print('wrote', OUT / 'zombie_gremlin.png', OUT / 'zombie_crawler.png')
