/* Map editor model: every editing operation, with no DOM. The UI (ui.ts) only calls these.
   Works on the same "groanyard-map" v1 format as the PocketOS editor, so files go both ways. */
import { CODE, DEFAULT_LEGEND, DIRV, Dir, GMap, MapDoor, MapFloor, MapObject, MapStairs, MapWindow, MapTexture, components, parseMap, serializeMap, objBox, OBJ_MIN_MUL, OBJ_MAX_MUL } from '../sim/map';
import { CELL as C, WEAPONS, PERKS, UPGRADE_COST, WeaponDef, parseGun, blankGun, gunIdFromName, defaultBoxWeights } from '../sim/data';
import { BoxSettings, defaultBox, parseBox } from '../sim/box';
import { MapProp, PROP_DEFS, propCoverOf, propSize, parseProps, turnProp, faceOf, PROP_MIN_MUL, PROP_MAX_MUL, faceFromRot, FACE_ANG } from '../sim/props';
import { expandMap, ExpandDir } from '../sim/expand';
import { EggSettings, defaultEgg, parseEgg } from '../sim/egg';
import { FeelSettings, defaultFeel, parseFeel } from '../sim/feels';
import { PowerSettings, defaultPower, parsePower, PowerConsequence } from '../sim/power';
import { TRAP_COST, trapCells, parseTrap } from '../sim/traps';
import { STARTER_TEXTURES } from '../sim/starter';
import { SUB, subLen, fillCellSub, resizeSub, expandCells, collapseCells, paintSub, fillSub, paintSubRect, sampleSub } from '../sim/subgrid';

export type PaintCode = 'walk' | 'wall' | 'window' | 'door' | 'stairs' | 'zspawn' | 'pspawn' | 'invis';
/** AE: smallest a resized prop side can get (world units) */
export const MIN_PROP = 10;
export const PAINT_CODES: PaintCode[] = ['wall', 'invis', 'window', 'door', 'stairs', 'zspawn', 'pspawn', 'walk'];
export const CLASSES = ['wall', 'window', 'door', 'stairs', 'zspawn', 'pspawn', 'invis'] as const;
export const LABEL: Record<PaintCode, string> = { walk: 'Walkable / erase', wall: 'Wall', window: 'Window', door: 'Buyable door', stairs: 'Stairs', zspawn: 'Zombie spawn zone', pspawn: 'Player spawn', invis: 'Invisiwall' };
export type ObjType = 'gun' | 'perk' | 'power' | 'bench' | 'crate' | 'zspawn' | 'pspawn' | 'egg' | 'feel' | 'trap' | 'pad' | 'tel' | 'nade' | 'clay' | 'howie' | 'pit' | 'side';
export const OBJ_TYPES: [ObjType, string][] = [['gun', 'Wall gun'], ['perk', 'Perk machine'], ['power', 'Power switch'], ['crate', 'Mystery Box spot'], ['bench', 'Pack-a-Lunch'], ['zspawn', 'Zombie spawn point'], ['pspawn', 'Player start'], ['egg', 'Easter egg (Meteor-wright)'], ['feel', 'Film Feel (reel)'], ['trap', 'Electric trap'], ['pad', 'Teleporter pad (lobby)'], ['tel', 'Stage teleporter'], ['nade', 'Cling-tex (lethal grenade) wall-buy'], ['clay', 'Claymore wall-buy'], ['howie', 'Howie Knife wall-buy'], ['pit', 'PaP zombie pit'], ['side', 'Teleporter side room']];
export type Sel = { kind: 'obj' | 'window' | 'door' | 'stairs' | 'prop'; i: number } | null;
export type Pick = { kind: 'obj' | 'prop'; i: number };
/** wall-buys hang on walls; moving them keeps them there (Z) */
export const WALL_ONLY = new Set(['gun', 'nade', 'clay', 'howie']);
export type GroupPos = { kind: 'obj' | 'prop'; i: number; x: number; y: number; dx?: number; dy?: number };
export interface ImageDataLike { width: number; height: number; data: ArrayLike<number> }
export interface DoorExtra extends MapDoor { links?: string[] }

