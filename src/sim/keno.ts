/* Keno der Toten — the default big map, laid out like a Kino der Toten spoof: start in
   the lobby, buy the side halls to reach the stage power switch, power opens the theater
   curtain and the Pack-a-Lunch teleporter, Gas Gremlins join the horde, and electric
   traps sit in the doorways. Dog rounds, four perks, box spots, and a training loop too. */
import { CODE, DEFAULT_LEGEND, Dir, GMap, MapFloor, MapObject, MapStairs } from './map';
import { SUB, subLen } from './subgrid';
import { STARTER_TEXTURES, TEX } from './starter';
import { defaultBox } from './box';
import { MapProp, cellProp } from './props';
import { defaultEgg } from './egg';
import { defaultFeel } from './feels';
import { PERKS, UPGRADE_COST, CRATE_COST, WEAPONS } from './data';

interface Room { x0: number; y0: number; x1: number; y1: number; floor?: number; wall?: string }
interface FloorSpec {
  name: string;
  rooms: Room[];
  doors?: { name: string; cost: number; tiles: [number, number][]; power?: boolean }[];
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
  for (const d of s.doors || []) { d.tiles.forEach(([x, y]) => set(x, y, CODE.door)); f.doors.push({ cells: d.tiles, cost: d.cost, name: d.name, ...(d.power ? { power: true as const } : {}) }); }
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
  // Foyer balcony stairs: after the curtain opens, this is on the main path up to Keno hall.
  const foyerStairs: MapStairs = { x: 47, y: 30, w: 3, h: 3, dir: 'n', to: 1, manual: true };

  // fountain / training island in the courtyard
  const fountain: [number, number][] = [];
  for (let y = 14; y <= 20; y++) for (let x = 34; x <= 46; x++) {
    const edge = x === 34 || x === 46 || y === 14 || y === 20;
    const secret = y === 20 && x >= 39 && x <= 41; // hidden gap into the fountain
    if (edge && !secret) fountain.push([x, y]);
  }
  // a few pillars as chokepoint flavour
  const pillars: [number, number][] = [[24, 16], [24, 20], [54, 16], [54, 20], [40, 17], [28, 12], [50, 12], [20, 22], [58, 22]];

  // Room shaping: not every room is a rectangle. Counters, alcoves, and debris
  // cut corners and break up the lobby, alley, lounge, and hall, leaving nav paths open.
  const filler: [number, number][] = [
    // spawn desk / ticket counter (south-east of start, leaves walk around it)
    [45, 49], [46, 49], [47, 49], [48, 49], [49, 49], [49, 50],
    // spawn north-west alcove
    [31, 42], [31, 43], [32, 42],
    // foyer rounded / cut corners
    [31, 30], [31, 31], [49, 30], [49, 31],
    [31, 38], [32, 38], [48, 38], [49, 38],
    // alley crates / corners
    [7, 30], [8, 30], [7, 31],
    [7, 50], [8, 50], [7, 49],
    [26, 50], [27, 50], [27, 49],
    // lounge bar / counters
    [54, 31], [55, 31], [56, 31], [57, 31],
    [72, 31], [72, 32], [71, 31],
    [54, 50], [55, 50],
    // boiler / power nook
    [7, 11], [8, 11], [7, 12],
    [13, 11], [13, 12],
    // backstage crates
    [64, 9], [65, 9], [72, 9], [72, 10],
    // upper hall extra pillars / angled corners
  ];

  const gun = (x: number, y: number, weapon: string): MapObject => {
    const d = WEAPONS[weapon]; return { t: 'gun', x, y, weapon, cost: d?.cost || 1000, ammo: Math.ceil((d?.cost || 1000) / 2) };
  };
  const perk = (x: number, y: number, id: string, power = false): MapObject => (
    { t: 'perk', x, y, perk: id, cost: PERKS[id]?.cost || 2000, power }
  );

