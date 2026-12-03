/* Keno der Toten — the default big map. Every mechanic shows up: two floors, buyable
   doors, debris, windows, wall buys, four perk machines, power, Pack-a-Lunch, several
   Mystery Box spots, stairs, an open training loop, and dog-friendly yards. */
import { CODE, DEFAULT_LEGEND, Dir, GMap, MapFloor, MapObject, MapStairs } from './map';
import { SUB, subLen } from './subgrid';
import { STARTER_TEXTURES, TEX } from './starter';
import { defaultBox } from './box';
import { PERKS, UPGRADE_COST, CRATE_COST, WEAPONS } from './data';

interface Room { x0: number; y0: number; x1: number; y1: number; floor?: number; wall?: string }
interface FloorSpec {
  name: string;
  rooms: Room[];
  doors?: { name: string; cost: number; tiles: [number, number][] }[];
  windows?: { x: number; y: number; dir: Dir }[];
  obstacles?: [number, number][];
  stairs?: MapStairs[];
  objects?: MapObject[];
  fillOutside?: 'wall' | 'walk';
  paint?: { room?: Room; tex: string; details?: string }[];
}

const COLS = 80, ROWS = 58;

function buildFloor(s: FloorSpec): MapFloor {
  const cells = new Uint8Array(COLS * ROWS);
  const outside = s.fillOutside === 'wall' ? CODE.wall : CODE.walk;
  cells.fill(outside);
  const set = (x: number, y: number, v: number) => { if (x >= 0 && y >= 0 && x < COLS && y < ROWS) cells[y * COLS + x] = v; };
  const INSIDE = 9;
  for (const r of s.rooms) for (let y = r.y0 - 1; y <= r.y1 + 1; y++) for (let x = r.x0 - 1; x <= r.x1 + 1; x++) {
    const inside = x >= r.x0 && x <= r.x1 && y >= r.y0 && y <= r.y1;
    if (inside) set(x, y, INSIDE); else if (cells[y * COLS + x] !== INSIDE) set(x, y, CODE.wall);
  }
  for (let i = 0; i < cells.length; i++) if (cells[i] === INSIDE) cells[i] = CODE.walk;
  // keep a solid perimeter
  for (let x = 0; x < COLS; x++) { set(x, 0, CODE.wall); set(x, ROWS - 1, CODE.wall); }
  for (let y = 0; y < ROWS; y++) { set(0, y, CODE.wall); set(COLS - 1, y, CODE.wall); }
  for (const [x, y] of s.obstacles || []) set(x, y, CODE.wall);
  const f: MapFloor = { name: s.name, cols: COLS, rows: ROWS, bg: null, bgStyle: 'placeholder', cells, windows: [], doors: [], stairs: s.stairs || [], objects: s.objects || [] };
  for (const w of s.windows || []) { set(w.x, w.y, CODE.window); f.windows.push({ cells: [[w.x, w.y]], dir: w.dir }); }
  for (const d of s.doors || []) { d.tiles.forEach(([x, y]) => set(x, y, CODE.door)); f.doors.push({ cells: d.tiles, cost: d.cost, name: d.name }); }
  for (const st of f.stairs) for (let y = st.y; y < st.y + st.h; y++) for (let x = st.x; x < st.x + st.w; x++) set(x, y, CODE.stairs);
  // paint
  const paint = new Uint16Array(subLen(COLS, ROWS));
  const stamp = (x0: number, y0: number, x1: number, y1: number, id: number) => {
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      if (x < 0 || y < 0 || x >= COLS || y >= ROWS) continue;
      const bx = x * SUB, by = y * SUB, stride = COLS * SUB;
      for (let sy = 0; sy < SUB; sy++) paint.fill(id, (by + sy) * stride + bx, (by + sy) * stride + bx + SUB);
    }
  };
  // default yard / floor
  const yard = TEX.grass || 1, path = TEX.dirt || 1;
  if (s.fillOutside !== 'wall') stamp(1, 1, COLS - 2, ROWS - 2, yard);
  for (const p of s.paint || []) {
    if (p.room) stamp(p.room.x0, p.room.y0, p.room.x1, p.room.y1, TEX[p.tex] || 1);
  }
  f.paintSub = paint;
  return f;
}

