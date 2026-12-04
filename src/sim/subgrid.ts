/* Sub-cell grid: each map cell is an 8×8 board, so brushes can paint a full cell, a half,
   a quarter, or an eighth. Logic codes and paint texture ids share the same resolution. */
import { CODE } from './map';
import { CELL as C } from './data';

export const SUB = 8;
export const SUB_N = SUB * SUB;
export type SubGrid = Uint8Array | Uint16Array;
export const BRUSH: Record<string, number> = { full: 8, half: 4, quarter: 2, eighth: 1 };
export type BrushSize = keyof typeof BRUSH;

export function subLen(cols: number, rows: number) { return cols * rows * SUB_N; }
export function subI(cols: number, cx: number, cy: number, sx: number, sy: number) {
  return ((cy * cols + cx) * SUB + sy) * SUB + sx;
}
/** World point → cell and sub-cell. */
export function worldToSub(wx: number, wy: number, cols: number, rows: number) {
  const gx = wx / C, gy = wy / C;
  const cx = Math.floor(gx), cy = Math.floor(gy);
  const sx = Math.max(0, Math.min(SUB - 1, Math.floor((gx - cx) * SUB)));
  const sy = Math.max(0, Math.min(SUB - 1, Math.floor((gy - cy) * SUB)));
  if (cx < 0 || cy < 0 || cx >= cols || cy >= rows) return null;
  return { cx, cy, sx, sy, i: subI(cols, cx, cy, sx, sy) };
}
/** Fill one whole cell's 8x8 block (cell-major layout: the block is 64 contiguous entries). */
export function fillCellSub(sub: SubGrid, cols: number, cx: number, cy: number, v: number) {
  const base = (cy * cols + cx) * SUB_N; sub.fill(v, base, base + SUB_N);
}
/** Copy the cells both grids share (used when a floor is resized). */
export function resizeSub<T extends SubGrid>(old: T, oc: number, orow: number, nc: number, nr: number, make: (n: number) => T): T {
  const n = make(subLen(nc, nr));
  for (let cy = 0; cy < Math.min(orow, nr); cy++) for (let cx = 0; cx < Math.min(oc, nc); cx++) {
    const a = (cy * oc + cx) * SUB_N; n.set(old.subarray(a, a + SUB_N) as any, (cy * nc + cx) * SUB_N);
  }
  return n;
}
/** Repair a logic sub-grid whose cells disagree with the cell grid (maps saved before the
   layout fix wrote whole-cell paint scattered across neighbours: invisible walls in TEST). */
export function repairLogic(sub: SubGrid, cells: ArrayLike<number>, cols: number, rows: number): number {
  const fixed = collapseCells(sub, cols, rows); let n = 0;
  for (let i = 0; i < cols * rows; i++) if (fixed[i] !== (cells[i] || 0)) { sub.fill(cells[i] || 0, i * SUB_N, i * SUB_N + SUB_N); n++; }
  return n;
}
export function expandCells(cells: ArrayLike<number>, cols: number, rows: number): Uint8Array {
  const out = new Uint8Array(subLen(cols, rows));
  for (let cy = 0; cy < rows; cy++) for (let cx = 0; cx < cols; cx++) {
    const v = cells[cy * cols + cx] || 0;
    const base = (cy * cols + cx) * SUB_N;
    out.fill(v, base, base + SUB_N);
  }
  return out;
}
/** Collapse 8×8 back to one cell: any solid/special sub-cell wins over walk (priority wall > door > window > stairs > spawn). */
export function collapseCells(sub: SubGrid, cols: number, rows: number): Uint8Array {
  const cells = new Uint8Array(cols * rows);
  const rank = (v: number) => v === CODE.wall ? 7 : v === CODE.invis ? 6 : v === CODE.door ? 5 : v === CODE.window ? 4 : v === CODE.stairs ? 3 : v === CODE.pspawn ? 2 : v === CODE.zspawn ? 1 : 0;
  for (let cy = 0; cy < rows; cy++) for (let cx = 0; cx < cols; cx++) {
    const base = (cy * cols + cx) * SUB_N; let best = 0, br = -1;
    for (let k = 0; k < SUB_N; k++) { const r = rank(sub[base + k]); if (r > br) { br = r; best = sub[base + k]; } }
    cells[cy * cols + cx] = best;
  }
  return cells;
}
/** Paint a square of `size` sub-cells (1, 2, 4 or 8) whose top-left is snapped to that size, at the sub-cell under (wx,wy). */
export function paintSub(sub: SubGrid, cols: number, rows: number, wx: number, wy: number, size: number, value: number) {
  const hit = worldToSub(wx, wy, cols, rows); if (!hit) return false;
  const s = Math.max(1, Math.min(SUB, size | 0));
  const x0 = Math.floor(hit.sx / s) * s, y0 = Math.floor(hit.sy / s) * s;
  let ch = false;
  for (let sy = y0; sy < y0 + s; sy++) for (let sx = x0; sx < x0 + s; sx++) {
    const i = subI(cols, hit.cx, hit.cy, sx, sy);
    if (sub[i] !== value) { sub[i] = value; ch = true; }
  }
  return ch;
}
export function paintSubLine(sub: SubGrid, cols: number, rows: number, a: { x: number; y: number }, b: { x: number; y: number }, size: number, value: number) {
  const steps = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / (C / SUB)));
  for (let i = 0; i <= steps; i++) paintSub(sub, cols, rows, a.x + (b.x - a.x) * i / steps, a.y + (b.y - a.y) * i / steps, size, value);
}
export function paintSubRect(sub: SubGrid, cols: number, rows: number, x0: number, y0: number, x1: number, y1: number, size: number, value: number) {
  const loX = Math.min(x0, x1), hiX = Math.max(x0, x1), loY = Math.min(y0, y1), hiY = Math.max(y0, y1);
  const step = (C / SUB) * Math.max(1, size);
  for (let y = loY; y <= hiY + 0.01; y += step) for (let x = loX; x <= hiX + 0.01; x += step) paintSub(sub, cols, rows, x, y, size, value);
}
/** Flood fill 4-connected sub-cells of the same value. Caps at the floor so a huge fill stays snappy. */
export function fillSub(sub: SubGrid, cols: number, rows: number, wx: number, wy: number, value: number) {
  const hit = worldToSub(wx, wy, cols, rows); if (!hit) return 0;
  const from = sub[hit.i]; if (from === value) return 0;
  const sc = cols * SUB, sr = rows * SUB, st = [hit.cx * SUB + hit.sx + (hit.cy * SUB + hit.sy) * sc];
  const seen = new Uint8Array(sc * sr); seen[st[0]] = 1; let n = 0;
  while (st.length && n < sc * sr) {
    const p = st.pop()!, x = p % sc, y = (p - x) / sc;
    const cx = Math.floor(x / SUB), cy = Math.floor(y / SUB), sx = x % SUB, sy = y % SUB;
    const i = subI(cols, cx, cy, sx, sy); if (sub[i] !== from) continue;
    sub[i] = value; n++;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= sc || ny >= sr) continue;
      const ni = ny * sc + nx; if (seen[ni]) continue; seen[ni] = 1; st.push(ni);
    }
  }
  return n;
}
export function sampleSub(sub: SubGrid, cols: number, rows: number, wx: number, wy: number): number {
  const hit = worldToSub(wx, wy, cols, rows); return hit ? sub[hit.i] : 0;
}

