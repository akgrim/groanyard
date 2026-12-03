/* Turns a map file into the runtime Level: grids per floor plus windows, doors, stairs and stations.
   A Level never changes during a game (doors and boards live in the World state), and building it
   uses no randomness, so every machine builds the same Level from the same map. */
import { CELL as C, PERKS, UPGRADE_COST, WeaponDef } from './data';
import { CODE, DIRV, Dir, GMap, MapTexture, components } from './map';
import { CollisionSet, buildCollision } from './collide';
import { expandCells, fineLogic, SUB } from './subgrid';
import { mergeGuns } from './weapons';
import { BoxSettings, parseBox } from './box';
import { MapProp, propPolys, stampPropsOnNav } from './props';
import { EggSettings, parseEgg } from './egg';
import { FeelSettings, parseFeel } from './feels';
import { PowerSettings, parsePower } from './power';
import { MapTrap, parseTrap, parseTraps, trapCenter } from './traps';
import { TeleSpot } from './tele';

export interface Floor {
  idx: number; name: string; cols: number; rows: number; grid: Uint8Array;
  winOf: Int16Array; doorOf: Int16Array; stairOf: Int16Array; bg: string | null; bgStyle: string | null;
  logic: Uint8Array; navCols: number; navRows: number; navCell: number; navWalk: Uint8Array; navDoorOf: Int16Array;
  paint?: Uint16Array;
}
export interface Win { id: number; f: number; cells: [number, number][]; cx: number; cy: number; dir: [number, number]; dirName: Dir; inX: number; inY: number; outX: number; outY: number; spX: number; spY: number }
export interface Door { id: number; f: number; cells: [number, number][]; cx: number; cy: number; cost: number; name: string; power: boolean }
export interface Stair { id: number; f: number; to: number; x: number; y: number; w: number; h: number; dir: Dir }
export type StationKind = 'gun' | 'perk' | 'power' | 'bench' | 'crate' | 'nade' | 'clay' | 'sticky' | 'howie';
export interface Station { id: number; f: number; kind: StationKind; x: number; y: number; cx: number; cy: number; ref: string; cost: number; ammo: number; power: boolean }
export interface Level {
  map: GMap; floors: Floor[]; windows: Win[]; doors: Door[]; stairs: Stair[]; stations: Station[];
  zspawns: { f: number; x: number; y: number }[]; pspawn: { f: number; x: number; y: number }; hasPower: boolean;
  traps: (MapTrap & { f: number })[];
  power: PowerSettings;
  telePad: TeleSpot | null; teleStage: TeleSpot | null; papSpot: TeleSpot | null;
  collision: CollisionSet;
  guns: Record<string, WeaponDef>;
  box: BoxSettings;
  textures: MapTexture[];
  props: MapProp[][];
  eggs: { id: number; x: number; y: number; f: number }[];
  egg: EggSettings;
  feels: { id: number; x: number; y: number; f: number }[];
  feel: FeelSettings;
  pit: TeleSpot | null;
  sideSpot: TeleSpot | null;
}