export function hexRgb(h: string): [number, number, number] {
  let s = String(h || '#000').replace('#', ''); if (s.length === 3) s = s.split('').map(c => c + c).join('');
  const n = parseInt(s, 16) || 0; return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
export function legendOf(m: { legend?: any } | null): typeof DEFAULT_LEGEND {
  const L: any = {}, s = (m && m.legend) || {}; for (const k in DEFAULT_LEGEND) L[k] = s[k] != null ? s[k] : (DEFAULT_LEGEND as any)[k]; return L;
}
/** Nearest legend colour within tolerance; anything else (black, white, other colours) is walkable. */
export function classifier(legend: typeof DEFAULT_LEGEND) {
  const cols = CLASSES.map(c => ({ code: CODE[c], rgb: hexRgb((legend as any)[c]) })), tol2 = legend.tol * legend.tol;
  return (r: number, g: number, b: number, a: number): number => {
    if (a < 128) return 0;
    let best = 0, bd = tol2 + 1;
    for (const c of cols) { const dr = r - c.rgb[0], dg = g - c.rgb[1], db = b - c.rgb[2], d = dr * dr + dg * dg + db * db; if (d < bd) { bd = d; best = c.code; } }
    return bd <= tol2 ? best : 0;
  };
}
/** Read a collision picture into cells (cellPx picture pixels per cell). Majority vote, as in PocketOS. */
export function gridFromImageData(img: ImageDataLike, cellPx: number, legend: typeof DEFAULT_LEGEND, cols?: number, rows?: number) {
  const cls = classifier(legend), d = img.data, W = img.width, H = img.height;
  cols = cols || Math.ceil(W / cellPx); rows = rows || Math.ceil(H / cellPx);
  const cells = new Uint8Array(cols * rows), counts = new Int32Array(7);
  const sxs = W / cols, sys = H / rows, n = Math.max(2, Math.min(8, Math.round(Math.min(sxs, sys))));
  for (let cy = 0; cy < rows; cy++) for (let cx = 0; cx < cols; cx++) {
    counts.fill(0);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const px = Math.min(W - 1, Math.floor(cx * sxs + (i + 0.5) * sxs / n)), py = Math.min(H - 1, Math.floor(cy * sys + (j + 0.5) * sys / n)), o = (py * W + px) * 4;
      counts[cls(d[o], d[o + 1], d[o + 2], d[o + 3])]++;
    }
    let best = 0, bc = 0; for (let k = 1; k < 7; k++) if (counts[k] > bc) { bc = counts[k]; best = k; }
    cells[cy * cols + cx] = bc >= n * n * 0.25 ? best : 0;
  }
  return { cols, rows, cells };
}
export function bbox(cells: [number, number][]) { let x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1; for (const [x, y] of cells) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); } return { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 }; }
const overlap = (a: [number, number][], b: [number, number][]) => { const s = new Set(a.map(c => c[0] + ',' + c[1])); return b.some(c => s.has(c[0] + ',' + c[1])); };
const rectsOverlap = (a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

export function blankFloor(cols: number, rows: number, name: string): MapFloor { return { name, cols, rows, bg: null, bgStyle: null, cells: new Uint8Array(cols * rows), windows: [], doors: [], stairs: [], objects: [], props: [] }; }
export function newMap(cols = 30, rows = 22): GMap { return { format: 'groanyard-map', version: 1, name: 'My map', cellPx: 32, legend: legendOf(null), floors: [blankFloor(cols, rows, 'Ground floor')], textures: STARTER_TEXTURES.map(t => ({ ...t })), box: defaultBox(), egg: defaultEgg(), feel: defaultFeel(), power: defaultPower() }; }

export function defaults(t: ObjType): MapObject {
  if (t === 'gun') return { t, x: 0, y: 0, weapon: 'longtom', cost: WEAPONS.longtom.cost, ammo: Math.ceil((WEAPONS.longtom.cost || 1000) / 2) };
  if (t === 'perk') return { t, x: 0, y: 0, perk: 'quickhands', cost: PERKS.quickhands.cost, power: false };
  if (t === 'bench') return { t, x: 0, y: 0, cost: UPGRADE_COST, power: true };
  if (t === 'power') return { t, x: 0, y: 0, cost: 0 };
  if (t === 'trap') return { t, x: 0, y: 0, dir: 'e', span: 3, cost: TRAP_COST };
  return { t, x: 0, y: 0 };
}

interface Snap { fi: number; cellPx: number; legend: any; name: string; floors: MapFloor[]; textures?: MapTexture[]; guns?: Record<string, WeaponDef>; box?: BoxSettings; egg?: EggSettings; feel?: FeelSettings; power?: PowerSettings }
const copyFloor = (f: MapFloor): MapFloor => ({ ...f, cells: f.cells.slice(), logicSub: f.logicSub ? f.logicSub.slice() : undefined, paintSub: f.paintSub ? f.paintSub.slice() : undefined, windows: JSON.parse(JSON.stringify(f.windows)), doors: JSON.parse(JSON.stringify(f.doors)), stairs: JSON.parse(JSON.stringify(f.stairs)), objects: JSON.parse(JSON.stringify(f.objects)), props: JSON.parse(JSON.stringify(f.props || [])), ...(f.bgRect ? { bgRect: [...f.bgRect] as [number, number, number, number] } : {}) });

export class EditorModel {
  map: GMap; fi = 0; sel: Sel = null;
  /** Z: multi-selection (objects and props); sel stays the primary item for the property sheet */
  multi: Pick[] = [];
  undoStack: Snap[] = []; redoStack: Snap[] = [];
  /** the collision picture each floor was read from, kept so a legend change can re-read it */
  colSrc: (ImageDataLike | null)[] = [];
  onChange: () => void = () => {};

  constructor(map?: GMap) { this.map = map || newMap(); this.colSrc = this.map.floors.map(() => null); this.map.legend = legendOf(this.map); this.map.floors.forEach((f, i) => { if (!f.windows.length && !f.doors.length) this.regroup(i); }); }
  static fromJSON(text: string | object) { return new EditorModel(parseMap(text)); }
  toJSON(): string { this.map.floors.forEach((_, i) => this.storeLinks(i)); return serializeMap(this.map); }
  floor(): MapFloor { return this.map.floors[this.fi]; }

  // ---------- undo / redo ----------
  private snap(): Snap { return { fi: this.fi, cellPx: this.map.cellPx, legend: { ...this.map.legend }, name: this.map.name, floors: this.map.floors.map(copyFloor), textures: JSON.parse(JSON.stringify(this.map.textures || [])), guns: JSON.parse(JSON.stringify(this.map.guns || {})), box: this.map.box ? { ...this.map.box, weights: { ...this.map.box.weights } } : undefined, egg: this.map.egg ? { ...this.map.egg } : undefined, feel: this.map.feel ? { ...this.map.feel } : undefined, power: this.map.power ? { ...this.map.power } : undefined }; }
  private restore(s: Snap) { this.map.cellPx = s.cellPx; this.map.legend = s.legend; this.map.name = s.name; this.map.floors = s.floors.map(copyFloor); this.map.textures = s.textures ? JSON.parse(JSON.stringify(s.textures)) : []; this.map.guns = s.guns ? JSON.parse(JSON.stringify(s.guns)) : {}; this.map.box = s.box ? { ...s.box, weights: { ...s.box.weights } } : defaultBox(); this.map.egg = s.egg ? { ...s.egg } : defaultEgg(); this.map.feel = s.feel ? { ...s.feel } : defaultFeel(); this.map.power = s.power ? { ...s.power } : defaultPower(); this.fi = Math.min(s.fi, this.map.floors.length - 1); this.sel = null; this.multi = []; while (this.colSrc.length < this.map.floors.length) this.colSrc.push(null); this.colSrc.length = this.map.floors.length; }
  push() { this.undoStack.push(this.snap()); if (this.undoStack.length > 80) this.undoStack.shift(); this.redoStack.length = 0; }
  undo() { const s = this.undoStack.pop(); if (!s) return false; this.redoStack.push(this.snap()); this.restore(s); this.onChange(); return true; }
  redo() { const s = this.redoStack.pop(); if (!s) return false; this.undoStack.push(this.snap()); this.restore(s); this.onChange(); return true; }
  /** Y: undo back to the state when the undo stack had n entries, leaving no undo or redo entry (a cancelled touch stroke). */
  rollbackTo(n: number): boolean { if (this.undoStack.length <= n) return false; const s = this.undoStack[n]; this.undoStack.length = n; this.restore(s); return true; }
  changed(regroup = true) { if (regroup) this.regroup(this.fi); this.onChange(); }

  // ---------- painting ----------
  paint(cx: number, cy: number, code: PaintCode, brush = 1) {
    const f = this.floor(), r = brush - 1, v = CODE[code];
    this.ensureLogic();
    for (let y = cy - r; y <= cy + r; y++) for (let x = cx - r; x <= cx + r; x++) if (x >= 0 && y >= 0 && x < f.cols && y < f.rows) {
      f.cells[y * f.cols + x] = v;
      this.fillCellLogic(x, y, v);
    }
  }
  paintLine(a: { x: number; y: number }, b: { x: number; y: number }, code: PaintCode, brush = 1) {
    const steps = Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y), 1);
    for (let i = 0; i <= steps; i++) this.paint(Math.round(a.x + (b.x - a.x) * i / steps), Math.round(a.y + (b.y - a.y) * i / steps), code, brush);
  }
  fillRect(x0: number, y0: number, x1: number, y1: number, code: PaintCode) {
    const f = this.floor(), v = CODE[code]; this.ensureLogic();
    for (let y = Math.min(y0, y1); y <= Math.max(y0, y1); y++) for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x++) if (x >= 0 && y >= 0 && x < f.cols && y < f.rows) { f.cells[y * f.cols + x] = v; this.fillCellLogic(x, y, v); }
  }

  // ---------- auto-grouping: coloured cells -> windows, doors, stairs (keeps settings) ----------
  playerSpawn(fi?: number): { x: number; y: number; f: number } | null {
    for (let i = 0; i < this.map.floors.length; i++) {
      const o = this.map.floors[i].objects.find(q => q.t === 'pspawn');
      if (o && (fi == null || fi === i)) return { x: o.x + 0.5, y: o.y + 0.5, f: i };
    }
    for (let j = 0; j < this.map.floors.length; j++) {
      const h = this.map.floors[j], comps = components(h.cells, h.cols, h.rows, CODE.pspawn);
      if (comps.length && (fi == null || fi === j)) { const bb = bbox(comps[0]); return { x: bb.x + bb.w / 2, y: bb.y + bb.h / 2, f: j }; }
    }
    return null;
  }
  /** Which side of a window is "outside": the open side farther from the player start. */
  guessDir(comp: [number, number][], f: MapFloor, spawn: { x: number; y: number } | null): Dir {
    const bb = bbox(comp), cx = bb.x + bb.w / 2, cy = bb.y + bb.h / 2; let best: Dir = 'n', bs = -1e9;
    for (const k of ['n', 's', 'e', 'w'] as Dir[]) {
      const [vx, vy] = DIRV[k]; let open = 0;
      for (const [x, y] of comp) { const nx = x + vx, ny = y + vy; if (nx >= 0 && ny >= 0 && nx < f.cols && ny < f.rows) { const v = f.cells[ny * f.cols + nx]; if (v !== CODE.wall && v !== CODE.window) open++; } }
      if (!open) continue;
      const score = open * 0.01 + (spawn ? Math.hypot(cx + vx * 3 - spawn.x, cy + vy * 3 - spawn.y) - Math.hypot(cx - spawn.x, cy - spawn.y) : 0);
      if (score > bs) { bs = score; best = k; }
    }
    return best;
  }
  regroup(fi = this.fi) {
    const f = this.map.floors[fi], spawn = this.playerSpawn(fi) || this.playerSpawn();
    const oldW = f.windows, oldD = f.doors as DoorExtra[], oldS = f.stairs;
    f.windows = components(f.cells, f.cols, f.rows, CODE.window).map(comp => {
      const prev = oldW.find(w => overlap(w.cells, comp));
      return { cells: comp, dir: prev ? prev.dir : this.guessDir(comp, f, spawn && spawn.f === fi ? spawn : null) } as MapWindow;
    });
    f.doors = components(f.cells, f.cols, f.rows, CODE.door).map((comp, i) => {
      const prev = oldD.find(d => overlap(d.cells, comp));
      return { cells: comp, cost: prev ? prev.cost : 750 + 250 * Math.min(i, 4), name: prev ? prev.name : 'Door ' + (i + 1) } as MapDoor;
    });
    // stairs: yellow groups; a group that is the landing of stairs from another floor is not new stairs
    const landing: MapStairs[] = [];
    this.map.floors.forEach((g, gi) => { if (gi !== fi) g.stairs.forEach(s => { if (s.to === fi) landing.push(s); }); });
    f.stairs = components(f.cells, f.cols, f.rows, CODE.stairs).filter(comp => !landing.some(s => rectsOverlap(bbox(comp), s))).map(comp => {
      const bb = bbox(comp), prev = oldS.find(s => rectsOverlap(bb, s));
      const to = prev ? prev.to : (fi + 1 < this.map.floors.length ? fi + 1 : (fi > 0 ? fi - 1 : 1));
      return { x: bb.x, y: bb.y, w: bb.w, h: bb.h, dir: prev ? prev.dir : (bb.h >= bb.w ? 'n' : 'e'), to } as MapStairs;
    });
    // hand-placed stairs survive
    for (const s of oldS) if (s.manual && !f.stairs.some(t => t.x === s.x && t.y === s.y)) f.stairs.push(s);
    if (this.sel && this.sel.kind !== 'obj') this.sel = null;
  }

  // ---------- door zone links: which walkable areas each door joins ----------
  zones(fi = this.fi): { id: Int32Array; count: number; outside: Set<number> } {
    const f = this.map.floors[fi], n = f.cols * f.rows, id = new Int32Array(n).fill(-1), outside = new Set<number>();
    const open = (i: number) => { const v = f.cells[i]; return v === CODE.walk || v === CODE.pspawn || v === CODE.zspawn || v === CODE.stairs; };
    let count = 0;
    for (let s = 0; s < n; s++) {
      if (id[s] >= 0 || !open(s)) continue;
      const st = [s]; id[s] = count; let edge = false;
      while (st.length) {
        const c = st.pop()!, x = c % f.cols, y = (c - x) / f.cols;
        if (x === 0 || y === 0 || x === f.cols - 1 || y === f.rows - 1) edge = true;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= f.cols || ny >= f.rows) continue; const j = ny * f.cols + nx; if (id[j] < 0 && open(j)) { id[j] = count; st.push(j); } }
      }
      if (edge) outside.add(count);
      count++;
    }
    return { id, count, outside };
  }
  zoneName(z: number, outside: Set<number>, order: Map<number, number>) { return outside.has(z) ? 'Outside' : 'Area ' + (order.get(z)! + 1); }
  /** Names of the areas a door connects, e.g. ["Area 1", "Area 2"]. */
  doorLinks(fi = this.fi): string[][] {
    const f = this.map.floors[fi], Z = this.zones(fi), order = new Map<number, number>(); let k = 0;
    for (let z = 0; z < Z.count; z++) if (!Z.outside.has(z)) order.set(z, k++);
    return f.doors.map(d => {
      const set = new Set<number>();
      for (const [x, y] of d.cells) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= f.cols || ny >= f.rows) continue; const z = Z.id[ny * f.cols + nx]; if (z >= 0) set.add(z); }
      return [...set].map(z => this.zoneName(z, Z.outside, order)).sort();
    });
  }
  storeLinks(fi: number) { const links = this.doorLinks(fi); (this.map.floors[fi].doors as DoorExtra[]).forEach((d, i) => { d.links = links[i]; }); }

  // ---------- objects ----------
  placeObject(t: ObjType, cx: number, cy: number, props: Partial<MapObject> = {}): number {
    const f = this.floor(); if (cx < 0 || cy < 0 || cx >= f.cols || cy >= f.rows) return -1;
    if (t === 'pspawn') this.map.floors.forEach(g => { g.objects = g.objects.filter(o => o.t !== 'pspawn'); });
    const existing = f.objects.findIndex(o => o.x === cx && o.y === cy);
    if (existing >= 0) f.objects.splice(existing, 1);
    f.objects.push({ ...defaults(t), ...props, t, x: cx, y: cy });
    this.sel = { kind: 'obj', i: f.objects.length - 1 };
    return f.objects.length - 1;
  }
  placeStairs(x0: number, y0: number, x1: number, y1: number, dir?: Dir, to?: number): number {
    const f = this.floor();
    const x = Math.max(0, Math.min(x0, x1)), y = Math.max(0, Math.min(y0, y1)), w = Math.min(f.cols - x, Math.abs(x1 - x0) + 1), h = Math.min(f.rows - y, Math.abs(y1 - y0) + 1);
    if (this.map.floors.length < 2) this.addFloor('Upper floor', false);
    const target = to != null ? to : (this.fi + 1 < this.map.floors.length ? this.fi + 1 : this.fi - 1);
    f.stairs = f.stairs.filter(s => !rectsOverlap(s, { x, y, w, h }));
    for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) f.cells[yy * f.cols + xx] = CODE.stairs;
    f.stairs.push({ x, y, w, h, dir: dir || (h >= w ? 'n' : 'e'), to: target, manual: true });
    const dest = this.map.floors[target];
    if (dest) {
      for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) {
        if (xx >= 0 && yy >= 0 && xx < dest.cols && yy < dest.rows) dest.cells[yy * dest.cols + xx] = CODE.stairs;
      }
    }
    this.sel = { kind: 'stairs', i: f.stairs.length - 1 };
    return f.stairs.length - 1;
  }

  // ---------- selection ----------
  hitTest(cx: number, cy: number): Sel {
    const f = this.floor();
    for (let i = f.objects.length - 1; i >= 0; i--) if (f.objects[i].x === cx && f.objects[i].y === cy) return { kind: 'obj', i };
    const wi = f.windows.findIndex(w => w.cells.some(c => c[0] === cx && c[1] === cy)); if (wi >= 0) return { kind: 'window', i: wi };
    const di = f.doors.findIndex(d => d.cells.some(c => c[0] === cx && c[1] === cy)); if (di >= 0) return { kind: 'door', i: di };
    const si = f.stairs.findIndex(s => cx >= s.x && cy >= s.y && cx < s.x + s.w && cy < s.y + s.h); if (si >= 0) return { kind: 'stairs', i: si };
    return null;
  }
  selItem(): any { const f = this.floor(), s = this.sel; if (!s) return null; if (s.kind === 'prop') return (f.props || [])[s.i]; return s.kind === 'obj' ? f.objects[s.i] : s.kind === 'window' ? f.windows[s.i] : s.kind === 'door' ? f.doors[s.i] : f.stairs[s.i]; }
  private selCells(): [number, number][] {
    const it = this.selItem(), s = this.sel; if (!it || !s) return [];
    if (s.kind === 'obj') return [[it.x, it.y]];
    if (s.kind === 'stairs') { const a: [number, number][] = []; for (let y = it.y; y < it.y + it.h; y++) for (let x = it.x; x < it.x + it.w; x++) a.push([x, y]); return a; }
    return it.cells;
  }
  moveSel(dx: number, dy: number): boolean {
    const f = this.floor(), s = this.sel, it = this.selItem(); if (!s || !it || (!dx && !dy)) return false;
    const cells = this.selCells();
    if (cells.some(([x, y]) => x + dx < 0 || y + dy < 0 || x + dx >= f.cols || y + dy >= f.rows)) return false;
    if (s.kind === 'obj') { it.x += dx; it.y += dy; return true; }
    const code = s.kind === 'window' ? CODE.window : s.kind === 'door' ? CODE.door : CODE.stairs;
    for (const [x, y] of cells) if (f.cells[y * f.cols + x] === code) f.cells[y * f.cols + x] = 0;
    for (const [x, y] of cells) f.cells[(y + dy) * f.cols + x + dx] = code;
    if (s.kind === 'stairs') { it.x += dx; it.y += dy; } else it.cells = cells.map(([x, y]) => [x + dx, y + dy]);
    return true;
  }
  // ---------- Z: group selection, move, nudge, delete, duplicate ----------
  /** the items a move/delete/duplicate acts on: the multi-selection when it holds the primary, else the primary alone */
  group(): NonNullable<Sel>[] {
    const s = this.sel; if (!s) return [];
    if ((s.kind === 'obj' || s.kind === 'prop') && this.multi.some(q => q.kind === s.kind && q.i === s.i)) return this.multi.slice();
    return [s];
  }
  isSelected(kind: string, i: number) { return this.group().some(q => q.kind === kind && q.i === i); }
  /** Shift-click: add or remove an object/prop from the selection */
  toggleSel(q: Pick) {
    const g = this.group().filter(x => x.kind === 'obj' || x.kind === 'prop') as Pick[];
    const k = g.findIndex(x => x.kind === q.kind && x.i === q.i);
    if (k >= 0) g.splice(k, 1); else g.push(q);
    this.multi = g; this.sel = g.length ? g[g.length - 1] : null;
  }
  setGroup(list: Pick[]) { this.multi = list.slice(); this.sel = list.length ? list[list.length - 1] : null; }
  /** where each grouped object/prop starts a drag */
  groupStart(): GroupPos[] {
    const f = this.floor(), out: GroupPos[] = [];
    for (const q of this.group()) {
      if (q.kind === 'obj') { const o = f.objects[q.i]; if (o) out.push({ kind: 'obj', i: q.i, x: o.x, y: o.y, dx: Number(o.dx) || 0, dy: Number(o.dy) || 0 }); }
      else if (q.kind === 'prop') { const p = (f.props || [])[q.i]; if (p) out.push({ kind: 'prop', i: q.i, x: p.x, y: p.y }); }
    }
    return out;
  }
  /** Move the group by (dx, dy) world units from its start. Objects step whole cells; props snap to 1/8 cell unless free;
   *  wall-only items only land on cells next to a wall (else they stay where they were). Returns true if anything moved. */
  /** AE: resize prop i by dragging a corner; (ax, ay) = the opposite corner (world), stays fixed. Size snaps to
   *  quarter cells (Shift = free), at least MIN_PROP world units a side; saved as sw / sh on the prop. */
  /** AS: put an object's centre at world (wx, wy): its cell plus an off-grid offset */
  setObjCentre(o: MapObject, wx: number, wy: number): boolean {
    const nx = Math.floor(wx / C), ny = Math.floor(wy / C), ddx = Math.round((wx - (nx + 0.5) * C) * 10) / 10, ddy = Math.round((wy - (ny + 0.5) * C) * 10) / 10;
    if (nx === o.x && ny === o.y && ddx === (o.dx || 0) && ddy === (o.dy || 0)) return false;
    o.x = nx; o.y = ny; if (ddx) o.dx = ddx; else delete o.dx; if (ddy) o.dy = ddy; else delete o.dy; return true;
  }
  /** AS: corner-drag resize for machines / box / spawns / pads...: opposite corner stays put, keep-aspect and snap per item */
  resizeObj(i: number, ax: number, ay: number, hx: number, hy: number, rot: number, px: number, py: number, free = false) {
    const o = this.floor().objects[i]; if (!o) return;
    const b = objBox(o, C), cs = Math.cos(rot), sn = Math.sin(rot), dx = px - ax, dy = py - ay, q = free || o.snapGrid === false ? 1 : C / 4;
    let W = Math.max(MIN_PROP, Math.round(((dx * cs + dy * sn) * hx) / q) * q), H = Math.max(MIN_PROP, Math.round(((-dx * sn + dy * cs) * hy) / q) * q);
    if (o.keep !== false) { const k = Math.max(W / b.w, H / b.h); W = Math.max(MIN_PROP, b.w * k); H = Math.max(MIN_PROP, b.h * k); }
    const cx = hx * W / 2, cy = hy * H / 2;
    this.setObjCentre(o, ax + cx * cs - cy * sn, ay + cx * sn + cy * cs);
    const m = (v: number) => Math.round(Math.max(OBJ_MIN_MUL, Math.min(OBJ_MAX_MUL, v)) * 1000) / 1000;
    o.sw = m(W / b.bw); o.sh = m(H / b.bh); if (o.sw === 1) delete o.sw; if (o.sh === 1) delete o.sh;
  }
  /** AS: cell-span items (windows, doors, stairs, traps): their rectangle in cells */
  cellRect(kind: string, i: number): { x: number; y: number; w: number; h: number } | null {
    const f = this.floor();
    if (kind === 'stairs') { const s = f.stairs[i]; return s ? { x: s.x, y: s.y, w: s.w, h: s.h } : null; }
    if (kind === 'obj') { const o: any = f.objects[i]; if (!o || o.t !== 'trap') return null; const c = trapCells(parseTrap(o)!); return rectOf(c); }
    const it = kind === 'window' ? f.windows[i] : kind === 'door' ? f.doors[i] : null; return it && it.cells.length ? rectOf(it.cells) : null;
  }
  /** AS: give a cell-span item a new rectangle (and facing): repaints windows / doors / stairs, sets a trap's start + Span */
  setCellRect(kind: string, i: number, r: { x: number; y: number; w: number; h: number }, dir?: Dir) {
    const f = this.floor(), cl = (r2: typeof r) => { const x = Math.max(0, Math.min(f.cols - 1, r2.x)), y = Math.max(0, Math.min(f.rows - 1, r2.y)); return { x, y, w: Math.max(1, Math.min(f.cols - x, r2.w)), h: Math.max(1, Math.min(f.rows - y, r2.h)) }; };
    r = cl(r);
    if (kind === 'obj') {
      const o: any = f.objects[i]; if (!o || o.t !== 'trap') return; const d: Dir = dir || o.dir || 'e', horiz = d === 'e' || d === 'w';
      if (o.kind !== 'turret') o.span = Math.max(1, Math.min(8, horiz ? r.w : r.h));
      const n = o.kind === 'turret' ? 1 : o.span; o.dir = d;
      o.x = d === 'w' ? r.x + n - 1 : r.x; o.y = d === 'n' ? r.y + n - 1 : r.y; if (!horiz) o.x = r.x; else o.y = r.y; return;
    }
    const code = kind === 'window' ? CODE.window : kind === 'door' ? CODE.door : CODE.stairs, cells: [number, number][] = [];
    for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) cells.push([x, y]);
    const old = this.cellRect(kind, i); if (old) for (let y = old.y; y < old.y + old.h; y++) for (let x = old.x; x < old.x + old.w; x++) if (f.cells[y * f.cols + x] === code) f.cells[y * f.cols + x] = kind === 'stairs' ? CODE.walk : CODE.wall;
    for (const [x, y] of cells) f.cells[y * f.cols + x] = code;
    if (kind === 'stairs') { const s = f.stairs[i]; Object.assign(s, r); if (dir) s.dir = dir; }
    else { const it: any = kind === 'window' ? f.windows[i] : f.doors[i]; it.cells = cells; if (dir && kind === 'window') it.dir = dir; }
  }
  /** AS: corner drag on a cell-span item; (ax, ay) the fixed opposite corner (world); always whole cells */
  resizeCells(kind: string, i: number, ax: number, ay: number, px: number, py: number) {
    const r0 = this.cellRect(kind, i); if (!r0) return; const it: any = this.cellItem(kind, i);
    const gx = Math.round(ax / C), gy = Math.round(ay / C); let ex = Math.round(px / C), ey = Math.round(py / C);
    if (ex === gx) ex = gx + (px >= ax ? 1 : -1); if (ey === gy) ey = gy + (py >= ay ? 1 : -1);
    let w = Math.abs(ex - gx), h = Math.abs(ey - gy);
    if (it && it.keep !== false) { const k = Math.max(w / r0.w, h / r0.h); w = Math.max(1, Math.round(r0.w * k)); h = Math.max(1, Math.round(r0.h * k)); }
    this.setCellRect(kind, i, { x: ex < gx ? gx - w : gx, y: ey < gy ? gy - h : gy, w, h });
  }
  cellItem(kind: string, i: number): any { const f = this.floor(); return kind === 'stairs' ? f.stairs[i] : kind === 'window' ? f.windows[i] : kind === 'door' ? f.doors[i] : f.objects[i]; }
  /** AS: turn a cell-span item by quarter turns about its centre (facing turns with it) */
  turnCells(kind: string, i: number, q: number) {
    const r = this.cellRect(kind, i), it = this.cellItem(kind, i); if (!r || !it || !(q = ((q % 4) + 4) % 4)) return;
    const odd = q % 2 === 1, w = odd ? r.h : r.w, h = odd ? r.w : r.h, cx = r.x + r.w / 2, cy = r.y + r.h / 2, ring: Dir[] = ['n', 'e', 's', 'w'];
    const dir = it.dir ? ring[(ring.indexOf(it.dir) + q) % 4] : undefined;
    this.setCellRect(kind, i, { x: Math.round(cx - w / 2), y: Math.round(cy - h / 2), w, h }, dir);
  }
  /** AS: rotation handle: set the angle (radians) of a prop or object */
  rotateTo(kind: 'prop' | 'obj', i: number, a: number) {
    const f = this.floor();
    if (kind === 'obj') { const o = f.objects[i]; if (!o) return; if (o.t === 'trap') return; let d = Math.round(a * 180 / Math.PI * 10) / 10; d = ((d % 360) + 360) % 360; o.ang = d; delete o.turn; return; }
    const p = (f.props || [])[i]; const d = PROP_DEFS[p?.kind]; if (!p || !d) return;
    if (d.faced) { const r90 = Math.round(a / (Math.PI / 2)) * (Math.PI / 2), face = faceFromRot(r90); p.face = face; delete p.diag; let t = a - FACE_ANG[face]; while (t > Math.PI) t -= 2 * Math.PI; while (t < -Math.PI) t += 2 * Math.PI; if (Math.abs(t) < 1e-4) delete p.tilt; else p.tilt = t; }
    else { p.rot = a; delete p.tilt; }
  }
  /** AS: which object is under world point (wx, wy) (its sized, turned box; topmost first) */
  objAt(wx: number, wy: number): number {
    const f = this.floor();
    for (let i = f.objects.length - 1; i >= 0; i--) {
      const b = objBox(f.objects[i], C), cs = Math.cos(b.rot), sn = Math.sin(b.rot), dx = wx - b.x, dy = wy - b.y;
      if (Math.abs(dx * cs + dy * sn) <= Math.max(b.w, 12) / 2 && Math.abs(-dx * sn + dy * cs) <= Math.max(b.h, 12) / 2) return i;
    }
    return -1;
  }
  resizeProp(i: number, ax: number, ay: number, hx: number, hy: number, rot: number, px: number, py: number, free = false) {
    const p = (this.floor().props || [])[i]; const d = PROP_DEFS[p?.kind]; if (!p || !d) return;
    const cs = Math.cos(rot), sn = Math.sin(rot), dx = px - ax, dy = py - ay;
    const lx = (dx * cs + dy * sn) * hx, ly = (-dx * sn + dy * cs) * hy, q = free || p.snapGrid === false ? 1 : C / 4;
    let W = Math.max(MIN_PROP, Math.round(lx / q) * q), H = Math.max(MIN_PROP, Math.round(ly / q) * q);
    if (p.keep !== false) { const cur = propSize(p), k = Math.max(W / cur.w, H / cur.h); W = Math.max(MIN_PROP, cur.w * k); H = Math.max(MIN_PROP, cur.h * k); } // AS
    const cx = hx * W / 2, cy = hy * H / 2;
    p.x = ax + cx * cs - cy * sn; p.y = ay + cx * sn + cy * cs;
    const f = d.faced ? faceOf(p) : 's', swap = f === 'e' || f === 'w';
    p.sw = Math.max(PROP_MIN_MUL, Math.min(PROP_MAX_MUL, (swap ? H : W) / d.w)); p.sh = Math.max(PROP_MIN_MUL, Math.min(PROP_MAX_MUL, (swap ? W : H) / d.h));
    delete p.scale;
  }
  dragGroup(start: GroupPos[], dx: number, dy: number, free = false): boolean {
    const f = this.floor(), g = C / 8; let moved = false;
    const cdx = Math.round(dx / C), cdy = Math.round(dy / C);
    for (const s of start) {
      if (s.kind === 'prop') {
        const p = (f.props || [])[s.i]; if (!p) continue;
        let nx = s.x + dx, ny = s.y + dy; if (!free) { nx = Math.round(nx / g) * g; ny = Math.round(ny / g) * g; }
        nx = Math.max(0, Math.min(f.cols * C, nx)); ny = Math.max(0, Math.min(f.rows * C, ny));
        if (nx !== p.x || ny !== p.y) { p.x = nx; p.y = ny; moved = true; }
      } else {
        const o = f.objects[s.i]; if (!o) continue;
        if (o.snapGrid === false && WALL_ONLY.has(o.t)) { // AS: wall buys: cell next to a wall, plus a free offset along it
          const wx = (s.x + 0.5) * C + (s.dx || 0) + dx, wy = (s.y + 0.5) * C + (s.dy || 0) + dy, sp = this.wallSpot(Math.floor(wx / C), Math.floor(wy / C)); if (!sp) continue;
          const lim = (v: number) => Math.round(Math.max(-C / 2, Math.min(C / 2, v)) * 10) / 10, ox = lim(wx - (sp.x + 0.5) * C), oy = lim(wy - (sp.y + 0.5) * C);
          if (sp.x !== o.x || sp.y !== o.y || ox !== (o.dx || 0) || oy !== (o.dy || 0)) { o.x = sp.x; o.y = sp.y; if (ox) o.dx = ox; else delete o.dx; if (oy) o.dy = oy; else delete o.dy; moved = true; }
          continue;
        }
        if (o.snapGrid === false && !WALL_ONLY.has(o.t)) { // AS: off-grid objects move freely (centre = cell centre + offset)
          const wx = Math.max(0, Math.min(f.cols * C - 1, (s.x + 0.5) * C + (s.dx || 0) + dx)), wy = Math.max(0, Math.min(f.rows * C - 1, (s.y + 0.5) * C + (s.dy || 0) + dy));
          if (this.setObjCentre(o, wx, wy)) moved = true; continue;
        }
        let nx = Math.max(0, Math.min(f.cols - 1, s.x + cdx)), ny = Math.max(0, Math.min(f.rows - 1, s.y + cdy));
        if (WALL_ONLY.has(o.t)) { const w = this.wallSpot(nx, ny); if (!w) continue; nx = w.x; ny = w.y; }
        if (nx !== o.x || ny !== o.y) { o.x = nx; o.y = ny; moved = true; }
      }
    }
    return moved;
  }
  /** arrow keys: objects one cell, props one 1/8 cell (big = a whole cell); windows/doors/stairs as before */
  nudge(dx: number, dy: number, big = false): boolean {
    const g = this.group(); if (!g.length) return false;
    if (g.length === 1 && g[0].kind !== 'obj' && g[0].kind !== 'prop') return this.moveSel(dx, dy);
    const start = this.groupStart(), hasObj = start.some(s => s.kind === 'obj');
    const step = hasObj || big ? C : C / 8;
    return this.dragGroup(start, dx * step, dy * step, false);
  }
  deleteGroup(): boolean {
    const g = this.group(); if (!g.length) return false;
    if (g.length === 1) { const r = this.deleteSel(); this.multi = []; return r; }
    const f = this.floor();
    const objs = g.filter(q => q.kind === 'obj').map(q => q.i).sort((a, b) => b - a), props = g.filter(q => q.kind === 'prop').map(q => q.i).sort((a, b) => b - a);
    for (const i of objs) f.objects.splice(i, 1);
    for (const i of props) (f.props || []).splice(i, 1);
    this.sel = null; this.multi = []; return true;
  }
  /** Ctrl+D: copy the selected objects/props one step over and select the copies */
  duplicateGroup(): number {
    const f = this.floor(), out: Pick[] = [];
    for (const q of this.group()) {
      if (q.kind === 'prop') { const p = (f.props || [])[q.i]; if (!p) continue; f.props!.push({ ...JSON.parse(JSON.stringify(p)), x: Math.min(f.cols * C, p.x + C / 2), y: Math.min(f.rows * C, p.y + C / 2) }); out.push({ kind: 'prop', i: f.props!.length - 1 }); }
      else if (q.kind === 'obj') {
        const o = f.objects[q.i]; if (!o || o.t === 'pspawn') continue;
        let spot: { x: number; y: number } | null = null;
        for (const [ax, ay] of [[1, 0], [0, 1], [-1, 0], [0, -1], [2, 0], [0, 2], [1, 1]]) {
          let x = o.x + ax, y = o.y + ay; if (x < 0 || y < 0 || x >= f.cols || y >= f.rows) continue;
          if (WALL_ONLY.has(o.t)) { const w = this.wallSpot(x, y); if (!w) continue; x = w.x; y = w.y; }
          if (f.objects.some(b => b.x === x && b.y === y)) continue;
          spot = { x, y }; break;
        }
        if (!spot) continue;
        f.objects.push({ ...JSON.parse(JSON.stringify(o)), x: spot.x, y: spot.y }); out.push({ kind: 'obj', i: f.objects.length - 1 });
      }
    }
    if (out.length) this.setGroup(out);
    return out.length;
  }
  /** marquee: objects whose cell centre and props whose centre fall in the world rectangle */
  inRect(x0: number, y0: number, x1: number, y1: number, okObj: (t: string) => boolean = () => true, okProp = true): Pick[] {
    const f = this.floor(), ax = Math.min(x0, x1), bx = Math.max(x0, x1), ay = Math.min(y0, y1), by = Math.max(y0, y1), out: Pick[] = [];
    f.objects.forEach((o, i) => { const cx = (o.x + 0.5) * C, cy = (o.y + 0.5) * C; if (cx >= ax && cx <= bx && cy >= ay && cy <= by && okObj(o.t)) out.push({ kind: 'obj', i }); });
    if (okProp) (f.props || []).forEach((p, i) => { if (p.x >= ax && p.x <= bx && p.y >= ay && p.y <= by) out.push({ kind: 'prop', i }); });
    return out;
  }
  deleteSel(): boolean {
    const f = this.floor(), s = this.sel, it = this.selItem(); if (!s || !it) return false;
    if (s.kind === 'obj') f.objects.splice(s.i, 1);
    else if (s.kind === 'prop') { this.removeProp(s.i); return true; }
    else { for (const [x, y] of this.selCells()) f.cells[y * f.cols + x] = 0; if (s.kind === 'stairs') f.stairs.splice(s.i, 1); }
    this.sel = null; return true;
  }
  setProp(key: string, val: any) {
    const it = this.selItem(); if (!it) return;
    it[key] = val;
    if (it.t === 'gun' && key === 'weapon' && WEAPONS[val]) { it.cost = WEAPONS[val].cost || 1000; it.ammo = Math.ceil(it.cost / 2); }
    if (it.t === 'perk' && key === 'perk' && PERKS[val]) it.cost = PERKS[val].cost;
  }
  /** R / Shift+R: turn the selection one 45° step. Traps and windows/stairs keep their working direction (90° steps). */
  turnSel(dir: 1 | -1): boolean {
    const s = this.sel, it = this.selItem(); if (!s || !it) return false;
    if (s.kind === 'prop') { turnProp(it, dir); return true; }
    if (s.kind === 'obj' && it.t !== 'trap') { const t = (((it.turn || 0) + dir) % 8 + 8) % 8; if (t) it.turn = t; else delete it.turn; return true; }
    if (!it.dir) return false;
    const o: Dir[] = ['n', 'e', 's', 'w']; it.dir = o[(o.indexOf(it.dir) + (dir > 0 ? 1 : 3)) % 4]; return true;
  }
  /** Grow every floor by one original-map-sized chunk (see sim/expand). Returns the shift applied to old content, or null if too big. */
  expand(dir: ExpandDir) {
    const r = expandMap(this.map, dir); if (!r) return null;
    this.colSrc = this.map.floors.map(() => null); // old collision pictures no longer line up
    this.sel = null; return r;
  }
  /** Wall-buys hang on a wall: tapping a wall cell puts it on the open cell in front; an open cell must touch a wall. */
  wallSpot(cx: number, cy: number, wx?: number, wy?: number): { x: number; y: number } | null {
    const f = this.floor(), at = (x: number, y: number) => x < 0 || y < 0 || x >= f.cols || y >= f.rows ? -1 : f.cells[y * f.cols + x];
    const open = (x: number, y: number) => { const v = at(x, y); return v === CODE.walk || v === CODE.pspawn || v === CODE.zspawn; };
    const nb: [number, number][] = [[0, -1], [1, 0], [0, 1], [-1, 0]];
    if (at(cx, cy) === CODE.wall) {
      const cands = nb.map(([dx, dy]) => ({ x: cx + dx, y: cy + dy })).filter(q => open(q.x, q.y));
      if (!cands.length) return null;
      if (wx == null || wy == null) return cands[0];
      cands.sort((a, b) => Math.hypot((a.x + 0.5) * C - wx, (a.y + 0.5) * C - wy!) - Math.hypot((b.x + 0.5) * C - wx, (b.y + 0.5) * C - wy!));
      return cands[0];
    }
    if (open(cx, cy) && nb.some(([dx, dy]) => at(cx + dx, cy + dy) === CODE.wall)) return { x: cx, y: cy };
    return null;
  }
  /** W: add (or with remove=true drop) the pad at floor pf cell (x,y) to a teleporter's link list; places a pad there if none. */
  linkPad(tf: number, ti: number, pf: number, x: number, y: number, remove = false): boolean {
    const tel = this.map.floors[tf]?.objects[ti], F = this.map.floors[pf]; if (!tel || tel.t !== 'tel' || !F) return false;
    const list = (tel.pads || []).filter(([a, b, c]) => !(a === pf && b === x && c === y));
    if (remove) { if (list.length) tel.pads = list; else delete tel.pads; return true; }
    if (x < 0 || y < 0 || x >= F.cols || y >= F.rows) return false;
    if (!F.objects.some(o => o.t === 'pad' && o.x === x && o.y === y)) { if (F.objects.some(o => o.x === x && o.y === y)) return false; F.objects.push({ t: 'pad', x, y }); }
    list.push([pf, x, y]); tel.pads = list.slice(0, 16); return true;
  }
  /** pads a teleporter needs: its list, or every pad on the map when it lists none */
  telPads(tf: number, ti: number): [number, number, number][] {
    const tel = this.map.floors[tf]?.objects[ti]; if (!tel) return [];
    if (tel.pads && tel.pads.length) return tel.pads;
    const out: [number, number, number][] = []; this.map.floors.forEach((F, fi) => F.objects.forEach(o => { if (o.t === 'pad') out.push([fi, o.x, o.y]); })); return out;
  }
  rotateSel() { const it = this.selItem(); if (!it || !it.dir) return; const o: Dir[] = ['n', 'e', 's', 'w']; it.dir = o[(o.indexOf(it.dir) + 1) % 4]; }

  // ---------- floors ----------
  addFloor(name?: string, select = true) {
    const f0 = this.map.floors[0];
    this.map.floors.push(blankFloor(f0.cols, f0.rows, name || 'Floor ' + (this.map.floors.length + 1)));
    this.colSrc.push(null);
    if (select) { this.fi = this.map.floors.length - 1; this.sel = null; }
  }
  removeFloor(i = this.fi): boolean {
    if (this.map.floors.length <= 1) return false;
    this.map.floors.splice(i, 1); this.colSrc.splice(i, 1);
    for (const f of this.map.floors) { f.stairs = f.stairs.filter(s => s.to !== i); f.stairs.forEach(s => { if (s.to > i) s.to--; }); }
    this.fi = Math.max(0, Math.min(this.fi, this.map.floors.length - 1)); this.sel = null; return true;
  }
  setFloor(i: number) { this.fi = Math.max(0, Math.min(this.map.floors.length - 1, i)); this.sel = null; }

  // ---------- pictures and legend ----------
  /** New background picture. An empty floor takes its size from the picture. */
  setBackground(dataURL: string, pxW: number, pxH: number) {
    const f = this.floor(), empty = !f.cells.some(v => v) && !f.objects.length;
    f.bg = dataURL;
    if (empty) this.resizeFloor(Math.max(4, Math.ceil(pxW / this.map.cellPx)), Math.max(4, Math.ceil(pxH / this.map.cellPx)));
  }
  resizeFloor(cols: number, rows: number) {
    for (const f of this.map.floors) {
      const nc = new Uint8Array(cols * rows);
      for (let y = 0; y < Math.min(rows, f.rows); y++) for (let x = 0; x < Math.min(cols, f.cols); x++) nc[y * cols + x] = f.cells[y * f.cols + x];
      const logic = f.logicSub, paint = f.paintSub, oc = f.cols, orow = f.rows;
      f.cells = nc; f.cols = cols; f.rows = rows;
      if (logic) {
        f.logicSub = resizeSub(logic, oc, orow, cols, rows, k => new Uint8Array(k));
      }
      if (paint) {
        f.paintSub = resizeSub(paint, oc, orow, cols, rows, k => new Uint16Array(k));
      }
      f.objects = f.objects.filter(o => o.x < cols && o.y < rows);
    }
    this.map.floors.forEach((_, i) => this.regroup(i));
  }
  /** Read a colour collision picture into the current floor. */
  importCollision(img: ImageDataLike) {
    this.colSrc[this.fi] = img;
    const f = this.floor();
    const g = gridFromImageData(img, this.map.cellPx, legendOf(this.map), f.bg ? f.cols : undefined, f.bg ? f.rows : undefined);
    if (!f.bg && (g.cols !== f.cols || g.rows !== f.rows)) { for (const fl of this.map.floors) if (fl !== f && !fl.cells.some(v => v)) { fl.cols = g.cols; fl.rows = g.rows; fl.cells = new Uint8Array(g.cols * g.rows); } }
    f.cols = g.cols; f.rows = g.rows; f.cells = g.cells;
    f.logicSub = expandCells(f.cells, f.cols, f.rows);
    f.objects = f.objects.filter(o => o.x < f.cols && o.y < f.rows);
    this.regroup(this.fi);
    return this.counts();
  }
  rereadAll() { this.colSrc.forEach((img, i) => { if (img) { const f = this.map.floors[i], g = gridFromImageData(img, this.map.cellPx, legendOf(this.map), f.cols, f.rows); f.cells = g.cells; this.regroup(i); } }); }
  setLegend(key: string, value: string | number) { (this.map.legend as any)[key] = value; this.rereadAll(); }
  /** This floor as a colour collision picture (RGBA, cellPx pixels per cell; white = walkable). */
  collisionImageData(fi = this.fi): { width: number; height: number; data: Uint8ClampedArray } {
    const f = this.map.floors[fi], k = this.map.cellPx, W = f.cols * k, H = f.rows * k, d = new Uint8ClampedArray(W * H * 4).fill(255), leg = legendOf(this.map);
    const rgb: Record<number, [number, number, number]> = {}; CLASSES.forEach(n => { rgb[CODE[n]] = hexRgb((leg as any)[n]); });
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const q = rgb[f.cells[Math.floor(y / k) * f.cols + Math.floor(x / k)]]; if (q) { const o = (y * W + x) * 4; d[o] = q[0]; d[o + 1] = q[1]; d[o + 2] = q[2]; } }
    return { width: W, height: H, data: d };
  }
  counts(f = this.floor()) { const n = { wall: 0, window: 0, door: 0, stairs: 0 }; for (const v of f.cells) { if (v === 1) n.wall++; else if (v === 2) n.window++; else if (v === 3) n.door++; else if (v === 4) n.stairs++; } return n; }

  // ---------- checks before play-testing ----------
  warnings(): string[] {
    const out: string[] = [];
    if (!this.playerSpawn()) out.push('No player start yet: the game will use the middle of the first floor.');
    const anyWin = this.map.floors.some(f => f.windows.length), anyZ = this.map.floors.some(f => f.objects.some(o => o.t === 'zspawn') || f.cells.some(v => v === CODE.zspawn));
    if (!anyWin && !anyZ) out.push('No windows or zombie spawns: zombies will have nowhere to come from.');
    this.map.floors.forEach((f, i) => f.stairs.forEach(s => { if (s.to < 0 || s.to >= this.map.floors.length) out.push(`Stairs on "${f.name}" lead nowhere. Pick a floor in their settings.`); }));
    return out;
  }

  // ---------- sub-block logic + paint ----------
  ensureLogic(f = this.floor()) {
    if (!f.logicSub || f.logicSub.length !== subLen(f.cols, f.rows)) f.logicSub = expandCells(f.cells, f.cols, f.rows);
    return f.logicSub;
  }
  ensurePaint(f = this.floor()) {
    if (!f.paintSub || f.paintSub.length !== subLen(f.cols, f.rows)) f.paintSub = new Uint16Array(subLen(f.cols, f.rows));
    return f.paintSub;
  }
  fillCellLogic(cx: number, cy: number, v: number, f = this.floor()) {
    fillCellSub(this.ensureLogic(f), f.cols, cx, cy, v);
  }
  syncLogicCells(f = this.floor()) {
    const sub = this.ensureLogic(f);
    f.cells = collapseCells(sub, f.cols, f.rows);
  }
  /** Paint a block of `size` sub-cells (8=full cell, 4=half, 2=quarter, 1=eighth) in world units. */
  paintLogicWorld(wx: number, wy: number, size: number, code: PaintCode) {
    const f = this.floor(), sub = this.ensureLogic(f);
    paintSub(sub, f.cols, f.rows, wx, wy, size, CODE[code]);
    this.syncLogicCells(f);
  }
  fillLogicWorld(wx: number, wy: number, code: PaintCode) {
    const f = this.floor(), sub = this.ensureLogic(f);
    fillSub(sub, f.cols, f.rows, wx, wy, CODE[code]);
    this.syncLogicCells(f);
  }
  rectLogicWorld(x0: number, y0: number, x1: number, y1: number, code: PaintCode) {
    const f = this.floor(), sub = this.ensureLogic(f);
    paintSubRect(sub, f.cols, f.rows, x0, y0, x1, y1, 1, CODE[code]);
    this.syncLogicCells(f);
  }
  sampleLogicWorld(wx: number, wy: number) { return sampleSub(this.ensureLogic(), this.floor().cols, this.floor().rows, wx, wy); }
  paintTexWorld(wx: number, wy: number, size: number, texId: number) {
    const f = this.floor(), sub = this.ensurePaint(f);
    paintSub(sub, f.cols, f.rows, wx, wy, size, texId);
  }
  fillTexWorld(wx: number, wy: number, texId: number) {
    const f = this.floor(), sub = this.ensurePaint(f);
    fillSub(sub, f.cols, f.rows, wx, wy, texId);
  }
  rectTexWorld(x0: number, y0: number, x1: number, y1: number, texId: number) {
    const f = this.floor(), sub = this.ensurePaint(f);
    paintSubRect(sub, f.cols, f.rows, x0, y0, x1, y1, 1, texId);
  }
  sampleTexWorld(wx: number, wy: number) { return sampleSub(this.ensurePaint(), this.floor().cols, this.floor().rows, wx, wy); }

  // ---------- textures, guns, box (saved with the map) ----------
  textures(): MapTexture[] { if (!this.map.textures) this.map.textures = []; return this.map.textures; }

  props(): MapProp[] { const f = this.floor(); return f.props || (f.props = []); }
  placeProp(kind: string, x: number, y: number, snap = true): number {
    if (!PROP_DEFS[kind]) return -1;
    const f = this.floor();
    if (!f.props) f.props = [];
    let px = x, py = y;
    if (snap) { const g = C / 8; px = Math.round(x / g) * g; py = Math.round(y / g) * g; }
    f.props.push({ kind, x: px, y: py, rot: 0, scale: 1 });
    this.sel = { kind: 'prop', i: f.props.length - 1 };
    return f.props.length - 1;
  }
  hitProp(wx: number, wy: number): number {
    const list = this.props();
    for (let i = list.length - 1; i >= 0; i--) {
      const p = list[i], { w, h, rot } = propSize(p);
      const dx = wx - p.x, dy = wy - p.y, c = Math.cos(-rot), s = Math.sin(-rot);
      const lx = dx * c - dy * s, ly = dx * s + dy * c;
      if (Math.abs(lx) <= w / 2 + 4 && Math.abs(ly) <= h / 2 + 4) return i;
    }
    return -1;
  }
  moveProp(i: number, x: number, y: number, snap = true) {
    const p = this.props()[i]; if (!p) return;
    if (snap) { const g = C / 8; p.x = Math.round(x / g) * g; p.y = Math.round(y / g) * g; }
    else { p.x = x; p.y = y; }
  }
  rotateProp(i: number, da: number) { const p = this.props()[i]; if (p) p.rot = (p.rot || 0) + da; }
  scaleProp(i: number, f: number) { const p = this.props()[i]; if (p) p.scale = Math.max(0.4, Math.min(2.5, (p.scale || 1) * f)); }
  togglePropBlock(i: number) {
    const p = this.props()[i]; if (!p) return;
    const on = propCoverOf(p) !== 'none';
    p.block = on ? false : undefined;
    if (!on) delete p.cover;
  }
  removeProp(i: number) { const list = this.props(); if (i >= 0 && i < list.length) list.splice(i, 1); this.sel = null; }
  setEgg(partial: Partial<EggSettings>) { this.map.egg = { ...(this.map.egg || defaultEgg()), ...partial }; }
  setFeel(partial: Partial<FeelSettings>) { this.map.feel = { ...(this.map.feel || defaultFeel()), ...partial }; }
  setPower(partial: Partial<PowerSettings>) { this.map.power = { ...(this.map.power || defaultPower()), ...partial }; }
  addTexture(t: MapTexture) { const list = this.textures(); const i = list.findIndex(x => x.id === t.id); if (i >= 0) list[i] = t; else list.push(t); }
  removeTexture(id: number) {
    this.textures().splice(this.textures().findIndex(t => t.id === id), 1);
    for (const f of this.map.floors) if (f.paintSub) for (let i = 0; i < f.paintSub.length; i++) if (f.paintSub[i] === id) f.paintSub[i] = 0;
  }
  nextTexId() { return (this.textures().reduce((m, t) => Math.max(m, t.id), 0) || 0) + 1; }
  guns(): Record<string, WeaponDef> { if (!this.map.guns) this.map.guns = {}; return this.map.guns; }
  setGun(id: string, def: WeaponDef) { this.guns()[id] = def; this.ensureBoxWeights(); }
  removeGun(id: string) { delete this.guns()[id]; if (this.map.box && this.map.box.weights) delete this.map.box.weights[id]; }
  addCustomGun(name = 'Custom gun'): string {
    const id = gunIdFromName(name, { ...WEAPONS, ...this.guns() });
    this.setGun(id, blankGun(name));
    return id;
  }
  setGunSprite(id: string, src: string | null) {
    const base = this.guns()[id] || WEAPONS[id] || blankGun(id);
    const d = { ...base };
    if (src) d.sprite = src; else delete d.sprite;
    this.setGun(id, d);
  }
  addSlices(src: string, name: string, slices: { sx: number; sy: number; sw: number; sh: number }[]): number[] {
    const ids: number[] = [];
    for (let i = 0; i < slices.length; i++) {
      const id = this.nextTexId();
      this.addTexture({ id, name: (name + ' ' + (i + 1)).slice(0, 40), src, ...slices[i] });
      ids.push(id);
    }
    return ids;
  }
  setTexCrop(id: number, r: { sx: number; sy: number; sw: number; sh: number }) {
    const t = this.textures().find(x => x.id === id);
    if (t) { t.sx = r.sx; t.sy = r.sy; t.sw = r.sw; t.sh = r.sh; }
  }
  box(): BoxSettings { if (!this.map.box) this.map.box = defaultBox({ ...WEAPONS, ...this.guns() }); return this.map.box; }
  setBox(partial: Partial<BoxSettings>) { const b = this.box(); Object.assign(b, partial); if (partial.weights) b.weights = { ...partial.weights }; }
  ensureBoxWeights() {
    const b = this.box(), all = { ...WEAPONS, ...this.guns() };
    for (const id of Object.keys(all)) if (b.weights[id] == null) b.weights[id] = all[id].weight ?? (all[id].crate ? 8 : (all[id].cost ? 6 : 0));
  }
}


function rectOf(c: [number, number][]) { const xs = c.map(v => v[0]), ys = c.map(v => v[1]), x = Math.min(...xs), y = Math.min(...ys); return { x, y, w: Math.max(...xs) - x + 1, h: Math.max(...ys) - y + 1 }; }
