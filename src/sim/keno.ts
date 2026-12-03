/* Keno der Toten — the default big map, laid out after Kino der Toten (parody art):
   spawn in the ornate LOBBY (ticket booth, red deco carpet, the brass link pad in the middle),
   buy through the ALLEY (cobbles, fire-trap passage) or the BAR & LOUNGE (Speedy), reach the
   DRESSING ROOM (vanities, mannequins, MP5K) and BACKSTAGE (power switch beside the M16,
   teleporter core), power opens the theater doors from the lobby into the GRAND FOYER and
   the THEATER (stage across the top, rows of seats below), and the teleporter takes you up
   to the PROJECTION ROOM (Pack-a-Lunch). Every room and corridor has walls one cell thick. */
import { CODE, DEFAULT_LEGEND, Dir, GMap, MapFloor, MapObject, MapStairs } from './map';
import { SUB, subLen } from './subgrid';
import { STARTER_TEXTURES, TEX } from './starter';
import { defaultBox, KINO_BOX_POOL } from './box';
import { MapProp, cellProp } from './props';
import { Q, diningSet, loungeSet, bookRow, barSet, seatRows, deskSet } from './presets';
import { defaultEgg } from './egg';
import { defaultFeel } from './feels';
import { PERKS, UPGRADE_COST, CRATE_COST, WEAPONS } from './data';

export interface Room { x0: number; y0: number; x1: number; y1: number; floor?: number; wall?: string }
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

const spawn: Room = { x0: 30, y0: 41, x1: 50, y1: 51 };
const foyer: Room = { x0: 30, y0: 29, x1: 50, y1: 39 };
const court: Room = { x0: 16, y0: 8, x1: 61, y1: 27 };
const power: Room = { x0: 6, y0: 10, x1: 14, y1: 27 };
const alley: Room = { x0: 6, y0: 29, x1: 28, y1: 51 };
const lounge: Room = { x0: 52, y0: 29, x1: 73, y1: 51 };
const back: Room = { x0: 63, y0: 8, x1: 73, y1: 27 };
const hall: Room = { x0: 20, y0: 10, x1: 60, y1: 40 };
const landing: Room = { x0: 54, y0: 22, x1: 60, y1: 28 };

const projRoom: Room = { x0: 10, y0: 8, x1: 36, y1: 22 };
const projPit: Room = { x0: 10, y0: 24, x1: 36, y1: 44 };
const sideRoom: Room = { x0: 50, y0: 8, x1: 64, y1: 20 };

/** Room rectangles per floor (inside cells; walls are the one-cell ring around each). */
export const KENO_ROOMS: { name: string; r: Room }[][] = [
  [{ name: 'Lobby', r: spawn }, { name: 'Grand foyer', r: foyer }, { name: 'Theater', r: court }, { name: 'Dressing room', r: power },
   { name: 'Alley', r: alley }, { name: 'Bar & lounge', r: lounge }, { name: 'Backstage', r: back }],
  [{ name: 'Upper hall', r: hall }, { name: 'Stair landing', r: landing }],
  [{ name: 'Projection room', r: projRoom }, { name: 'Projector pit', r: projPit }, { name: 'Projection booth', r: sideRoom }]
];

