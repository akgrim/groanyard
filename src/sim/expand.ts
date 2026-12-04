/* Grow a map in any direction by one map-sized chunk (item U). Every floor grows together, so stairs keep lining up.
   Growing west or north shifts everything already on the map (cells, 8x8 logic + paint, windows, doors, stairs,
   objects, traps, props, the background picture) by the chunk, so nothing moves relative to the walls. */
import type { GMap, MapFloor } from './map';
import { CELL as C } from './data';
import { SUB_N } from './subgrid';

export type ExpandDir = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw';
export const EXPAND_DIRS: ExpandDir[] = ['nw', 'n', 'ne', 'w', 'e', 'sw', 's', 'se'];
export const MAX_SIDE = 512;

/** The chunk size: the size the map was first made at (saved on the map), else its current size. */
export function chunkOf(map: GMap): { cols: number; rows: number } {
  const c = (map as any).chunk;
  if (c && c.cols > 0 && c.rows > 0) return { cols: c.cols | 0, rows: c.rows | 0 };
  return { cols: map.floors[0].cols, rows: map.floors[0].rows };
}

/** How the map grows for a direction: new size and the shift of existing content (in cells). */
export function expandPlan(map: GMap, dir: ExpandDir) {
  const ch = chunkOf(map), f0 = map.floors[0];
  const addW = dir.includes('w') ? ch.cols : 0, addE = dir.includes('e') ? ch.cols : 0;
  const addN = dir.includes('n') ? ch.rows : 0, addS = dir.includes('s') ? ch.rows : 0;
  const cols = f0.cols + addW + addE, rows = f0.rows + addN + addS;
  return { cols, rows, ox: addW, oy: addN, ok: cols <= MAX_SIDE && rows <= MAX_SIDE };
}

function moveFloor(f: MapFloor, cols: number, rows: number, ox: number, oy: number) {
  const oc = f.cols, or = f.rows;
  const cells = new Uint8Array(cols * rows);
  for (let y = 0; y < or; y++) for (let x = 0; x < oc; x++) cells[(y + oy) * cols + x + ox] = f.cells[y * oc + x];
  const moveSub = <T extends Uint8Array | Uint16Array>(src: T, make: (n: number) => T) => {
    const n = make(cols * rows * SUB_N);
    for (let y = 0; y < or; y++) for (let x = 0; x < oc; x++) { const a = (y * oc + x) * SUB_N; n.set(src.subarray(a, a + SUB_N) as any, ((y + oy) * cols + x + ox) * SUB_N); }
    return n;
  };
  if (f.logicSub && f.logicSub.length === oc * or * SUB_N) f.logicSub = moveSub(f.logicSub, n => new Uint8Array(n)); else f.logicSub = undefined;
  if (f.paintSub && f.paintSub.length === oc * or * SUB_N) f.paintSub = moveSub(f.paintSub, n => new Uint16Array(n)); else f.paintSub = undefined;
  f.cells = cells;
  const mc = (c: [number, number]): [number, number] => [c[0] + ox, c[1] + oy];
  f.windows = f.windows.map(w => ({ ...w, cells: w.cells.map(mc) }));
  f.doors = f.doors.map(d => ({ ...d, cells: d.cells.map(mc) }));
  f.stairs = f.stairs.map(s => ({ ...s, x: s.x + ox, y: s.y + oy }));
  f.objects = f.objects.map(o => ({ ...o, x: o.x + ox, y: o.y + oy, ...(o.pads ? { pads: o.pads.map(([pf, px, py]) => [pf, px + ox, py + oy] as [number, number, number]) } : {}) }));
  if (f.traps) f.traps = f.traps.map(t => ({ ...t, x: t.x + ox, y: t.y + oy }));
  if (f.props) f.props = f.props.map(p => ({ ...p, x: p.x + ox * C, y: p.y + oy * C, ...((p as any).verts ? { verts: (p as any).verts.map((v: number[]) => [v[0] + ox * C, v[1] + oy * C]) } : {}) }));
  // the background picture keeps covering exactly the area it covered before
  if (f.bg) { const r = f.bgRect || [0, 0, oc, or]; f.bgRect = [r[0] + ox, r[1] + oy, r[2], r[3]]; }
  f.cols = cols; f.rows = rows;
}

/** Grow every floor of the map one chunk toward `dir`. Returns the shift applied to existing content, or null if too big. */
export function expandMap(map: GMap, dir: ExpandDir): { ox: number; oy: number; cols: number; rows: number } | null {
  const plan = expandPlan(map, dir); if (!plan.ok) return null;
  if (!(map as any).chunk) (map as any).chunk = chunkOf(map);
  // floors of different sizes are first made the size of the ground floor (they all share one grid)
  for (const f of map.floors) {
    const tc = map.floors[0].cols, tr = map.floors[0].rows;
    if (f.cols !== tc || f.rows !== tr) moveFloor(f, Math.max(tc, f.cols), Math.max(tr, f.rows), 0, 0);
  }
  for (const f of map.floors) moveFloor(f, plan.cols, plan.rows, plan.ox, plan.oy);
  return { ox: plan.ox, oy: plan.oy, cols: plan.cols, rows: plan.rows };
}
