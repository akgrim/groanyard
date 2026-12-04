/* Floor pictures. If a map floor has its own background picture (from the editor, or from the art
   manifest) it is used, scaled to the map. Otherwise a plain placeholder is drawn from the grid:
   grass outside, checker floor inside, dark walls, window frames, door sills, stair stripes with an arrow. */
import { CELL as C, CODE, Level, SUB, subI } from '../sim';

export const MAX_FLOOR_PX = 4096;

function loadImg(src: string): Promise<HTMLImageElement | null> {
  return new Promise(res => { const im = new Image(); im.onload = () => res(im); im.onerror = () => res(null); im.src = src; });
}

const TEX_NAMES = ['concrete', 'wood', 'carpet', 'checker', 'wall'] as const;
const texCache: Record<string, HTMLImageElement | null> = {};
async function loadTextures() {
  for (const n of TEX_NAMES) if (!(n in texCache)) texCache[n] = typeof Image !== 'undefined' ? await loadImg(texUrl(n === 'wall' ? 'assets/hd/tex_wall_brick.jpg' : 'assets/hd/floor_' + n + '.jpg')) : null;
}
function pat(x: CanvasRenderingContext2D, n: string, s: number): CanvasPattern | null {
  const im = texCache[n]; if (!im) return null;
  const p = x.createPattern(im, 'repeat'); if (!p) return null;
  try { p.setTransform(new DOMMatrix().scale(0.5 * s * 1.25)); } catch { /* old browsers: unscaled */ }
  return p;
}

export async function makeFloorCanvases(lv: Level, extra: (string | null)[] = []): Promise<HTMLCanvasElement[]> {
  const out: HTMLCanvasElement[] = [];
  await loadTextures();
  for (const F of lv.floors) {
    const s = Math.min(1, MAX_FLOOR_PX / Math.max(F.cols * C, F.rows * C));
    const c = document.createElement('canvas'); c.width = Math.round(F.cols * C * s); c.height = Math.round(F.rows * C * s);
    const x = c.getContext('2d')!;
    const src = F.bg || extra[F.idx] || null;
    const img = src ? await loadImg(src) : null;
    const br = (lv.map.floors[F.idx] as any)?.bgRect as number[] | undefined;
    if (img && br) { drawPlaceholder(x, lv, F.idx, s); x.imageSmoothingEnabled = true; x.drawImage(img, br[0] * C * s, br[1] * C * s, br[2] * C * s, br[3] * C * s); }
    else if (img) { x.imageSmoothingEnabled = true; x.drawImage(img, 0, 0, c.width, c.height); }
    else drawPlaceholder(x, lv, F.idx, s);
    await stampPaint(x, lv, F.idx, s);
    if (!img || br) drawWalls(x, lv, F.idx, s);
    drawStairArt(x, lv, F.idx, s);
    out.push(c);
  }
  return out;
}