export function buildLevel(map: GMap): Level {
  const guns = mergeGuns(map.guns);
  const lv: Level = { map, floors: [], windows: [], doors: [], stairs: [], stations: [], zspawns: [], pspawn: { f: 0, x: C, y: C }, hasPower: false, collision: [], guns, box: parseBox(map.box, guns), textures: map.textures || [], props: map.floors.map(f => f.props || []), eggs: [], egg: parseEgg(map.egg), feels: [], feel: parseFeel(map.feel), traps: [], power: parsePower(map.power), telePad: null, teleStage: null, papSpot: null, pit: null, sideSpot: null };
  map.floors.forEach((f, fi) => {
    const n = f.cols * f.rows;
    const logic = (f.logicSub && f.logicSub.length === n * SUB * SUB) ? new Uint8Array(f.logicSub) : expandCells(f.cells, f.cols, f.rows);
    const navCols = f.cols * SUB, navRows = f.rows * SUB, navWalk = new Uint8Array(navCols * navRows);
    lv.floors.push({ idx: fi, name: f.name, cols: f.cols, rows: f.rows, grid: new Uint8Array(f.cells), winOf: new Int16Array(n).fill(-1), doorOf: new Int16Array(n).fill(-1), stairOf: new Int16Array(n).fill(-1), bg: f.bg, bgStyle: f.bgStyle || null, logic, navCols, navRows, navCell: C / SUB, navWalk, navDoorOf: new Int16Array(navCols * navRows).fill(-1), paint: f.paintSub });
  });
  let pspawn: { f: number; x: number; y: number } | null = null;
  map.floors.forEach((f, fi) => {
    const F = lv.floors[fi];
    const inb = (c: [number, number]) => c[0] >= 0 && c[1] >= 0 && c[0] < f.cols && c[1] < f.rows;
    for (const w of f.windows) {
      const cells = w.cells.filter(inb); if (!cells.length) continue;
      const id = lv.windows.length; let sx = 0, sy = 0;
      for (const [x, y] of cells) { F.grid[y * f.cols + x] = CODE.window; F.winOf[y * f.cols + x] = id; sx += x + 0.5; sy += y + 0.5; }
      const dir = DIRV[w.dir] || DIRV.n, cx = sx / cells.length * C, cy = sy / cells.length * C;
      // spawn point: a little way outside, kept on the map
      let spX = cx + dir[0] * C * 2.5, spY = cy + dir[1] * C * 2.5;
      spX = Math.max(C * 0.5, Math.min(f.cols * C - C * 0.5, spX)); spY = Math.max(C * 0.5, Math.min(f.rows * C - C * 0.5, spY));
      lv.windows.push({ id, f: fi, cells, cx, cy, dir, dirName: w.dir, inX: cx - dir[0] * C, inY: cy - dir[1] * C, outX: cx + dir[0] * C, outY: cy + dir[1] * C, spX, spY });
    }
    for (const d of f.doors) {
      const cells = d.cells.filter(inb); if (!cells.length) continue;
      const id = lv.doors.length; let sx = 0, sy = 0;
      for (const [x, y] of cells) { F.grid[y * f.cols + x] = CODE.door; F.doorOf[y * f.cols + x] = id; sx += x + 0.5; sy += y + 0.5; }
      lv.doors.push({ id, f: fi, cells, cx: sx / cells.length * C, cy: sy / cells.length * C, cost: d.cost, name: d.name, power: !!d.power });
    }
    for (const s of f.stairs) {
      const to = s.to | 0; if (to < 0 || to >= map.floors.length || to === fi) continue;
      const id = lv.stairs.length;
      lv.stairs.push({ id, f: fi, to, x: s.x, y: s.y, w: Math.max(1, s.w), h: Math.max(1, s.h), dir: s.dir });
      for (const g of [fi, to]) {
        const G = lv.floors[g];
        for (let y = s.y; y < s.y + s.h; y++) for (let x = s.x; x < s.x + s.w; x++) if (x >= 0 && y >= 0 && x < G.cols && y < G.rows) { G.stairOf[y * G.cols + x] = id; G.grid[y * G.cols + x] = CODE.stairs; }
      }
    }
    for (const tr of parseTraps((f as any).traps)) lv.traps.push({ ...tr, f: fi });
    for (const o of f.objects) {
      const X = (o.x + 0.5) * C, Y = (o.y + 0.5) * C;
      if (o.t === 'pspawn') { if (!pspawn) pspawn = { f: fi, x: X, y: Y }; continue; }
      if (o.t === 'zspawn') { lv.zspawns.push({ f: fi, x: X, y: Y }); continue; }
      const st: Station = { id: lv.stations.length, f: fi, kind: o.t as StationKind, x: X, y: Y, cx: o.x, cy: o.y, ref: '', cost: 0, ammo: 0, power: !!o.power };
      if (o.t === 'gun') { const w = o.weapon || ''; if (!guns[w]) continue; st.ref = w; st.cost = o.cost != null ? o.cost | 0 : guns[w].cost || 1000; st.ammo = o.ammo != null ? o.ammo | 0 : Math.ceil(st.cost / 2); }
      else if (o.t === 'perk') { const p = o.perk || ''; if (!PERKS[p]) continue; st.ref = p; st.cost = o.cost != null ? o.cost | 0 : PERKS[p].cost; }
      else if (o.t === 'power') { st.cost = o.cost ? o.cost | 0 : 0; lv.hasPower = true; }
      else if (o.t === 'bench') { st.cost = o.cost != null ? o.cost | 0 : UPGRADE_COST; }
      else if (o.t === 'nade') { st.kind = 'nade'; st.cost = o.cost != null ? o.cost | 0 : 500; st.ref = 'nades'; }
      else if (o.t === 'clay') { st.kind = 'clay'; st.cost = o.cost != null ? o.cost | 0 : 1000; st.ref = 'clay'; }
      else if (o.t === 'sticky') { st.kind = 'sticky'; st.cost = o.cost != null ? o.cost | 0 : 750; st.ref = 'sticky'; }
      else if (o.t === 'howie') { st.kind = 'howie'; st.cost = o.cost != null ? o.cost | 0 : 3000; st.ref = 'howie'; }
      else if (o.t === 'egg') { lv.eggs.push({ id: lv.eggs.length, x: X, y: Y, f: fi }); continue; }
      else if (o.t === 'feel') { lv.feels.push({ id: lv.feels.length, x: X, y: Y, f: fi }); continue; }
      else if (o.t === 'pit') { lv.pit = { f: fi, x: X, y: Y, cx: o.x, cy: o.y }; continue; }
      else if (o.t === 'side') { lv.sideSpot = { f: fi, x: X, y: Y, cx: o.x, cy: o.y }; continue; }
      else if (o.t === 'trap') {
        const tr = parseTrap(o); if (tr) lv.traps.push({ ...tr, f: fi });
        continue;
      }
      else if (o.t === 'pad') { lv.telePad = { f: fi, x: X, y: Y, cx: o.x, cy: o.y }; continue; }
      else if (o.t === 'tel') { lv.teleStage = { f: fi, x: X, y: Y, cx: o.x, cy: o.y }; continue; }
      else if (o.t !== 'crate') continue;
      lv.stations.push(st);
      if (o.t === 'bench' && !lv.papSpot) lv.papSpot = { f: fi, x: X, y: Y, cx: o.x, cy: o.y };
    }
  });
  // magenta spawn-zone cells: one spawn point every few cells
  lv.floors.forEach((F, fi) => {
    for (const comp of components(F.grid, F.cols, F.rows, CODE.zspawn)) comp.forEach((c, i) => { if (i % 3 === 0) lv.zspawns.push({ f: fi, x: (c[0] + 0.5) * C, y: (c[1] + 0.5) * C }); });
  });
  if (!pspawn) {
    for (const F of lv.floors) { const comps = components(F.grid, F.cols, F.rows, CODE.pspawn); if (comps.length) { const [x, y] = comps[0][0]; pspawn = { f: F.idx, x: (x + 0.5) * C, y: (y + 0.5) * C }; break; } }
  }
  if (!pspawn) {
    const F0 = lv.floors[0]; let bd = 1e9;
    for (let i = 0; i < F0.grid.length; i++) if (F0.grid[i] === CODE.walk) {
      const x = i % F0.cols, y = (i - x) / F0.cols, d = Math.hypot(x - F0.cols / 2, y - F0.rows / 2);
      if (d < bd) { bd = d; pspawn = { f: 0, x: (x + 0.5) * C, y: (y + 0.5) * C }; }
    }
  }
  lv.pspawn = pspawn || { f: 0, x: C, y: C };
  lv.collision = lv.floors.map(F => {
    const fine = fineLogic(F.logic, F.cols, F.rows, F.doorOf);
    const n = fine.cols * fine.rows;
    const step = n > 40000 ? 4 : n > 12000 ? 2 : 1;
    F.navCols = Math.ceil(fine.cols / step);
    F.navRows = Math.ceil(fine.rows / step);
    F.navCell = (C / SUB) * step;
    F.navWalk = new Uint8Array(F.navCols * F.navRows);
    F.navDoorOf = new Int16Array(F.navCols * F.navRows).fill(-1);
    const walkable = (k: number) => k === CODE.walk || k === CODE.stairs || k === CODE.zspawn || k === CODE.pspawn;
    for (let ny = 0; ny < F.navRows; ny++) for (let nx = 0; nx < F.navCols; nx++) {
      let open = 0, door = -1;
      for (let sy = 0; sy < step; sy++) for (let sx = 0; sx < step; sx++) {
        const x = nx * step + sx, y = ny * step + sy;
        if (x >= fine.cols || y >= fine.rows) continue;
        const i = y * fine.cols + x;
        if (walkable(fine.grid[i])) open++;
        if (fine.doorOf[i] >= 0) door = fine.doorOf[i];
      }
      const i = ny * F.navCols + nx;
      F.navWalk[i] = open === step * step ? 1 : 0;
      F.navDoorOf[i] = door;
    }
    const col = buildCollision([fine], C / SUB)[0];
    const props = map.floors[F.idx]?.props || [];
    col.body = col.body.concat(propPolys(props, 'body'));
    col.bullet = col.bullet.concat(propPolys(props, 'bullet'));
    const stairsOn = (wx: number, wy: number) => {
      const cx = Math.floor(wx / C), cy = Math.floor(wy / C);
      return cx >= 0 && cy >= 0 && cx < F.cols && cy < F.rows && F.stairOf[cy * F.cols + cx] >= 0;
    };
    stampPropsOnNav(F.navWalk, F.navCols, F.navRows, F.navCell, props, F.navDoorOf, stairsOn);
    return col;
  });
  return lv;
}

export function cellAt(F: Floor, x: number, y: number): number { return x < 0 || y < 0 || x >= F.cols || y >= F.rows ? -1 : y * F.cols + x; }
export function cellOf(F: Floor, wx: number, wy: number): number { return cellAt(F, Math.floor(wx / C), Math.floor(wy / C)); }
export function navGrid(F: Floor) { return { cols: F.navCols || F.cols, rows: F.navRows || F.rows, cell: F.navCell || C }; }
export function navAt(F: Floor, wx: number, wy: number): number {
  const cs = F.navCell || C, cols = F.navCols || F.cols, rows = F.navRows || F.rows;
  const x = Math.floor(wx / cs), y = Math.floor(wy / cs);
  return x < 0 || y < 0 || x >= cols || y >= rows ? -1 : y * cols + x;
}
