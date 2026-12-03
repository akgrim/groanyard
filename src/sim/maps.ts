/* Built-in maps, made from rooms so they are easy to read and change. They produce the same
   "groanyard-map" format the editor exports, so custom maps and built-in maps share every rule. */
import { CODE, DEFAULT_LEGEND, Dir, GMap, MapFloor, MapObject, MapStairs } from './map';
import { kenoMap } from './keno';
export { kenoMap } from './keno';

interface Room { x0: number; y0: number; x1: number; y1: number }
interface FloorSpec {
  name: string;
  rooms: Room[];
  doors?: { name: string; cost: number; tiles: [number, number][] }[];
  windows?: { x: number; y: number; dir: Dir }[];
  obstacles?: [number, number][];
  stairs?: MapStairs[];
  objects?: MapObject[];
}

function buildFloor(cols: number, rows: number, s: FloorSpec): MapFloor {
  const cells = new Uint8Array(cols * rows);
  const set = (x: number, y: number, v: number) => { if (x >= 0 && y >= 0 && x < cols && y < rows) cells[y * cols + x] = v; };
  const INSIDE = 9;
  for (const r of s.rooms) for (let y = r.y0 - 1; y <= r.y1 + 1; y++) for (let x = r.x0 - 1; x <= r.x1 + 1; x++) {
    const inside = x >= r.x0 && x <= r.x1 && y >= r.y0 && y <= r.y1;
    if (inside) set(x, y, INSIDE); else if (cells[y * cols + x] !== INSIDE) set(x, y, CODE.wall);
  }
  for (let i = 0; i < cells.length; i++) if (cells[i] === INSIDE) cells[i] = CODE.walk;
  for (const [x, y] of s.obstacles || []) set(x, y, CODE.wall);
  const f: MapFloor = { name: s.name, cols, rows, bg: null, bgStyle: 'placeholder', cells, windows: [], doors: [], stairs: s.stairs || [], objects: s.objects || [] };
  for (const w of s.windows || []) { set(w.x, w.y, CODE.window); f.windows.push({ cells: [[w.x, w.y]], dir: w.dir }); }
  for (const d of s.doors || []) { d.tiles.forEach(([x, y]) => set(x, y, CODE.door)); f.doors.push({ cells: d.tiles, cost: d.cost, name: d.name }); }
  for (const st of f.stairs) for (let y = st.y; y < st.y + st.h; y++) for (let x = st.x; x < st.x + st.w; x++) set(x, y, CODE.stairs);
  return f;
}

/** The House: the PocketOS Groanyard map, ported 1:1. */
export function houseMap(): GMap {
  const f = buildFloor(29, 23, {
    name: 'Ground floor',
    rooms: [{ x0: 3, y0: 10, x1: 13, y1: 19 }, { x0: 15, y0: 10, x1: 25, y1: 19 }, { x0: 3, y0: 3, x1: 13, y1: 8 }, { x0: 15, y0: 3, x1: 25, y1: 8 }],
    obstacles: [[6, 12], [10, 16], [18, 13], [19, 13], [20, 13], [18, 14], [19, 14], [20, 14], [6, 5], [10, 6], [18, 6], [19, 6]],
    windows: [
      { x: 2, y: 13, dir: 'w' }, { x: 2, y: 17, dir: 'w' }, { x: 6, y: 20, dir: 's' }, { x: 11, y: 20, dir: 's' },
      { x: 18, y: 20, dir: 's' }, { x: 23, y: 20, dir: 's' }, { x: 26, y: 13, dir: 'e' }, { x: 26, y: 17, dir: 'e' },
      { x: 6, y: 2, dir: 'n' }, { x: 11, y: 2, dir: 'n' }, { x: 2, y: 5, dir: 'w' }, { x: 19, y: 2, dir: 'n' }, { x: 23, y: 2, dir: 'n' }, { x: 26, y: 5, dir: 'e' }
    ],
    doors: [
      { name: 'Garage door', cost: 750, tiles: [[14, 14], [14, 15]] },
      { name: 'Junk pile', cost: 1000, tiles: [[7, 9], [8, 9]] },
      { name: 'Rolling shutter', cost: 1250, tiles: [[20, 9], [21, 9]] },
      { name: 'Vine tangle', cost: 1000, tiles: [[14, 5], [14, 6]] }
    ],
    objects: [
      { t: 'gun', x: 5, y: 10, weapon: 'longtom', cost: 500, ammo: 250 },
      { t: 'gun', x: 13, y: 18, weapon: 'buzzline', cost: 1000, ammo: 500 },
      { t: 'perk', x: 3, y: 10, perk: 'secondwind', cost: 1500 },
      { t: 'gun', x: 25, y: 11, weapon: 'barndoor', cost: 1200, ammo: 600 },
      { t: 'perk', x: 21, y: 19, perk: 'quickhands', cost: 2000 },
      { t: 'perk', x: 3, y: 3, perk: 'ironhide', cost: 2500 },
      { t: 'crate', x: 9, y: 3 },
      { t: 'gun', x: 16, y: 8, weapon: 'rivet', cost: 1400, ammo: 700 },
      { t: 'perk', x: 25, y: 8, perk: 'rapidpulse', cost: 2000, power: true },
      { t: 'bench', x: 17, y: 3, cost: 5000, power: true },
      { t: 'power', x: 24, y: 19, cost: 0 },
      { t: 'pspawn', x: 8, y: 15 }
    ]
  });
  return { format: 'groanyard-map', version: 1, name: 'The House', cellPx: 40, legend: { ...DEFAULT_LEGEND }, floors: [f], builtin: true };
}

