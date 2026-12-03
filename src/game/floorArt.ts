/* Floor pictures. If a map floor has its own background picture (from the editor, or from the art
   manifest) it is used, scaled to the map. Otherwise a plain placeholder is drawn from the grid:
   grass outside, checker floor inside, dark walls, window frames, door sills, stair stripes with an arrow. */
import { CELL as C, CODE, Level, SUB } from '../sim';

export const MAX_FLOOR_PX = 4096;

function loadImg(src: string): Promise<HTMLImageElement | null> {
  return new Promise(res => { const im = new Image(); im.onload = () => res(im); im.onerror = () => res(null); im.src = src; });
}

const TEX_NAMES = ['concrete', 'wood', 'carpet', 'checker'] as const;
const texCache: Record<string, HTMLImageElement | null> = {};
async function loadTextures() {
  for (const n of TEX_NAMES) if (!(n in texCache)) texCache[n] = typeof Image !== 'undefined' ? await loadImg(texUrl('assets/hd/floor_' + n + '.jpg')) : null;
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
    if (img) { x.imageSmoothingEnabled = true; x.drawImage(img, 0, 0, c.width, c.height); }
    else drawPlaceholder(x, lv, F.idx, s);
    await stampPaint(x, lv, F.idx, s);
    out.push(c);
  }
  return out;
}

function drawPlaceholder(x: CanvasRenderingContext2D, lv: Level, fi: number, s: number) {
  const F = lv.floors[fi], k = C * s, n = F.cols * F.rows;
  // outside = open cells connected to the map edge
  const outside = new Uint8Array(n), st: number[] = [];
  const open = (i: number) => F.grid[i] === CODE.walk || F.grid[i] === CODE.zspawn;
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
  // stair arrows show which way is "up"
  for (const sd of lv.stairs) {
    if (sd.f !== fi && sd.to !== fi) continue;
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
  const k = C * s, sub = k / SUB, stride = F.cols * SUB;
  x.imageSmoothingEnabled = false;
  for (let cy = 0; cy < F.rows; cy++) for (let cx = 0; cx < F.cols; cx++) {
    // draw per sub-cell, skipping empties; collapse a full cell of the same id
    const i0 = (cy * SUB) * stride + cx * SUB;
    let same = paint[i0], uniform = same !== 0;
    if (uniform) {
      for (let sy = 0; sy < SUB && uniform; sy++) for (let sx = 0; sx < SUB; sx++) if (paint[(cy * SUB + sy) * stride + cx * SUB + sx] !== same) { uniform = false; break; }
    }
    const blit = (id: number, X: number, Y: number, W: number, H: number) => {
      const t = byId.get(id), im = t && bySrc.get(t.src);
      if (!t || !im) return;
      const sx = t.sx || 0, sy = t.sy || 0, sw = t.sw || im.width, sh = t.sh || im.height;
      x.drawImage(im, sx, sy, sw, sh, X, Y, W, H);
    };
    if (uniform) blit(same, cx * k, cy * k, k + 0.5, k + 0.5);
    else {
      for (let sy = 0; sy < SUB; sy++) for (let sx = 0; sx < SUB; sx++) {
        const id = paint[(cy * SUB + sy) * stride + cx * SUB + sx];
        if (id) blit(id, cx * k + sx * sub, cy * k + sy * sub, sub + 0.4, sub + 0.4);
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