function drawPlaceholder(x: CanvasRenderingContext2D, lv: Level, fi: number, s: number) {
  const F = lv.floors[fi], k = C * s, n = F.cols * F.rows;
  // outside = open cells connected to the map edge
  const outside = new Uint8Array(n), st: number[] = [];
  const open = (i: number) => F.grid[i] === CODE.walk || F.grid[i] === CODE.zspawn || F.grid[i] === CODE.invis;
  for (let cx = 0; cx < F.cols; cx++) for (const cy of [0, F.rows - 1]) { const i = cy * F.cols + cx; if (open(i) && !outside[i]) { outside[i] = 1; st.push(i); } }
  for (let cy = 0; cy < F.rows; cy++) for (const cx of [0, F.cols - 1]) { const i = cy * F.cols + cx; if (open(i) && !outside[i]) { outside[i] = 1; st.push(i); } }
  while (st.length) { const i = st.pop()!, cx = i % F.cols, cy = (i - cx) / F.cols; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = cx + dx, ny = cy + dy; if (nx < 0 || ny < 0 || nx >= F.cols || ny >= F.rows) continue; const j = ny * F.cols + nx; if (!outside[j] && open(j)) { outside[j] = 1; st.push(j); } } }
  const upper = fi > 0;
  for (let i = 0; i < n; i++) {
    const cx = i % F.cols, cy = (i - cx) / F.cols, v = F.grid[i], X = cx * k, Y = cy * k;
    if (outside[i]) {
      const pc = !upper && pat(x, 'concrete', s);
      if (pc) { x.fillStyle = pc; x.fillRect(X, Y, k + 1, k + 1); x.fillStyle = 'rgba(10,24,16,0.62)'; x.fillRect(X, Y, k + 1, k + 1); }
      else { x.fillStyle = upper ? '#0b0f12' : ((cx * 7 + cy * 13) % 5 === 0 ? '#1f3024' : '#1b2a20'); x.fillRect(X, Y, k + 1, k + 1); }
      continue;
    }
    if (v === CODE.wall) {
      const pw = pat(x, 'concrete', s);
      x.fillStyle = pw || '#3a3242'; x.fillRect(X, Y, k + 1, k + 1);
      if (pw) { x.fillStyle = 'rgba(30,22,36,0.55)'; x.fillRect(X, Y, k + 1, k + 1); }
      x.strokeStyle = 'rgba(0,0,0,0.55)'; x.strokeRect(X + 1, Y + 1, k - 2, k - 2); continue;
    }
    if (v === CODE.window) { x.fillStyle = '#10161b'; x.fillRect(X, Y, k + 1, k + 1); x.strokeStyle = '#6b5236'; x.lineWidth = 3 * s; x.strokeRect(X + 3 * s, Y + 3 * s, k - 6 * s, k - 6 * s); x.lineWidth = 1; continue; }
    if (v === CODE.door) { x.fillStyle = '#4a403a'; x.fillRect(X, Y, k + 1, k + 1); continue; }
    const pf = pat(x, fi === 0 ? 'wood' : fi === 1 ? 'carpet' : 'checker', s);
    if (pf) { x.fillStyle = pf; x.fillRect(X, Y, k + 1, k + 1); x.fillStyle = 'rgba(0,0,0,0.18)'; x.fillRect(X, Y, k + 1, k + 1); }
    else { x.fillStyle = (cx + cy) & 1 ? (upper ? '#5a4a36' : '#4d453c') : (upper ? '#54452f' : '#48413a'); x.fillRect(X, Y, k + 1, k + 1); }
    if (v === CODE.stairs) { x.fillStyle = '#7a6a3a'; for (let j = 0; j < 4; j++) x.fillRect(X + 2 * s, Y + (j * 10 + 2) * s, k - 4 * s, 5 * s); }
  }
  // stair arrows: drawn by drawStairArt over the paint now
  for (const sd of lv.stairs) {
    if (true) continue;
    const cx = (sd.x + sd.w / 2) * k, cy = (sd.y + sd.h / 2) * k, v = { n: [0, -1], s: [0, 1], e: [1, 0], w: [-1, 0] }[sd.dir]!;
    x.strokeStyle = '#ffe27a'; x.lineWidth = 4 * s; x.beginPath();
    x.moveTo(cx - v[0] * k * 0.8, cy - v[1] * k * 0.8); x.lineTo(cx + v[0] * k * 0.8, cy + v[1] * k * 0.8);
    x.lineTo(cx + v[0] * k * 0.4 - v[1] * k * 0.35, cy + v[1] * k * 0.4 + v[0] * k * 0.35);
    x.moveTo(cx + v[0] * k * 0.8, cy + v[1] * k * 0.8); x.lineTo(cx + v[0] * k * 0.4 + v[1] * k * 0.35, cy + v[1] * k * 0.4 - v[0] * k * 0.35);
    x.stroke(); x.lineWidth = 1;
    x.fillStyle = '#ffe27a'; x.font = `${Math.round(12 * s)}px sans-serif`; x.textAlign = 'center';
    x.fillText(sd.f === fi ? 'UP' : 'DOWN', cx, cy + (sd.dir === 'n' ? k * 1.2 : -k * 1.0));
  }
}