/** Cinder Farm: a bigger two-floor map. The kitchen stairs lead up to the hay loft. */
export function farmMap(): GMap {
  const W = 42, H = 34, ox = 1, oy = 2;
  const R = (x0: number, y0: number, x1: number, y1: number): Room => ({ x0: x0 + ox, y0: y0 + oy, x1: x1 + ox, y1: y1 + oy });
  const P = (x: number, y: number): [number, number] => [x + ox, y + oy];
  const Wn = (x: number, y: number, dir: Dir) => ({ x: x + ox, y: y + oy, dir });
  const O = (o: MapObject): MapObject => ({ ...o, x: o.x + ox, y: o.y + oy });
  const stairs: MapStairs = { x: 13 + ox, y: 13 + oy, w: 2, h: 3, dir: 'n', to: 1 };
  const ground = buildFloor(W, H, {
    name: 'Farmhouse',
    rooms: [R(4, 12, 15, 21), R(17, 12, 35, 25), R(17, 3, 35, 10), R(4, 23, 15, 27)],
    obstacles: [P(8, 16), P(9, 16), P(22, 18), P(23, 18), P(22, 19), P(23, 19), P(29, 14), P(30, 14), P(29, 15), P(30, 15), P(20, 6), P(30, 5), P(31, 5)],
    windows: [Wn(3, 14, 'w'), Wn(3, 19, 'w'), Wn(7, 11, 'n'), Wn(11, 11, 'n'), Wn(36, 15, 'e'), Wn(36, 21, 'e'), Wn(21, 26, 's'), Wn(30, 26, 's'),
      Wn(21, 2, 'n'), Wn(31, 2, 'n'), Wn(36, 6, 'e'), Wn(3, 25, 'w'), Wn(10, 28, 's')],
    doors: [
      { name: 'Barn door', cost: 750, tiles: [P(16, 16), P(16, 17)] },
      { name: 'Junk pile', cost: 1000, tiles: [P(8, 22), P(9, 22)] },
      { name: 'Rolling shutter', cost: 1250, tiles: [P(25, 11), P(26, 11)] }
    ],
    stairs: [stairs],
    objects: [
      O({ t: 'gun', x: 5, y: 12, weapon: 'longtom', cost: 500, ammo: 250 }),
      O({ t: 'perk', x: 4, y: 21, perk: 'secondwind', cost: 1500 }),
      O({ t: 'gun', x: 35, y: 13, weapon: 'buzzline', cost: 1000, ammo: 500 }),
      O({ t: 'gun', x: 18, y: 25, weapon: 'barndoor', cost: 1200, ammo: 600 }),
      O({ t: 'perk', x: 33, y: 25, perk: 'quickhands', cost: 2000 }),
      O({ t: 'crate', x: 27, y: 25 }),
      O({ t: 'crate', x: 24, y: 3 }),
      O({ t: 'crate', x: 5, y: 27 }),
      O({ t: 'gun', x: 34, y: 10, weapon: 'rivet', cost: 1400, ammo: 700 }),
      O({ t: 'perk', x: 18, y: 3, perk: 'rapidpulse', cost: 2000, power: true }),
      O({ t: 'bench', x: 28, y: 3, cost: 5000, power: true }),
      O({ t: 'power', x: 35, y: 4, cost: 0 }),
      O({ t: 'pspawn', x: 9, y: 19 })
    ]
  });
  const loft = buildFloor(W, H, {
    name: 'Hay loft',
    rooms: [R(4, 12, 15, 21)],
    obstacles: [P(6, 14), P(7, 14), P(9, 19)],
    windows: [Wn(6, 11, 'n'), Wn(3, 17, 'w'), Wn(16, 19, 'e')],
    stairs: [],
    objects: [
      O({ t: 'perk', x: 4, y: 12, perk: 'ironhide', cost: 2500 }),
      O({ t: 'gun', x: 15, y: 21, weapon: 'rivet', cost: 1400, ammo: 700 })
    ]
  });
  // the stairs landing on the loft (stairs are listed once, on the lower floor, like the editor does)
  for (let y = stairs.y; y < stairs.y + stairs.h; y++) for (let x = stairs.x; x < stairs.x + stairs.w; x++) loft.cells[y * W + x] = CODE.stairs;
  return { format: 'groanyard-map', version: 1, name: 'Cinder Farm', cellPx: 40, legend: { ...DEFAULT_LEGEND }, floors: [ground, loft], builtin: true };
}

export const BUILTIN_MAPS: { id: string; make: () => GMap; blurb: string }[] = [
  { id: 'keno', make: kenoMap, blurb: 'Keno der Toten. A big two-floor spoof: spawn windows, buyable doors, perks, the box, Pack-a-Lunch, and a training loop.' },
  { id: 'farm', make: farmMap, blurb: 'Bigger, two floors. The kitchen stairs go up to the hay loft.' },
  { id: 'house', make: houseMap, blurb: 'The original PocketOS house. Four rooms, tight and fast.' }
];