export function kenoMap(): GMap {
  const stairs: MapStairs = { x: 56, y: 24, w: 3, h: 3, dir: 'n', to: 1, manual: true };
  // Foyer balcony stairs: after the curtain opens, this is on the main path up to Keno hall.
  const foyerStairs: MapStairs = { x: 47, y: 30, w: 3, h: 3, dir: 'n', to: 1, manual: true };

  // a few pillars as chokepoint flavour
  // theater columns along the side aisles (the seat rows themselves are props: low cover)
  const pillars: [number, number][] = [[20, 14], [20, 20], [58, 14], [58, 20], [20, 26], [58, 26]];

  // Room shaping: not every room is a rectangle. Counters, alcoves, and debris
  // cut corners and break up the lobby, alley, lounge, and hall, leaving nav paths open.
  const filler: [number, number][] = [
    // spawn desk / ticket counter (south-east of start, leaves walk around it)
    // (the ticket booth prop is the counter now)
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
    // (the bar counter prop sits here now)
    [72, 31], [72, 32], [71, 31],
    [54, 50], [55, 50],
    // dressing room: wardrobe nooks
    [7, 11], [8, 11], [7, 12],
    [13, 11], [13, 12],
    // backstage flats
    [64, 9], [65, 9], [72, 9], [72, 10],
    // upper hall extra pillars / angled corners
  ];
  // Interior walls (batch F): every room gets its own shape and flow.
  const seg = (x0: number, y0: number, x1: number, y1: number): [number, number][] => { const o: [number, number][] = []; for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) o.push([x, y]); return o; };
  const interior: [number, number][] = [
    // LOBBY: queue partitions either side of the theater doors -> two entry nooks
    ...seg(34, 41, 34, 43), ...seg(46, 41, 46, 43),
    // FOYER: two planter islands flanking the box -> a figure-eight around them
    ...seg(36, 33, 37, 35), ...seg(43, 33, 44, 35),
    // THEATER: a stage front wall with a centre gap and side steps -> the stage is a chokepoint
    ...seg(22, 13, 35, 13), ...seg(44, 13, 55, 13),
    // DRESSING ROOM: split into makeup room (north) and wardrobe (south), joined by a gap on the east side
    ...seg(6, 19, 11, 19),
    // ALLEY: two staggered walls -> an S-shaped run between the windows and the doors
    ...seg(14, 29, 14, 38), ...seg(21, 43, 21, 51),
    // BAR & LOUNGE: a long divider -> a loop (train around it), bar north, dining south
    ...seg(58, 40, 68, 40),
    // BACKSTAGE: scenery flats with a 3-cell gap -> one chokepoint from the south door
    ...seg(63, 23, 66, 23), ...seg(70, 23, 73, 23)
  ];

  const gun = (x: number, y: number, weapon: string): MapObject => {
    const d = WEAPONS[weapon]; return { t: 'gun', x, y, weapon, cost: d?.cost || 1000, ammo: Math.ceil((d?.cost || 1000) / 2) };
  };
  const perk = (x: number, y: number, id: string, power = false): MapObject => (
    { t: 'perk', x, y, perk: id, cost: PERKS[id]?.cost || 2000, power }
  );

  const ground = buildFloor({
    name: 'Theater',
    rooms: [spawn, foyer, court, power, alley, lounge, back],
    obstacles: [...pillars, ...filler, ...interior],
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
      // theater north wall, behind the stage (dog-friendly)
      { x: 22, y: 7, dir: 'n' }, { x: 30, y: 7, dir: 'n' }, { x: 40, y: 7, dir: 'n' }, { x: 50, y: 7, dir: 'n' }, { x: 58, y: 7, dir: 'n' },
      // dressing room
      { x: 5, y: 16, dir: 'w' }, { x: 5, y: 22, dir: 'w' },
      // backstage
      { x: 68, y: 7, dir: 'n' }, { x: 74, y: 14, dir: 'e' }, { x: 74, y: 22, dir: 'e' }
    ],
    doors: [
      { name: 'Theater doors', cost: 0, power: true, tiles: [[38, 40], [39, 40], [40, 40], [41, 40]] },
      { name: 'Theater aisle', cost: 1250, tiles: [[38, 28], [39, 28], [40, 28], [41, 28]] },
      { name: 'Alley door', cost: 750, tiles: [[29, 44], [29, 45], [29, 46]] },
      { name: 'Bar door', cost: 750, tiles: [[51, 44], [51, 45], [51, 46]] },
      { name: 'Fire-trap passage', cost: 1000, tiles: [[29, 33], [29, 34], [29, 35]] },
      { name: 'Foyer bar passage', cost: 1000, tiles: [[51, 33], [51, 34], [51, 35]] },
      { name: 'Alley stage door', cost: 1250, tiles: [[18, 28], [19, 28], [20, 28]] },
      { name: 'Bar to theater', cost: 1250, tiles: [[54, 28], [55, 28], [56, 28]] },
      { name: 'Dressing room', cost: 1500, tiles: [[15, 16], [15, 17], [15, 18]] },
      { name: 'Backstage door', cost: 1500, tiles: [[66, 28], [67, 28], [68, 28]] },
      { name: 'Backstage wings', cost: 1750, tiles: [[62, 16], [62, 17], [62, 18]] }
    ],
    stairs: [stairs, foyerStairs],
    objects: [
      { t: 'pspawn', x: 40, y: 46 },
      gun(32, 46, 'm14'),
      gun(48, 46, 'olympia'),
      perk(32, 50, 'secondwind', false),
      { t: 'crate', x: 40, y: 34 },
      { t: 'crate', x: 24, y: 10 },
      { t: 'crate', x: 12, y: 40 },
      { t: 'crate', x: 68, y: 36 },
      perk(54, 48, 'quickhands', false),
      perk(66, 12, 'ironhide', true),
      perk(70, 12, 'rapidpulse', true),
      { t: 'power', x: 70, y: 16, cost: 0 },
      { t: 'tel', x: 66, y: 14 },
      { t: 'pad', x: 37, y: 46 },
      gun(10, 10, 'mp5k'),
      gun(70, 20, 'm16'),
      gun(70, 48, 'ak74u'),
      gun(36, 38, 'mpl'),
      // Kino-style traps: electric doorways (lobby<->theater doors, foyer bar passage, theater<->dressing room),
      // the alley fire trap, and two auto-turrets (by the foyer bar passage and at the end of the stage)
      { t: 'trap', x: 38, y: 40, dir: 'e', span: 4, cost: 1000 },
      { t: 'trap', x: 29, y: 33, dir: 's', span: 3, cost: 1000, kind: 'fire' } as any,
      { t: 'trap', x: 51, y: 33, dir: 's', span: 3, cost: 1000 },
      { t: 'trap', x: 15, y: 16, dir: 's', span: 3, cost: 1000 },
      { t: 'trap', x: 49, y: 37, dir: 'e', span: 1, cost: 1500, kind: 'turret' } as any,
      { t: 'trap', x: 60, y: 11, dir: 'e', span: 1, cost: 1500, kind: 'turret' } as any
    ],
    paint: [
      { room: spawn, tex: 'lobby_carpet' },
      { room: foyer, tex: 'deco_marble' },
      { room: { ...court, y1: 12 }, tex: 'stage_boards' },
      { room: { ...court, y0: 13 }, tex: 'aisle_carpet' },
      { room: power, tex: 'herringbone' },
      { room: alley, tex: 'cobble' },
      { room: lounge, tex: 'carpet_gold' },
      { room: back, tex: 'dirty_wood' }
    ]
  });

  const upStairs: MapStairs = { ...stairs, to: 0, dir: 's', manual: true };
  const upFoyerStairs: MapStairs = { ...foyerStairs, to: 0, dir: 's', manual: true };
  const upper = buildFloor({
    name: 'Keno hall',
    fillOutside: 'wall',
    rooms: [hall, landing],
    obstacles: [
      // TRAIN LOOP: a walled keno-booth island in the middle of the hall, 8-11 cell rings all the way round
      ...(() => { const o: [number, number][] = []; for (let y = 19; y <= 27; y++) for (let x = 31; x <= 45; x++) o.push([x, y]); return o; })(),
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
      { x: 61, y: 16, dir: 'e' }, { x: 61, y: 34, dir: 'e' }
    ],
    doors: [],
    stairs: [upStairs, upFoyerStairs],
    objects: [
      { t: 'crate', x: 40, y: 16 },
      gun(24, 12, 'pm63'),
      gun(33, 40, 'stakeout'),
      { t: 'trap', x: 38, y: 32, dir: 'e', span: 4, cost: 1000 }
    ],
    paint: [
      { room: hall, tex: 'lobby_carpet' },
      { room: landing, tex: 'stage_boards' }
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
  // Meteor-wright rocks: stage corner, dressing-room nook, upper hall behind a keno table
  ground.objects.push({ t: 'egg', x: 17, y: 9 }, { t: 'egg', x: 8, y: 12 });
  ground.objects.push({ t: 'clay', x: 16, y: 48, cost: 1000 }, { t: 'sticky', x: 68, y: 46, cost: 750 }, { t: 'howie', x: 10, y: 36, cost: 3000 });
  // Film Feels — hidden, away from the Meteor-wright rocks, and none in the lobby
  ground.objects.push({ t: 'feel', x: 13, y: 26 }, { t: 'feel', x: 71, y: 50 });
  upper.objects.push({ t: 'egg', x: 24, y: 22 }, { t: 'feel', x: 22, y: 38 });


  const projector = buildFloor({
    name: 'Projection room',
    fillOutside: 'wall',
    rooms: [projRoom, projPit, sideRoom],
    objects: [
      { t: 'bench', x: 18, y: 12, cost: UPGRADE_COST, power: true },
      { t: 'nade', x: 30, y: 12, cost: 500 },
      { t: 'pit', x: 23, y: 34 },
      { t: 'side', x: 57, y: 14 }
    ],
    paint: [
      { room: projRoom, tex: 'diamond_plate' },
      { room: projPit, tex: 'interro_concrete' },
      { room: sideRoom, tex: 'metal_rust' }
    ]
  });
  // the booth's long viewing slit in its one-cell wall
  const setP = (x: number, y: number, v: number) => { if (x > 0 && y > 0 && x < COLS - 1 && y < ROWS - 1) projector.cells[y * COLS + x] = v; };
  // glass slit: window cells block bodies, bullets/nades pass, and they are NOT registered as climb/board windows
  for (let x = 16; x <= 30; x++) setP(x, 23, CODE.window);
  projector.props = dressProjector();

  return {
    format: 'groanyard-map', version: 1, name: 'Keno der Toten', cellPx: 40, legend: { ...DEFAULT_LEGEND },
    floors: [ground, upper, projector], builtin: true,
    textures: STARTER_TEXTURES,
    box: { ...defaultBox(), cost: CRATE_COST, pool: KINO_BOX_POOL },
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
  // LOBBY: ticket booth on the counter, rope lines into the theater doors, armchairs by the south wall
  a.push(Q('ticket_booth', 47.5, 50, 'n'));
  a.push(Q('stanchion', 38, 44.4, 's'), Q('stanchion', 43, 44.4, 's'));
  a.push(Q('easel', 33.5, 44, 's'), Q('easel', 47.6, 42.4, 's'));
  many('palm', [[49.4, 41.6], [30.6, 50.4]]);
  a.push(Q('armchair', 39.5, 51.4, 'n'), Q('side_table', 40.5, 51.5), Q('armchair', 41.5, 51.4, 'n'));
  a.push(Q('lamp', 33, 49), Q('lamp', 44, 47.5), Q('rug', 40.5, 47, undefined));
  // GRAND FOYER: piano, couches facing across the marble, a reading corner, the MPL by the west wall
  a.push(Q('piano', 33, 31, 's'));
  a.push(...loungeSet(34.5, 37.6, 'n'));
  a.push(...bookRow(41, 29.4, 2, 's'));
  many('palm', [[30.1, 32.6], [49.4, 34], [45, 38]]);
  a.push(Q('lamp', 32, 34), Q('lamp', 48, 35));
  a.push(Q('rug', 40.5, 37.5));
  // THEATER: the stage behind its front wall, rows of seats in two blocks facing it, a centre aisle
  a.push(Q('piano', 31, 10, 's'), Q('reel_cans', 44, 9), Q('reel_cans', 45, 9.6), Q('projector', 50, 9.5, 's'));
  a.push(Q('costume_rack', 38, 8.5, 's'), Q('mannequin', 27, 9), Q('mannequin', 53, 9));
  a.push(...seatRows(23, 16, 5, 3, 'n'));
  a.push(...seatRows(44, 16, 4, 3, 'n'), ...seatRows(44, 24, 1, 2, 'n'));
  many('debris', [[37, 25], [44, 14]]);
  many('crack', [[18, 18], [60, 24]]);
  // DRESSING ROOM: vanities against the partition (north room), racks and mannequins in the wardrobe (south)
  a.push(Q('vanity', 7.5, 18.4, 'n'), Q('vanity', 9.5, 18.4, 'n'));
  a.push(Q('vanity', 13.6, 14.5, 'w'), Q('side_table', 12.5, 10.6));
  a.push(Q('costume_rack', 8, 27.4, 'n'), Q('costume_rack', 10.6, 27.4, 'n'));
  a.push(Q('mannequin', 9, 21.5), Q('mannequin', 10.5, 21.5), Q('mannequin', 12, 21.5));
  a.push(Q('shelf', 6.5, 24.5, 'e'), Q('shelf', 6.5, 25.5, 'e'));
  many('papers', [[10, 15]]);
  // ALLEY: barrels, crates, a wreck and sandbags along the S-run; the fire-trap passage stays clear
  many('barrel', [[8, 32], [10, 37], [18, 44], [22, 32], [8, 47]]);
  a.push(Q('crate_wood', 11.5, 37.5), Q('crate_wood', 20.5, 33.5), Q('crate_wood', 24.5, 48.5), Q('crate_wood', 25.5, 48.5));
  a.push(Q('wreck', 17.5, 34.5, 's'), Q('sandbag', 10.5, 41, 's'), Q('sandbag', 25, 41, 's'));
  a.push(Q('fence', 17.5, 50.5, 'n'));
  many('debris', [[14, 40], [22, 46], [9, 44]]);
  many('glass', [[18, 38]]);
  many('puddle', [[13, 46], [24, 40]]);
  // BAR & LOUNGE: the bar with stools (north), sitting area, library wall on the east, dining set (south of the divider)
  a.push(...barSet(54, 31.5, 1, 's'));
  a.push(...loungeSet(62.5, 35, 's'));
  a.push(...bookRow(73.4, 35, 2, 'w'));
  a.push(...diningSet(62.5, 46, 'x'));
  a.push(Q('lamp', 53, 36), Q('lamp', 72, 44), Q('side_table', 70.5, 38.5), Q('armchair', 71.5, 37.5, 'w'));
  // BACKSTAGE: cases and cabinets behind the flats, power and teleporter reachable
  a.push(...bookRow(63, 8.4, 1, 's', 'cabinet'), Q('cabinet', 64.5, 8.4, 's'));
  a.push(Q('crate_wood', 72.5, 25.5), Q('crate_wood', 63.5, 25.5), Q('reel_cans', 64, 21), Q('reel_cans', 72, 22));
  a.push(Q('costume_rack', 68.5, 26.6, 'n'), Q('shelf', 73.4, 10.5, 'w'), Q('shelf', 73.4, 11.5, 'w'));
  many('grime', [[66, 18], [72, 12]]);
  return a;
}

function dressUpper(): MapProp[] {
  const a: MapProp[] = [];
  // KENO HALL (train loop): libraries along the north wall, two dining sets in the south ring, lamps at the corners
  a.push(...bookRow(26, 10.4, 2, 's'), ...bookRow(49, 10.4, 3, 's'));
  a.push(...diningSet(26, 34.5, 'x'), ...diningSet(53, 34.5, 'x'));
  a.push(Q('lamp', 22, 13.5), Q('lamp', 57.5, 13.5), Q('lamp', 22.6, 37.5), Q('lamp', 57.4, 37.5));
  a.push(Q('piano', 40.5, 11, 's'), Q('palm', 28.5, 12.5), Q('palm', 46.5, 12.5));
  a.push(Q('rug', 38.5, 30.5), Q('papers', 32, 16), Q('papers', 46, 16), Q('crack', 28, 26), Q('crack', 50, 26));
  return a;
}

function dressProjector(): MapProp[] {
  const a: MapProp[] = [];
  // PROJECTION ROOM: projectors aimed through the slit, film shelves along the north wall, a desk with a terminal
  a.push(Q('projector', 20.5, 21.6, 's'), Q('projector', 26.5, 21.6, 's'));
  a.push(...bookRow(10, 8.4, 6, 's', 'shelf'), ...bookRow(22, 8.4, 2, 's', 'shelf'));
  a.push(...deskSet(33, 9.6, 's'), Q('cabinet', 10.6, 14, 'e'), Q('cabinet', 10.6, 15, 'e'));
  a.push(Q('reel_cans', 12, 21), Q('reel_cans', 35, 20), Q('reel_cans', 33, 21));
  // PROJECTOR PIT: a mess of crates and cans around the pit
  a.push(Q('crate_wood', 12, 26), Q('crate_wood', 13, 26), Q('crate_wood', 34.5, 42.5), Q('barrel', 35, 26), Q('barrel', 11, 42.5));
  a.push(Q('debris', 24, 30), Q('debris', 16, 38));
  // BOOTH: a desk and shelving
  a.push(...deskSet(57, 9.8, 's'), ...bookRow(51, 19.6, 3, 'n', 'shelf'), Q('reel_cans', 60, 10), Q('reel_cans', 52, 18));
  return a;
}