function texUrl(src: string) {
  if (!src) return src;
  if (src.startsWith('data:') || /^https?:/i.test(src)) return src;
  const base = (import.meta as any).env?.BASE_URL || './';
  return base + src.replace(/^\.\//, '');
}

async function stampPaint(x: CanvasRenderingContext2D, lv: Level, fi: number, s: number) {
  const F = lv.floors[fi], paint = F.paint, texs = lv.textures || [];
  if (!paint || !texs.length || !paint.some(v => v)) return;
  const bySrc = new Map<string, HTMLImageElement | null>();
  for (const t of texs) if (t.src && !bySrc.has(t.src)) bySrc.set(t.src, await loadImg(texUrl(t.src)));
  const byId = new Map<number, typeof texs[0]>();
  for (const t of texs) byId.set(t.id, t);
  const k = C * s, sub = k / SUB;
  x.imageSmoothingEnabled = false;
  for (let cy = 0; cy < F.rows; cy++) for (let cx = 0; cx < F.cols; cx++) {
    // draw per sub-cell, skipping empties; collapse a full cell of the same id
    const i0 = subI(F.cols, cx, cy, 0, 0);
    let same = paint[i0], uniform = same !== 0;
    if (uniform) for (let q = 1; q < SUB * SUB; q++) if (paint[i0 + q] !== same) { uniform = false; break; }
    const blit = (id: number, X: number, Y: number, W: number, H: number) => {
      const t = byId.get(id), im = t && bySrc.get(t.src);
      if (!t || !im) return;
      const sx = t.sx || 0, sy = t.sy || 0, sw = t.sw || im.width, sh = t.sh || im.height;
      {
        // take this cell's (or sub-cell's) slice so the texture continues across cells: big textures span `rep` cells
        const r = Math.max(1, t.rep || 1), cw = sw / r, ch = sh / r, u = ((X / k) % r + r) % r, v = ((Y / k) % r + r) % r;
        x.drawImage(im, sx + u * cw, sy + v * ch, cw * (W / k), ch * (H / k), X, Y, W, H);
      }
    };
    if (uniform) blit(same, cx * k, cy * k, k, k);
    else {
      for (let sy = 0; sy < SUB; sy++) for (let sx = 0; sx < SUB; sx++) {
        const id = paint[i0 + sy * SUB + sx];
        if (id) blit(id, cx * k + sx * sub, cy * k + sy * sub, sub, sub);
      }
    }
    // light, seeded overlays so repeated tiles don't look stamped
    const h = ((cx * 73856093) ^ (cy * 19349663) ^ (fi * 83492791)) >>> 0;
    if (h % 6 === 0) {
      x.save();
      x.globalAlpha = 0.12 + (h % 5) * 0.03;
      x.fillStyle = (h % 2) ? '#1a1810' : '#2a2018';
      const ox = (h % 7) - 3, oy = ((h >> 3) % 7) - 3;
      x.beginPath();
      x.ellipse(cx * k + k / 2 + ox, cy * k + k / 2 + oy, k * (0.2 + (h % 4) * 0.06), k * 0.12, (h % 10) * 0.3, 0, Math.PI * 2);
      x.fill();
      x.restore();
    }
  }
}

const BLOCKING = (v: number) => v === CODE.wall;
/** Which cells are "inside" the playable building: reachable from a spawn, stairs or door through
 *  walkable cells, never crossing a window. Upper-floor zombie ledges outside windows stay outside. */
export function insideMask(lv: Level, fi: number): Uint8Array {
  const F = lv.floors[fi], n = F.cols * F.rows, m = new Uint8Array(n), st: number[] = [];
  const pass = (v: number) => v === CODE.walk || v === CODE.invis || v === CODE.door || v === CODE.stairs || v === CODE.zspawn;
  const seed = (cx: number, cy: number) => { const i = cy * F.cols + cx; if (cx >= 0 && cy >= 0 && cx < F.cols && cy < F.rows && !m[i] && pass(F.grid[i])) { m[i] = 1; st.push(i); } };
  for (const sd of lv.stairs) if (sd.f === fi || sd.to === fi) for (let y = sd.y; y < sd.y + sd.h; y++) for (let x = sd.x; x < sd.x + sd.w; x++) seed(x, y);
  for (const o of lv.map.floors[fi]?.objects || []) if (o.t === 'pspawn' || o.t === 'bench' || o.t === 'side' || o.t === 'pit') seed(o.x, o.y);
  if (lv.pspawn.f === fi) seed(Math.floor(lv.pspawn.x / C), Math.floor(lv.pspawn.y / C));
  while (st.length) {
    const i = st.pop()!, cx = i % F.cols, cy = (i - cx) / F.cols;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) seed(cx + dx, cy + dy);
  }
  return m;
}

