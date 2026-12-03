"""Warm veined deco marble with large gold-lined diamonds (replaces the old fine black/white checker, which read as a
missing-texture pattern). 512x512, tiles seamlessly; spans 4 cells (rep 4). python3 tools/build_marble.py"""
import math, random
from PIL import Image, ImageDraw, ImageFilter
N = 512
random.seed(7)
def noise(scale, octaves=4):
    img = Image.new('L', (N, N)); px = img.load()
    grids = []
    for o in range(octaves):
        g = 4 * 2 ** o
        grids.append((g, [[random.random() for _ in range(g)] for _ in range(g)]))
    for y in range(N):
        for x in range(N):
            v = 0; amp = 1; tot = 0
            for g, grid in grids:
                fx, fy = x / N * g, y / N * g; x0, y0 = int(fx) % g, int(fy) % g; x1, y1 = (x0 + 1) % g, (y0 + 1) % g
                tx, ty = fx - int(fx), fy - int(fy); tx = tx * tx * (3 - 2 * tx); ty = ty * ty * (3 - 2 * ty)
                a = grid[y0][x0] * (1 - tx) + grid[y0][x1] * tx; b = grid[y1][x0] * (1 - tx) + grid[y1][x1] * tx
                v += (a * (1 - ty) + b * ty) * amp; tot += amp; amp *= 0.5
            px[x, y] = int(255 * v / tot)
    return img
n = noise(1).load()
img = Image.new('RGB', (N, N)); p = img.load()
for y in range(N):
    for x in range(N):
        t = n[x, y] / 255
        vein = abs(math.sin((x * 0.9 + y * 0.45) / N * 2 * math.pi * 2 + t * 9))
        v = 1 - min(1, (1 - vein) * 6) * 0.14
        base = (int((206 + 20 * t) * v), int((192 + 18 * t) * v), int((166 + 14 * t) * v))
        p[x, y] = base
d = ImageDraw.Draw(img)
# large diamonds: 2 per tile edge, dark green inlay with a gold line
S = N // 2
for cy in range(0, N + 1, S):
    for cx in range(0, N + 1, S):
        pts = [(cx, cy - S * 0.30), (cx + S * 0.30, cy), (cx, cy + S * 0.30), (cx - S * 0.30, cy)]
        d.polygon(pts, fill=(38, 62, 52))
        inner = [(cx, cy - S * 0.25), (cx + S * 0.25, cy), (cx, cy + S * 0.25), (cx - S * 0.25, cy)]
        d.polygon(inner, fill=(48, 78, 64))
        d.line(pts + [pts[0]], fill=(196, 160, 82), width=3)
for k in range(0, N + 1, S):
    d.line([(k, 0), (k, N)], fill=(150, 130, 100), width=1); d.line([(0, k), (N, k)], fill=(150, 130, 100), width=1)
img = img.filter(ImageFilter.SMOOTH)
img.save('public/assets/hd/tex_deco_marble.jpg', quality=88)
print('ok')
