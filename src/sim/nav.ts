/* Zombie pathing: weighted flow fields (Dijkstra over the cell grid).
   Each floor gets two fields toward the players:
   - "direct": the shortest route, with a small cost for crowded cells so a doorway jam spills over
     to another route instead of everyone vibrating in one spot;
   - "flank": crowding costs a lot more, and the space in front of where a player is aiming is
     expensive, so flankers loop around and come in from the side or behind.
   Floors with no player on them flow toward the stairs that lead to a player's floor. */
import { CELL as C } from './data';
import { Level } from './level';

export interface NavGrid { cols: number; rows: number; cell: number }

export const INF = 0x3fffffff;
export interface NavFloor { direct: Int32Array; flank: Int32Array; nearWall: Uint8Array; density: Uint8Array }
export interface NavSource { x: number; y: number; ang: number; ca?: number; sa?: number }

const N8: [number, number, number][] = [[1, 0, 10], [-1, 0, 10], [0, 1, 10], [0, -1, 10], [1, 1, 14], [1, -1, 14], [-1, 1, 14], [-1, -1, 14]];

/** A tiny binary heap keyed by distance, reused between runs. */
class Heap {
  k = new Int32Array(1024); v = new Int32Array(1024); n = 0;
  push(key: number, val: number) {
    if (this.n >= this.k.length) { const k2 = new Int32Array(this.k.length * 2), v2 = new Int32Array(this.k.length * 2); k2.set(this.k); v2.set(this.v); this.k = k2; this.v = v2; }
    let i = this.n++; this.k[i] = key; this.v[i] = val;
    while (i > 0) { const p = (i - 1) >> 1; if (this.k[p] <= this.k[i]) break; this.swap(i, p); i = p; }
  }
  pop(): number {
    const top = this.v[0]; this.n--;
    if (this.n > 0) {
      this.k[0] = this.k[this.n]; this.v[0] = this.v[this.n]; let i = 0;
      for (;;) { const l = i * 2 + 1, r = l + 1; let m = i; if (l < this.n && this.k[l] < this.k[m]) m = l; if (r < this.n && this.k[r] < this.k[m]) m = r; if (m === i) break; this.swap(i, m); i = m; }
    }
    return top;
  }
  topKey() { return this.k[0]; }
  swap(a: number, b: number) { const tk = this.k[a], tv = this.v[a]; this.k[a] = this.k[b]; this.v[a] = this.v[b]; this.k[b] = tk; this.v[b] = tv; }
}
const heap = new Heap();

export function makeNav(lv: Level): NavFloor[] {
  return lv.floors.map(F => { const n = (F.navCols || F.cols) * (F.navRows || F.rows); return { direct: new Int32Array(n).fill(INF), flank: new Int32Array(n).fill(INF), nearWall: new Uint8Array(n), density: new Uint8Array(n) }; });
}

export function computeNearWall(F: NavGrid, nf: NavFloor, walk: (i: number) => boolean) {
  for (let y = 0; y < F.rows; y++) for (let x = 0; x < F.cols; x++) {
    const i = y * F.cols + x; let near = 0;
    if (walk(i)) for (const [dx, dy] of N8) { const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= F.cols || ny >= F.rows || !walk(ny * F.cols + nx)) { near = 1; break; } }
    nf.nearWall[i] = near;
  }
}

/** Fill `out` with weighted distances from the source cells. */
let needMark = new Uint32Array(0), needStamp = 0;
/** `need` (optional): cells that must be settled. Once all of them are, the search runs a little further (a margin of
 *  NEED_MARGIN) and stops; cells farther than that stay INF. A big saving when the player and the zombies are close. */
export const NEED_MARGIN = 160;
export function dijkstra(F: NavGrid, out: Int32Array, sources: number[], walk: (i: number) => boolean, extra: (i: number) => number, need?: number[]) {
  out.fill(INF); heap.n = 0;
  let left = 0, bound = Infinity;
  if (need && need.length) {
    if (needMark.length < out.length) needMark = new Uint32Array(out.length);
    needStamp++; for (const i of need) if (i >= 0 && needMark[i] !== needStamp) { needMark[i] = needStamp; left++; }
  }
  for (const s of sources) if (s >= 0 && out[s] !== 0) { out[s] = 0; heap.push(0, s); }
  while (heap.n > 0) {
    const d = heap.topKey(), c = heap.pop();
    if (d > out[c]) continue;
    if (d > bound) break;
    if (left > 0 && needMark[c] === needStamp) { needMark[c] = 0; if (--left === 0) bound = d + NEED_MARGIN; }
    const cx = c % F.cols, cy = (c - cx) / F.cols;
    for (const [dx, dy, cost] of N8) {
      const nx = cx + dx, ny = cy + dy;
      if (nx < 0 || ny < 0 || nx >= F.cols || ny >= F.rows) continue;
      const ni = ny * F.cols + nx;
      if (!walk(ni)) continue;
      if (dx !== 0 && dy !== 0 && (!walk(cy * F.cols + nx) || !walk(ny * F.cols + cx))) continue; // no corner cutting
      const nd = d + cost + extra(ni);
      if (nd < out[ni]) { out[ni] = nd; heap.push(nd, ni); }
    }
  }
}

/** Front-of-player penalty used by the flank field: cells within ~7 cells, inside the aim cone. */
export function frontPenalty(F: NavGrid, i: number, players: NavSource[]): number {
  const cs = F.cell || C; const x = (i % F.cols + 0.5) * cs, y = (Math.floor(i / F.cols) + 0.5) * cs; let pen = 0;
  const lo = (C * 1.5) * (C * 1.5), hi = (C * 7) * (C * 7);
  for (const p of players) {
    const dx = x - p.x, dy = y - p.y, d2 = dx * dx + dy * dy;
    if (d2 < lo || d2 > hi) continue; // cheap squared-distance reject first (most cells are far away)
    const ca = p.ca ?? (p.ca = Math.cos(p.ang)), sa = p.sa ?? (p.sa = Math.sin(p.ang));
    const dot = (dx * ca + dy * sa) / Math.sqrt(d2);
    if (dot > 0.55) pen += 40;
  }
  return pen;
}

/** Steepest-descent neighbour on a field. Returns the cell index or -1. */
export function bestStep(F: NavGrid, field: Int32Array, i: number, walk: (i: number) => boolean): number {
  const cx = i % F.cols, cy = (i - cx) / F.cols; let best = field[i], bi = -1;
  for (const [dx, dy] of N8) {
    const nx = cx + dx, ny = cy + dy; if (nx < 0 || ny < 0 || nx >= F.cols || ny >= F.rows) continue;
    const ni = ny * F.cols + nx; if (!walk(ni)) continue;
    if (dx !== 0 && dy !== 0 && (!walk(cy * F.cols + nx) || !walk(ny * F.cols + cx))) continue;
    if (field[ni] < best) { best = field[ni]; bi = ni; }
  }
  return bi;
}