  const ground = buildFloor({
    name: 'Stalls',
    rooms: [spawn, foyer, court, power, alley, lounge, back],
    obstacles: [...fountain, ...pillars, ...filler],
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
      { name: 'Theater curtain', cost: 0, power: true, tiles: [[38, 40], [39, 40], [40, 40], [41, 40]] },
      { name: 'Courtyard gates', cost: 1250, tiles: [[38, 27], [39, 27], [40, 27], [41, 27], [38, 28], [39, 28], [40, 28], [41, 28]] },
      { name: 'Alley door', cost: 750, tiles: [[29, 44], [29, 45], [29, 46]] },
      { name: 'Lounge door', cost: 750, tiles: [[51, 44], [51, 45], [51, 46]] },
      { name: 'Side alley', cost: 1000, tiles: [[29, 33], [29, 34], [29, 35]] },
      { name: 'Lounge hall', cost: 1000, tiles: [[51, 33], [51, 34], [51, 35]] },
      { name: 'Alley to theater', cost: 1250, tiles: [[18, 27], [19, 27], [20, 27], [18, 28], [19, 28], [20, 28]] },
      { name: 'Dressing passage', cost: 1250, tiles: [[54, 27], [55, 27], [56, 27], [54, 28], [55, 28], [56, 28]] },
      { name: 'Boiler debris', cost: 1500, tiles: [[15, 16], [15, 17], [15, 18]] },
      { name: 'Backstage debris', cost: 1500, tiles: [[66, 27], [67, 27], [68, 27], [66, 28], [67, 28], [68, 28]] },
      { name: 'Service passage', cost: 1750, tiles: [[62, 16], [62, 17], [62, 18]] }
    ],
    stairs: [stairs, foyerStairs],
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
      { t: 'power', x: 70, y: 16, cost: 0 },
      { t: 'tel', x: 66, y: 14 },
      { t: 'pad', x: 37, y: 46 },
      gun(20, 10, 'mp5k'),
      gun(70, 20, 'm16'),
      gun(70, 48, 'ak74u'),
      { t: 'trap', x: 38, y: 40, dir: 'e', span: 4, cost: 1000 },
      { t: 'trap', x: 29, y: 33, dir: 's', span: 3, cost: 1000 },
      { t: 'trap', x: 51, y: 33, dir: 's', span: 3, cost: 1000 }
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
  const upFoyerStairs: MapStairs = { ...foyerStairs, to: 0, dir: 's', manual: true };
  const upper = buildFloor({
    name: 'Keno hall',
    fillOutside: 'wall',
    rooms: [hall, landing],
    obstacles: [
      // keno tables / pillars, leaving a training loop around the hall
      [30, 20], [31, 20], [32, 20], [30, 21], [31, 21],
      [48, 20], [49, 20], [50, 20], [48, 21], [49, 21],
      [38, 28], [39, 28], [40, 28], [41, 28],
      [28, 32], [50, 32],
      // cut corners and alcoves so the hall is not a clean rectangle
      [21, 11], [21, 12], [22, 11],
      [58, 11], [59, 11], [59, 12],
      [21, 39], [22, 39], [21, 38],
      [58, 39], [59, 39], [59, 38],
      [34, 14], [44, 14]
    ],
    windows: [
      { x: 24, y: 9, dir: 'n' }, { x: 32, y: 9, dir: 'n' }, { x: 40, y: 9, dir: 'n' }, { x: 48, y: 9, dir: 'n' }, { x: 56, y: 9, dir: 'n' },
      { x: 19, y: 16, dir: 'w' }, { x: 19, y: 24, dir: 'w' }, { x: 19, y: 32, dir: 'w' },
      { x: 24, y: 41, dir: 's' }, { x: 40, y: 41, dir: 's' }, { x: 56, y: 41, dir: 's' },
      { x: 74, y: 20, dir: 'e' }, { x: 74, y: 28, dir: 'e' }
    ],
    doors: [],
    stairs: [upStairs, upFoyerStairs],
    objects: [
      { t: 'crate', x: 40, y: 16 },
      gun(24, 12, 'commando'),
      { t: 'trap', x: 38, y: 32, dir: 'e', span: 4, cost: 1000 }
    ],
    paint: [
      { room: hall, tex: 'carpet_red' },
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

  ground.props = dressGround();
  upper.props = dressUpper();
  // Meteor-wright rocks: fountain secret, boiler nook, upper hall behind a keno table
  ground.objects.push({ t: 'egg', x: 42, y: 17 }, { t: 'egg', x: 8, y: 12 });
  ground.objects.push({ t: 'clay', x: 16, y: 48, cost: 1000 }, { t: 'sticky', x: 68, y: 46, cost: 750 }, { t: 'howie', x: 10, y: 36, cost: 3000 });
  // Film Feels — hidden, away from the Meteor-wright rocks
  ground.objects.push({ t: 'feel', x: 49, y: 50 }, { t: 'feel', x: 71, y: 50 });
  upper.objects.push({ t: 'egg', x: 34, y: 22 }, { t: 'feel', x: 22, y: 38 });


  const projRoom: Room = { x0: 10, y0: 8, x1: 36, y1: 22 };
  const projPit: Room = { x0: 10, y0: 26, x1: 36, y1: 44 };
  const sideRoom: Room = { x0: 50, y0: 8, x1: 64, y1: 20 };
  const projector = buildFloor({
    name: 'Projector room',
    fillOutside: 'wall',
    rooms: [projRoom, projPit, sideRoom],
    objects: [
      { t: 'bench', x: 18, y: 12, cost: UPGRADE_COST, power: true },
      { t: 'nade', x: 30, y: 12, cost: 500 },
      { t: 'pit', x: 23, y: 34 },
      { t: 'side', x: 57, y: 14 }
    ],
    paint: [
      { room: projRoom, tex: 'metal' },
      { room: projPit, tex: 'concrete' },
      { room: sideRoom, tex: 'stage' }
    ]
  });
  // a second row of window cells so the opening reads as a long viewing slit
  const setP = (x: number, y: number, v: number) => { if (x > 0 && y > 0 && x < COLS - 1 && y < ROWS - 1) projector.cells[y * COLS + x] = v; };
  // glass slit: window cells block bodies, bullets/nades pass, and they are NOT registered as climb/board windows
  for (let x = 16; x <= 30; x++) { setP(x, 23, CODE.window); setP(x, 24, CODE.window); setP(x, 25, CODE.window); }

  return {
    format: 'groanyard-map', version: 1, name: 'Keno der Toten', cellPx: 40, legend: { ...DEFAULT_LEGEND },
    floors: [ground, upper, projector], builtin: true,
    textures: STARTER_TEXTURES,
    box: { ...defaultBox(), cost: CRATE_COST },
    egg: { ...defaultEgg(), need: 3 },
    feel: { ...defaultFeel(), need: 3 },
    power: { consequence: 'gremlin' }
  };
}

const P = (kind: string, x: number, y: number, rot = 0, scale = 1): MapProp => cellProp(kind, x, y, rot, scale);

function dressGround(): MapProp[] {
  const a: MapProp[] = [];
  const many = (kind: string, spots: [number, number, number?, number?][]) => {
    for (const [x, y, r, s] of spots) a.push(P(kind, x, y, r || 0, s || 1));
  };
  // spawn room — keep the centre and window-front clear
  many('carpet', [[35, 48], [45, 48]]);
  many('chair', [[33, 43], [47, 43, Math.PI]]);
  many('desk', [[36, 42]]);
  many('papers', [[37, 44], [44, 49]]);
  many('lamp', [[31, 42], [49, 42]]);
  // foyer
  many('rug', [[40, 34]]);
  many('piano', [[32, 31]]);
  many('chair', [[33, 33], [47, 36, 0.4]]);
  many('lamp', [[31, 38], [49, 38]]);
  many('crack', [[35, 36], [44, 32]]);
  // courtyard / training loop — decorate edges, leave the ring around the fountain open
  many('bush', [[18, 10], [20, 24], [58, 10], [59, 24], [26, 9], [52, 9]]);
  many('rock', [[22, 25], [60, 22], [17, 18]]);
  many('lamp', [[28, 12], [50, 12], [28, 24], [50, 24]]);
  many('sandbag', [[26, 18, Math.PI / 2], [52, 18, Math.PI / 2]]);
  many('grime', [[30, 16], [48, 22], [20, 20]]);
  many('dirt_patch', [[18, 22], [60, 14]]);
  many('puddle', [[36, 18]]); // inside fountain, flavour
  // power / boiler
  many('barrel', [[7, 12], [8, 14], [13, 24], [7, 24]]);
  many('crate_wood', [[13, 12], [12, 24]]);
  many('shelf', [[7, 20, Math.PI / 2]]);
  many('debris', [[8, 22], [13, 20]]);
  // alley
  many('barrel', [[8, 32], [10, 36], [18, 44], [22, 32], [8, 48]]);
  many('crate_wood', [[11, 36], [12, 37], [20, 33], [24, 48]]);
  many('fence', [[8, 30], [16, 50, 0, 1.1]]);
  many('debris', [[14, 40], [22, 46], [9, 44]]);
  many('wreck', [[16, 36, 0.2]]);
  many('glass', [[18, 38]]);
  // lounge
  many('couch', [[58, 32], [70, 46, Math.PI]]);
  many('chair', [[60, 36], [64, 36, 0.3], [70, 32]]);
  many('table', [[62, 35]]);
  many('bookcase', [[72, 32], [72, 40]]);
  many('rug', [[64, 40]]);
  many('fridge', [[54, 31]]);
  many('lamp', [[54, 36], [72, 48]]);
  many('papers', [[63, 37], [68, 44]]);
  // backstage
  many('cabinet', [[64, 10], [72, 10]]);
  many('shelf', [[64, 22, Math.PI / 2]]);
  many('crate_wood', [[70, 24], [65, 24]]);
  many('debris', [[72, 22], [64, 20]]);
  many('grime', [[66, 18], [72, 12]]);
  return a;
}

function dressUpper(): MapProp[] {
  const a: MapProp[] = [];
  const many = (kind: string, spots: [number, number, number?, number?][]) => {
    for (const [x, y, r, s] of spots) a.push(P(kind, x, y, r || 0, s || 1));
  };
  // hall — around (not on) the keno table islands, leave the loop clear
  many('carpet', [[26, 16], [54, 16], [40, 34]]);
  many('chair', [[28, 18], [33, 18], [47, 18], [52, 18], [30, 30], [48, 30]]);
  many('table', [[26, 22], [52, 22]]);
  many('lamp', [[22, 12], [58, 12], [22, 38], [58, 38]]);
  many('bookcase', [[22, 20], [22, 28]]);
  many('piano', [[40, 12]]);
  many('papers', [[32, 16], [46, 16], [36, 36]]);
  many('crack', [[28, 26], [50, 26], [40, 18]]);
  many('grime', [[24, 34], [54, 34]]);
  // Pack-a-Lunch room
  many('cabinet', [[64, 16], [72, 16], [64, 30]]);
  many('barrel', [[72, 30], [70, 16]]);
  many('counter', [[68, 28]]);
  many('debris', [[66, 18], [72, 26]]);
  return a;
}
