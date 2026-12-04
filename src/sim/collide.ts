/* Polygon collisions for players, zombies and bullets.
   Maps build these polygons from the cell grid or the 8×8 sub-grid (merged rectangles). */
import { CELL as C } from './data';
import { CODE } from './map';

export interface GridFloor { cols: number; rows: number; grid: Uint8Array; doorOf: Int16Array }

export interface Poly { verts: [number, number][]; door?: number }
export interface FloorCollision { body: Poly[]; bullet: Poly[] }
export type CollisionSet = FloorCollision[];

const EPS = 1e-6;

export function pointInPoly(x: number, y: number, verts: [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = verts.length - 1; i < verts.length; j = i++) {
    const xi = verts[i][0], yi = verts[i][1], xj = verts[j][0], yj = verts[j][1];
    if (((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / ((yj - yi) || EPS) + xi)) inside = !inside;
  }
  return inside;
}

/** Closest point on segment AB to P. */
export function closestOnSeg(px: number, py: number, ax: number, ay: number, bx: number, by: number): { x: number; y: number; d2: number } {
  const abx = bx - ax, aby = by - ay, t = Math.max(0, Math.min(1, ((px - ax) * abx + (py - ay) * aby) / (abx * abx + aby * aby || EPS)));
  const x = ax + abx * t, y = ay + aby * t, dx = px - x, dy = py - y;
  return { x, y, d2: dx * dx + dy * dy };
}

function closestOnPoly(px: number, py: number, verts: [number, number][]) {
  let best = { x: verts[0][0], y: verts[0][1], d2: Infinity };
  for (let i = 0, j = verts.length - 1; i < verts.length; j = i++) {
    const c = closestOnSeg(px, py, verts[j][0], verts[j][1], verts[i][0], verts[i][1]);
    if (c.d2 < best.d2) best = c;
  }
  return best;
}

function live(p: Poly, open?: boolean[]): boolean { return p.door == null || !open || !open[p.door]; }

/** Push a circle out of the given polygons (open doors are skipped). Mutates pos. */
export function resolveCircle(pos: { x: number; y: number }, r: number, polys: Poly[], open?: boolean[]) {
  const r2 = r * r;
  for (let pass = 0; pass < 3; pass++) {
    for (const p of polys) {
      if (!live(p, open) || p.verts.length < 3) continue;
      const c = closestOnPoly(pos.x, pos.y, p.verts);
      const inside = pointInPoly(pos.x, pos.y, p.verts);
      if (!inside && c.d2 >= r2) continue;
      let dx = pos.x - c.x, dy = pos.y - c.y, d2 = dx * dx + dy * dy;
      if (inside) { dx = -dx; dy = -dy; }
      if (d2 < EPS) {
        // centre sits on a vertex/edge: use the outward average of neighbouring edges
        const mid = centroid(p.verts); dx = pos.x - mid.x; dy = pos.y - mid.y; d2 = dx * dx + dy * dy;
        if (d2 < EPS) { dx = 1; dy = 0; d2 = 1; }
      }
      const d = Math.sqrt(d2), need = inside ? r + d : r - d;
      if (need > 0) { pos.x += dx / d * need; pos.y += dy / d * need; }
    }
  }
}

function centroid(verts: [number, number][]) {
  let x = 0, y = 0; for (const v of verts) { x += v[0]; y += v[1]; } return { x: x / verts.length, y: y / verts.length };
}

/** First hit of a segment against the polygons, or null. */
export function rayHit(x0: number, y0: number, x1: number, y1: number, polys: Poly[], open?: boolean[]): { x: number; y: number; t: number } | null {
  let hit: { x: number; y: number; t: number } | null = null;
  for (const p of polys) {
    if (!live(p, open) || p.verts.length < 2) continue;
    for (let i = 0, j = p.verts.length - 1; i < p.verts.length; j = i++) {
      const t = segSeg(x0, y0, x1, y1, p.verts[j][0], p.verts[j][1], p.verts[i][0], p.verts[i][1]);
      if (t != null && (hit == null || t.t < hit.t)) hit = t;
    }
  }
  return hit;
}

function segSeg(ax: number, ay: number, bx: number, by: number, cx: number, cy: number, dx: number, dy: number): { x: number; y: number; t: number } | null {
  const rX = bx - ax, rY = by - ay, sX = dx - cx, sY = dy - cy, den = rX * sY - rY * sX;
  if (Math.abs(den) < 1e-10) return null;
  const t = ((cx - ax) * sY - (cy - ay) * sX) / den, u = ((cx - ax) * rY - (cy - ay) * rX) / den;
  if (t < 0 || t > 1 || u < 0 || u > 1) return null;
  return { x: ax + rX * t, y: ay + rY * t, t };
}

export function rectPoly(x: number, y: number, w: number, h: number, door?: number): Poly {
  const p: Poly = { verts: [[x, y], [x + w, y], [x + w, y + h], [x, y + h]] };
  if (door != null && door >= 0) p.door = door;
  return p;
}

/** Axis-aligned size (w×h) centred on (cx, cy), rotated by `rot` radians. */
export function rotatedRectPoly(cx: number, cy: number, w: number, h: number, rot = 0): Poly {
  const hw = w / 2, hh = h / 2, c = Math.cos(rot), s = Math.sin(rot);
  const corner = (x: number, y: number): [number, number] => [cx + x * c - y * s, cy + x * s + y * c];
  return { verts: [corner(-hw, -hh), corner(hw, -hh), corner(hw, hh), corner(-hw, hh)] };
}

/** Merge same-kind solid cells into rectangles, plus a one-cell-thick frame around the floor. */
export function polysFromGrid(F: GridFloor, kind: 'body' | 'bullet', cellSize = C): Poly[] {
  const { cols, rows, grid, doorOf } = F;
  const solid = (i: number) => {
    if (i < 0) return { on: true, door: -1 };
    const k = grid[i];
    if (kind === 'bullet') {
      if (k === CODE.wall || k === CODE.invis) return { on: true, door: -1 };
      if (k === CODE.door) return { on: true, door: doorOf[i] };
      return { on: false, door: -1 };
    }
    // body: everything a player or zombie cannot walk through (walls, windows, closed doors)
    if (k === CODE.walk || k === CODE.stairs || k === CODE.zspawn || k === CODE.pspawn) return { on: false, door: -1 };
    if (k === CODE.door) return { on: true, door: doorOf[i] };
    return { on: true, door: -1 };
  };
  const used = new Uint8Array(cols * rows);
  const out: Poly[] = [];
  const same = (i: number, door: number) => { const s = solid(i); return s.on && s.door === door; };
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    const i = y * cols + x; if (used[i]) continue;
    const s = solid(i); if (!s.on) continue;
    let w = 1; while (x + w < cols && !used[y * cols + x + w] && same(y * cols + x + w, s.door)) w++;
    let h = 1, grow = true;
    while (grow && y + h < rows) {
      for (let k = 0; k < w; k++) { const j = (y + h) * cols + x + k; if (used[j] || !same(j, s.door)) { grow = false; break; } }
      if (grow) h++;
    }
    for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) used[yy * cols + xx] = 1;
    out.push(rectPoly(x * cellSize, y * cellSize, w * cellSize, h * cellSize, s.door >= 0 ? s.door : undefined));
  }
  // off-map frame so nothing walks out
  const W = cols * cellSize, H = rows * cellSize, b = Math.max(C * 4, cellSize * 4);
  out.push(rectPoly(-b, -b, W + b * 2, b), rectPoly(-b, H, W + b * 2, b), rectPoly(-b, 0, b, H), rectPoly(W, 0, b, H));
  return out;
}

export function buildCollision(floors: GridFloor[], cellSize = C): CollisionSet {
  return floors.map(F => ({ body: polysFromGrid(F, 'body', cellSize), bullet: polysFromGrid(F, 'bullet', cellSize) }));
}