/** Fine grid (one entry per sub-cell) plus a door id per sub-cell, for polygon merging. */
export function fineLogic(sub: SubGrid, cols: number, rows: number, doorOfCell: Int16Array): { cols: number; rows: number; grid: Uint8Array; doorOf: Int16Array } {
  const fc = cols * SUB, fr = rows * SUB, grid = new Uint8Array(fc * fr), doorOf = new Int16Array(fc * fr).fill(-1);
  for (let cy = 0; cy < rows; cy++) for (let cx = 0; cx < cols; cx++) {
    const d = doorOfCell[cy * cols + cx];
    for (let sy = 0; sy < SUB; sy++) for (let sx = 0; sx < SUB; sx++) {
      const i = (cy * SUB + sy) * fc + (cx * SUB + sx);
      const v = sub[subI(cols, cx, cy, sx, sy)];
      grid[i] = v; if (v === CODE.door) doorOf[i] = d;
    }
  }
  return { cols: fc, rows: fr, grid, doorOf };
}

/** Cell-level window/door groups from a sub-grid: any cell that contains that code, plus the exact sub-cells. */
export function componentsSub(sub: SubGrid, cols: number, rows: number, code: number): { cells: [number, number][]; subs: [number, number, number, number][] }[] {
  const sc = cols * SUB, sr = rows * SUB, seen = new Uint8Array(sc * sr), out: { cells: [number, number][]; subs: [number, number, number, number][] }[] = [];
  const val = (x: number, y: number) => {
    const cx = Math.floor(x / SUB), cy = Math.floor(y / SUB); return sub[subI(cols, cx, cy, x % SUB, y % SUB)];
  };
  for (let y = 0; y < sr; y++) for (let x = 0; x < sc; x++) {
    const i = y * sc + x; if (seen[i] || val(x, y) !== code) continue;
    const subs: [number, number, number, number][] = [], cells = new Set<string>(), st = [i]; seen[i] = 1;
    while (st.length) {
      const p = st.pop()!, px = p % sc, py = (p - px) / sc;
      const cx = Math.floor(px / SUB), cy = Math.floor(py / SUB);
      subs.push([cx, cy, px % SUB, py % SUB]); cells.add(cx + ',' + cy);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = px + dx, ny = py + dy; if (nx < 0 || ny < 0 || nx >= sc || ny >= sr) continue;
        const ni = ny * sc + nx; if (seen[ni] || val(nx, ny) !== code) continue;
        seen[ni] = 1; st.push(ni);
      }
    }
    out.push({ cells: [...cells].map(s => s.split(',').map(Number) as [number, number]), subs });
  }
  return out;
}

export function subUniform(sub: SubGrid | undefined, cells: ArrayLike<number>, cols: number, rows: number) {
  if (!sub || sub.length !== subLen(cols, rows)) return true;
  for (let i = 0; i < cells.length; i++) {
    const v = cells[i], base = i * SUB_N;
    for (let k = 0; k < SUB_N; k++) if (sub[base + k] !== v) return false;
  }
  return true;
}