export function kenoMap(): GMap {
  const spawn: Room = { x0: 30, y0: 41, x1: 50, y1: 51 };
  const foyer: Room = { x0: 30, y0: 29, x1: 50, y1: 39 };
  const court: Room = { x0: 16, y0: 8, x1: 61, y1: 26 };
  const power: Room = { x0: 6, y0: 10, x1: 14, y1: 26 };
  const alley: Room = { x0: 6, y0: 29, x1: 28, y1: 51 };
  const lounge: Room = { x0: 52, y0: 29, x1: 73, y1: 51 };
  const back: Room = { x0: 63, y0: 8, x1: 73, y1: 26 };
  const hall: Room = { x0: 20, y0: 10, x1: 60, y1: 40 };
  const pap: Room = { x0: 62, y0: 14, x1: 73, y1: 32 };
  const landing: Room = { x0: 54, y0: 22, x1: 60, y1: 28 };

  const stairs: MapStairs = { x: 56, y: 24, w: 3, h: 3, dir: 'n', to: 1, manual: true };

  // fountain / training island in the courtyard
  const fountain: [number, number][] = [];
  for (let y = 14; y <= 20; y++) for (let x = 34; x <= 46; x++) {
    const edge = x === 34 || x === 46 || y === 14 || y === 20;
    if (edge) fountain.push([x, y]);
  }
  // a few pillars as chokepoint flavour
  const pillars: [number, number][] = [[24, 16], [24, 20], [54, 16], [54, 20], [40, 17]];
  // alley crates / debris piles (solid)
  const alleyJunk: [number, number][] = [[10, 36], [11, 36], [18, 44], [22, 32]];
  // lounge furniture
  const loungeJunk: [number, number][] = [[58, 36], [59, 36], [58, 37], [66, 42], [67, 42]];

  const gun = (x: number, y: number, weapon: string): MapObject => {
    const d = WEAPONS[weapon]; return { t: 'gun', x, y, weapon, cost: d?.cost || 1000, ammo: Math.ceil((d?.cost || 1000) / 2) };
  };
  const perk = (x: number, y: number, id: string, power = false): MapObject => (
    { t: 'perk', x, y, perk: id, cost: PERKS[id]?.cost || 2000, power }
  );

  const ground = buildFloor({
    name: 'Stalls',
    rooms: [spawn, foyer, court, power, alley, lounge, back],
    obstacles: [...fountain, ...pillars, ...alleyJunk, ...loungeJunk],
    windows: [
      // spawn — two windows, as requested
      { x: 35, y: 52, dir: 's' }, { x: 36, y: 52, dir: 's' },
      { x: 44, y: 52, dir: 's' }, { x: 45, y: 52, dir: 's' },
      // alley
      { x: 5, y: 34, dir: 'w' }, { x: 5, y: 42, dir: 'w' }, { x: 5, y: 48, dir: 'w' },
      { x: 12, y: 52, dir: 's' }, { x: 20, y: 52, dir: 's' },
      // lounge
      { x: 74, y: 34, dir: 'e' }, { x: 74, y: 42, dir: 'e' }, { x: 74, y: 48, dir: 'e' },
      { x: 58, y: 52, dir: 's' }, { x: 68, y: 52, dir: 's' },
      // courtyard north (open, dog-friendly)
      { x: 22, y: 7, dir: 'n' }, { x: 30, y: 7, dir: 'n' }, { x: 40, y: 7, dir: 'n' }, { x: 50, y: 7, dir: 'n' }, { x: 58, y: 7, dir: 'n' },
      // power
      { x: 5, y: 16, dir: 'w' }, { x: 5, y: 22, dir: 'w' },
      // backstage
      { x: 68, y: 7, dir: 'n' }, { x: 74, y: 14, dir: 'e' }, { x: 74, y: 22, dir: 'e' }
    ],
    doors: [
      { name: 'Foyer doors', cost: 750, tiles: [[38, 40], [39, 40], [40, 40], [41, 40]] },
      { name: 'Courtyard gates', cost: 1250, tiles: [[38, 28], [39, 28], [40, 28], [41, 28]] },
      { name: 'Side alley', cost: 1000, tiles: [[29, 33], [29, 34], [29, 35]] },
      { name: 'Lounge doors', cost: 1000, tiles: [[51, 33], [51, 34], [51, 35]] },
      { name: 'Boiler debris', cost: 1500, tiles: [[15, 16], [15, 17], [15, 18]] },
      { name: 'Backstage debris', cost: 1500, tiles: [[66, 28], [67, 28], [68, 28]] },
      { name: 'Service passage', cost: 1750, tiles: [[62, 16], [62, 17], [62, 18]] }
    ],
    stairs: [stairs],
    objects: [
      { t: 'pspawn', x: 40, y: 46 },
      gun(32, 46, 'm14'),
      gun(48, 46, 'olympia'),
      perk(32, 50, 'secondwind', false),
      { t: 'crate', x: 40, y: 34 },
      { t: 'crate', x: 24, y: 12 },
      { t: 'crate', x: 12, y: 40 },
      { t: 'crate', x: 68, y: 36 },
      perk(54, 48, 'quickhands', false),
      perk(66, 12, 'ironhide', true),
      perk(70, 12, 'rapidpulse', true),
      { t: 'power', x: 10, y: 18, cost: 0 },
      gun(20, 10, 'mp5k'),
      gun(70, 48, 'ak74u')
    ],
    paint: [
      { room: spawn, tex: 'carpet_red' },
      { room: foyer, tex: 'carpet_gold' },
      { room: court, tex: 'stone' },
      { room: power, tex: 'concrete' },
      { room: alley, tex: 'dirt' },
      { room: lounge, tex: 'oak' },
      { room: back, tex: 'plank_vert' }
    ]
  });

  const upStairs: MapStairs = { ...stairs, to: 0, dir: 's', manual: true };
  const upper = buildFloor({
    name: 'Keno hall',
    fillOutside: 'wall',
    rooms: [hall, pap, landing],
    obstacles: [
      // keno tables / pillars, leaving a training loop around the hall
      [30, 20], [31, 20], [32, 20], [30, 21], [31, 21],
      [48, 20], [49, 20], [50, 20], [48, 21], [49, 21],
      [38, 28], [39, 28], [40, 28], [41, 28],
      [28, 32], [50, 32]
    ],
    windows: [
      { x: 24, y: 9, dir: 'n' }, { x: 32, y: 9, dir: 'n' }, { x: 40, y: 9, dir: 'n' }, { x: 48, y: 9, dir: 'n' }, { x: 56, y: 9, dir: 'n' },
      { x: 19, y: 16, dir: 'w' }, { x: 19, y: 24, dir: 'w' }, { x: 19, y: 32, dir: 'w' },
      { x: 24, y: 41, dir: 's' }, { x: 40, y: 41, dir: 's' }, { x: 56, y: 41, dir: 's' },
      { x: 74, y: 20, dir: 'e' }, { x: 74, y: 28, dir: 'e' }
    ],
    doors: [
      { name: 'Pack-a-Lunch door', cost: 1750, tiles: [[61, 20], [61, 21], [61, 22]] }
    ],
    stairs: [upStairs],
    objects: [
      { t: 'crate', x: 40, y: 16 },
      { t: 'bench', x: 68, y: 22, cost: UPGRADE_COST, power: true },
      gun(24, 12, 'commando'),
      gun(56, 12, 'm16')
    ],
    paint: [
      { room: hall, tex: 'carpet_red' },
      { room: pap, tex: 'metal' },
      { room: landing, tex: 'stage' }
    ]
  });
  // landing cells already stairs via stairs list
  // punch a 2-cell walk strip outside upper windows so dogs/zombies can spawn
  const setU = (x: number, y: number, v: number) => { if (x > 0 && y > 0 && x < COLS - 1 && y < ROWS - 1) upper.cells[y * COLS + x] = v; };
  for (const w of upper.windows) {
    const cell = w.cells[0]; if (!cell) continue;
    const dx = w.dir === 'e' ? 1 : w.dir === 'w' ? -1 : 0, dy = w.dir === 's' ? 1 : w.dir === 'n' ? -1 : 0;
    setU(cell[0] + dx, cell[1] + dy, CODE.walk); setU(cell[0] + dx * 2, cell[1] + dy * 2, CODE.walk);
  }

  return {
    format: 'groanyard-map', version: 1, name: 'Keno der Toten', cellPx: 40, legend: { ...DEFAULT_LEGEND },
    floors: [ground, upper], builtin: true,
    textures: STARTER_TEXTURES,
    box: { ...defaultBox(), cost: CRATE_COST }
  };
}