/** Walls are one cell thick: textured brick cap, a lit top/left edge, a dark lower/right edge,
 *  and a soft shadow on the floor beside them. Wall cells that touch nothing open are the void. */
function drawWalls(x: CanvasRenderingContext2D, lv: Level, fi: number, s: number) {
  const F = lv.floors[fi], k = C * s, W = F.cols, H = F.rows;
  const at = (cx: number, cy: number) => (cx < 0 || cy < 0 || cx >= W || cy >= H) ? CODE.wall : F.grid[cy * W + cx];
  const open = (cx: number, cy: number) => !BLOCKING(at(cx, cy));
  const inside = fi > 0 ? insideMask(lv, fi) : null;
  // upper-floor ledges outside windows: dark roof gravel, not floor
  if (inside) for (let cy = 0; cy < H; cy++) for (let cx = 0; cx < W; cx++) {
    const v = at(cx, cy);
    if ((v === CODE.walk || v === CODE.zspawn) && !inside[cy * W + cx]) { x.fillStyle = '#15181b'; x.fillRect(cx * k, cy * k, k, k); x.fillStyle = 'rgba(255,255,255,0.04)'; x.fillRect(cx * k + 3 * s, cy * k + 3 * s, k - 6 * s, k - 6 * s); }
  }
  // door sills: the paint under a door belongs to neither room, so lay a worn wooden threshold
  for (let cy = 0; cy < H; cy++) for (let cx = 0; cx < W; cx++) {
    if (at(cx, cy) !== CODE.door) continue;
    const X = cx * k, Y = cy * k, vert = BLOCKING(at(cx, cy - 1)) || at(cx, cy - 1) === CODE.door ? false : true;
    x.fillStyle = '#4a3624'; x.fillRect(X, Y, k, k);
    x.fillStyle = 'rgba(255,220,170,0.10)';
    for (let j = 0; j < 4; j++) vert ? x.fillRect(X, Y + j * k / 4 + s, k, k / 4 - 2 * s) : x.fillRect(X + j * k / 4 + s, Y, k / 4 - 2 * s, k);
    x.strokeStyle = 'rgba(0,0,0,0.6)'; x.lineWidth = Math.max(1, s); x.strokeRect(X + 0.5, Y + 0.5, k - 1, k - 1); x.lineWidth = 1;
  }
  // 1) shadows on the floor south/east of walls (light from the top-left)
  const sh = 0.32 * k;
  for (let cy = 0; cy < H; cy++) for (let cx = 0; cx < W; cx++) {
    if (!BLOCKING(at(cx, cy))) continue;
    if (open(cx, cy + 1)) { const g = x.createLinearGradient(0, (cy + 1) * k, 0, (cy + 1) * k + sh); g.addColorStop(0, 'rgba(0,0,0,0.5)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(cx * k, (cy + 1) * k, k, sh); }
    if (open(cx + 1, cy)) { const g = x.createLinearGradient((cx + 1) * k, 0, (cx + 1) * k + sh, 0); g.addColorStop(0, 'rgba(0,0,0,0.42)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect((cx + 1) * k, cy * k, sh, k); }
  }
  // 2) wall caps
  const pw = (() => { const im = texCache.wall; if (!im) return null; const p = x.createPattern(im, 'repeat'); try { p?.setTransform(new DOMMatrix().scale((2 * k) / im.width)); } catch { /* unscaled */ } return p; })();
  const e = Math.max(2, 3 * s), hl = Math.max(1, 2 * s);
  for (let cy = 0; cy < H; cy++) for (let cx = 0; cx < W; cx++) {
    if (!BLOCKING(at(cx, cy))) continue;
    let touches = false;
    for (let dy = -1; dy <= 1 && !touches; dy++) for (let dx = -1; dx <= 1; dx++) if ((dx || dy) && open(cx + dx, cy + dy)) { touches = true; break; }
    const X = cx * k, Y = cy * k;
    if (!touches) { x.fillStyle = fi === 0 ? '#0c100d' : '#07090b'; x.fillRect(X, Y, k, k); continue; }
    x.fillStyle = pw || '#5a3a2e'; x.fillRect(X, Y, k, k);
    x.fillStyle = 'rgba(20,12,10,0.12)'; x.fillRect(X, Y, k, k);
    // bevel: the open sides get a lit rim (top/left) or a dark lip (bottom/right)
    const n = open(cx, cy - 1), so = open(cx, cy + 1), w = open(cx - 1, cy), ea = open(cx + 1, cy);
    x.fillStyle = 'rgba(255,236,200,0.7)';
    if (n) x.fillRect(X, Y, k, hl);
    if (w) x.fillRect(X, Y, hl, k);
    x.fillStyle = 'rgba(255,236,200,0.22)';
    if (n) x.fillRect(X, Y + hl, k, e - hl);
    if (w) x.fillRect(X + hl, Y, e - hl, k);
    x.fillStyle = 'rgba(0,0,0,0.6)';
    if (so) x.fillRect(X, Y + k - e, k, e);
    if (ea) x.fillRect(X + k - e, Y, e, k);
    // a thin dark line where the wall meets the floor
    x.strokeStyle = 'rgba(0,0,0,0.85)'; x.lineWidth = Math.max(1, s);
    x.beginPath();
    if (n) { x.moveTo(X, Y + 0.5); x.lineTo(X + k, Y + 0.5); }
    if (so) { x.moveTo(X, Y + k - 0.5); x.lineTo(X + k, Y + k - 0.5); }
    if (w) { x.moveTo(X + 0.5, Y); x.lineTo(X + 0.5, Y + k); }
    if (ea) { x.moveTo(X + k - 0.5, Y); x.lineTo(X + k - 0.5, Y + k); }
    x.stroke(); x.lineWidth = 1;
  }
}

/** A real staircase over every stair zone: treads that get lighter toward the top, risers, side rails with posts,
 *  a direction arrow and a label naming where it goes, so a level change never looks like a glitch. */
export function drawStairArt(x: CanvasRenderingContext2D, lv: Level, fi: number, s: number) {
  const k = C * s;
  for (const sd of lv.stairs) {
    if (sd.f !== fi && sd.to !== fi) continue;
    // the same zone is usually listed by both floors: draw this floor's own entry only
    if (sd.f !== fi && lv.stairs.some(o => o !== sd && o.f === fi && o.x === sd.x && o.y === sd.y)) continue;
    const otherIdx = sd.f === fi ? sd.to : sd.f, up = otherIdx > fi, towardDir = sd.f === fi;
    const v = ({ n: [0, -1], s: [0, 1], e: [1, 0], w: [-1, 0] } as Record<string, number[]>)[sd.dir] || [0, -1];
    const X = sd.x * k, Y = sd.y * k, W = sd.w * k, H = sd.h * k, vert = v[1] !== 0;
    const len = vert ? H : W, n = Math.max(6, Math.round(len / (8 * s)));
    x.save();
    x.fillStyle = '#1a140e'; x.fillRect(X, Y, W, H);
    for (let i = 0; i < n; i++) {
      // i = 0 is the bottom step (the end you walk in from on the lower floor)
      const t = i / (n - 1), lit = sd.to > sd.f ? t : 1 - t, sh = Math.round(60 + 120 * lit);
      const col = `rgb(${sh + 20},${sh},${Math.round(sh * 0.7)})`;
      const a = (i / n) * len, b = ((i + 1) / n) * len;
      let rx: number, ry: number, rw: number, rh: number;
      if (vert) { const y0 = v[1] < 0 ? Y + H - b : Y + a; rx = X; ry = y0; rw = W; rh = b - a; }
      else { const x0 = v[0] < 0 ? X + W - b : X + a; rx = x0; ry = Y; rw = b - a; rh = H; }
      x.fillStyle = col; x.fillRect(rx, ry, rw, rh);
      // riser shadow on the downhill edge of each tread, nosing highlight on the uphill edge
      x.fillStyle = 'rgba(0,0,0,0.45)';
      if (vert) x.fillRect(rx, v[1] < 0 ? ry + rh - 2 * s : ry, rw, 2 * s); else x.fillRect(v[0] < 0 ? rx + rw - 2 * s : rx, ry, 2 * s, rh);
      x.fillStyle = 'rgba(255,240,200,0.35)';
      if (vert) x.fillRect(rx, v[1] < 0 ? ry : ry + rh - 1.5 * s, rw, 1.5 * s); else x.fillRect(v[0] < 0 ? rx : rx + rw - 1.5 * s, ry, 1.5 * s, rh);
      void lit;
    }
    // rails along both long sides, with posts
    x.fillStyle = '#3a2614'; x.strokeStyle = '#c9a44a'; x.lineWidth = 3 * s;
    const rails = vert ? [[X + 3 * s, Y, X + 3 * s, Y + H], [X + W - 3 * s, Y, X + W - 3 * s, Y + H]] : [[X, Y + 3 * s, X + W, Y + 3 * s], [X, Y + H - 3 * s, X + W, Y + H - 3 * s]];
    for (const [a0, b0, a1, b1] of rails) {
      x.strokeStyle = 'rgba(0,0,0,0.6)'; x.lineWidth = 6 * s; x.beginPath(); x.moveTo(a0 + 2 * s, b0 + 2 * s); x.lineTo(a1 + 2 * s, b1 + 2 * s); x.stroke();
      x.strokeStyle = '#c9a44a'; x.lineWidth = 4 * s; x.beginPath(); x.moveTo(a0, b0); x.lineTo(a1, b1); x.stroke();
      for (let q = 0; q <= 4; q++) { const px = a0 + (a1 - a0) * q / 4, py = b0 + (b1 - b0) * q / 4; x.fillStyle = '#8a6a2a'; x.beginPath(); x.arc(px, py, 3.5 * s, 0, Math.PI * 2); x.fill(); }
    }
    // arrow + label
    const cx = X + W / 2, cy = Y + H / 2, d = towardDir ? 1 : -1, L = Math.min(len * 0.32, k * 1.1);
    const ex = cx + v[0] * L * d, ey = cy + v[1] * L * d, bx = cx - v[0] * L * d, by = cy - v[1] * L * d;
    x.strokeStyle = 'rgba(0,0,0,0.7)'; x.lineWidth = 8 * s; x.lineCap = 'round';
    const arrow = () => { x.beginPath(); x.moveTo(bx, by); x.lineTo(ex, ey); x.moveTo(ex, ey); x.lineTo(ex - v[0] * d * 12 * s - v[1] * 10 * s, ey - v[1] * d * 12 * s + v[0] * 10 * s); x.moveTo(ex, ey); x.lineTo(ex - v[0] * d * 12 * s + v[1] * 10 * s, ey - v[1] * d * 12 * s - v[0] * 10 * s); x.stroke(); };
    arrow(); x.strokeStyle = '#ffe27a'; x.lineWidth = 4 * s; arrow();
    const other = lv.floors[otherIdx]?.name || '';
    x.font = `bold ${Math.round(11 * s)}px system-ui, sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle';
    const label = (up ? 'UP' : 'DOWN') + (other ? ' \u2192 ' + other : '');
    const ty = vert ? cy : Y - 9 * s, tx = vert ? cx : cx;
    const tw = x.measureText(label).width + 10 * s;
    const lyy = vert ? (Y + H + 10 * s) : ty;
    x.fillStyle = 'rgba(0,0,0,0.7)'; x.fillRect(tx - tw / 2, lyy - 8 * s, tw, 16 * s);
    x.fillStyle = '#ffe27a'; x.fillText(label, tx, lyy);
    void ty;
    x.restore();
  }
}
