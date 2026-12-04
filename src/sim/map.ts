/* The Groanyard map file format ("groanyard-map", version 1). It is the same file the PocketOS
   level editor exports, so maps made there load here unchanged.
   A map has floors. Each floor has a cell grid (read from the color collision image), an optional
   background picture (a data: URL), and windows, doors, stairs and objects placed in cell units. */

import { parseGun } from './weapons';
import { parseBox } from './box';
import { MapProp, parseProps } from './props';
import { EggSettings, parseEgg } from './egg';
import { FeelSettings, parseFeel } from './feels';
import { PowerSettings, parsePower } from './power';
import { MapTrap, parseTraps } from './traps';
import { subLen, expandCells, subUniform, repairLogic } from './subgrid';

export const CODE = { walk: 0, wall: 1, window: 2, door: 3, stairs: 4, zspawn: 5, pspawn: 6, invis: 7 } as const;
export const DEFAULT_LEGEND = { wall: '#ff0000', window: '#00ff00', door: '#0000ff', stairs: '#ffff00', zspawn: '#ff00ff', pspawn: '#00ffff', invis: '#ff8c8c', tol: 90 };
export type Dir = 'n' | 's' | 'e' | 'w';
export const DIRV: Record<Dir, [number, number]> = { n: [0, -1], s: [0, 1], e: [1, 0], w: [-1, 0] };

export interface MapWindow { cells: [number, number][]; dir: Dir }
export interface MapDoor { cells: [number, number][]; cost: number; name: string; power?: boolean }
export interface MapStairs { x: number; y: number; w: number; h: number; dir: Dir; to: number; manual?: boolean }
export interface MapObject { t: string; x: number; y: number; /** AS: size multipliers (1 = one cell; the box is 2×1) */ sw?: number; sh?: number; /** AS: corner drags keep the proportions (default on) */ keep?: boolean; /** AS: free angle in degrees (overrides turn); off-grid offset in world units */ ang?: number; dx?: number; dy?: number; /** AS: snap rotation to 15° / snap to grid (default on) */ snapRot?: boolean; snapGrid?: boolean; weapon?: string; perk?: string; cost?: number; ammo?: number; power?: boolean; dir?: Dir; span?: number; kind?: string; /** visual turn in 45° steps, 0-7 */ turn?: number; /** teleporter: its link pads as [floor, x, y] cells (none = every pad) */ pads?: [number, number, number][] }
export interface MapTexture { id: number; name: string; src: string; sx?: number; sy?: number; sw?: number; sh?: number; /** the picture spans this many cells before repeating */ rep?: number }
export interface MapFloor {
  name: string; cols: number; rows: number; bg: string | null; bgStyle?: string | null;
  cells: Uint8Array; windows: MapWindow[]; doors: MapDoor[]; stairs: MapStairs[]; objects: MapObject[];
  /** 8×8 logic codes per cell. Missing means every sub-cell matches `cells`. */
  logicSub?: Uint8Array;
  /** 8×8 texture ids per cell (0 = none). */
  paintSub?: Uint16Array;
  props?: MapProp[];
  traps?: MapTrap[];
  /** where the background picture sits, in cells [x, y, w, h] (after the map was expanded); missing = the whole floor */
  bgRect?: [number, number, number, number];
}
export interface GMap {
  format: 'groanyard-map'; version: 1; name: string; cellPx: number; legend: typeof DEFAULT_LEGEND; floors: MapFloor[];
  builtin?: boolean;
  textures?: MapTexture[];
  guns?: Record<string, import('./data').WeaponDef>;
  box?: import('./box').BoxSettings;
  egg?: EggSettings;
  feel?: FeelSettings;
  power?: PowerSettings;
  /** size of one expansion step (the map's first size), in cells */
  chunk?: { cols: number; rows: number };
}

export function rle(cells: ArrayLike<number>): string {
  const out: string[] = []; let i = 0;
  while (i < cells.length) { const c = cells[i]; let n = 1; while (i + n < cells.length && cells[i + n] === c) n++; out.push(n > 1 ? c + '*' + n : String(c)); i += n; }
  return out.join('.');
}
export function unrle(s: string, len: number): Uint8Array {
  const cells = new Uint8Array(len); fillRle(cells, s, len); return cells;
}
export function unrle16(s: string, len: number): Uint16Array {
  const cells = new Uint16Array(len); fillRle(cells, s, len); return cells;
}
function fillRle(cells: Uint8Array | Uint16Array, s: string, len: number) {
  let i = 0;
  String(s || '').split('.').forEach(part => {
    if (!part) return;
    const a = part.split('*'), c = (+a[0]) | 0, n = a.length > 1 ? (+a[1]) | 0 : 1;
    for (let k = 0; k < n && i < len; k++) cells[i++] = c;
  });
}

function legendOf(src: any) { const L: any = {}; const s = (src && src.legend) || {}; for (const k in DEFAULT_LEGEND) L[k] = s[k] != null ? s[k] : (DEFAULT_LEGEND as any)[k]; return L; }
const isDir = (d: any): d is Dir => d === 'n' || d === 's' || d === 'e' || d === 'w';
const cellList = (a: any): [number, number][] => Array.isArray(a) ? a.filter((c: any) => Array.isArray(c) && c.length >= 2).map((c: any) => [c[0] | 0, c[1] | 0] as [number, number]) : [];

/** Read a map file (text or already-parsed JSON). Throws a friendly error for anything else. */
export function parseMap(text: string | object): GMap {
  const j: any = typeof text === 'string' ? JSON.parse(text) : text;
  if (!j || j.format !== 'groanyard-map' || !Array.isArray(j.floors) || !j.floors.length) throw new Error('That is not a Groanyard map file.');
  const map: GMap = { format: 'groanyard-map', version: 1, name: String(j.name || 'Map').slice(0, 40), cellPx: Math.max(4, Math.min(256, +j.cellPx || 32)), legend: legendOf(j), floors: [] };
  j.floors.slice(0, 8).forEach((f: any, i: number) => {
    const cols = Math.max(4, Math.min(512, f.cols | 0)), rows = Math.max(4, Math.min(512, f.rows | 0));
    map.floors.push({
      name: String(f.name || 'Floor ' + (i + 1)).slice(0, 30), cols, rows,
      bg: typeof f.bg === 'string' && f.bg.indexOf('data:image/') === 0 ? f.bg : (typeof f.bg === 'string' && /^[\w./-]+\.(png|jpe?g|webp)$/i.test(f.bg) ? f.bg : null),
      bgStyle: f.bgStyle || null,
      cells: f.cells instanceof Uint8Array ? f.cells : unrle(f.cells, cols * rows),
      windows: (f.windows || []).map((w: any) => ({ cells: cellList(w.cells), dir: isDir(w.dir) ? w.dir : 'n', ...shapeFlags(w) })),
      doors: (f.doors || []).map((d: any, k: number) => ({ cells: cellList(d.cells), cost: Math.max(0, d.cost | 0), name: String(d.name || 'Door ' + (k + 1)).slice(0, 30), ...(d.power ? { power: true } : {}), ...shapeFlags(d) })),
      stairs: (f.stairs || []).map((s: any) => ({ x: s.x | 0, y: s.y | 0, w: Math.max(1, s.w | 0), h: Math.max(1, s.h | 0), dir: isDir(s.dir) ? s.dir : 'n', to: s.to | 0, ...(s.manual ? { manual: true } : {}), ...shapeFlags(s) })),
      objects: (f.objects || []).filter((o: any) => o && typeof o.t === 'string').map((o: any) => ({ ...o, x: o.x | 0, y: o.y | 0 })),
      logicSub: f.logicSub instanceof Uint8Array ? f.logicSub : (typeof f.logicSub === 'string' ? unrle(f.logicSub, cols * rows * 64) : undefined),
      paintSub: f.paintSub instanceof Uint16Array ? f.paintSub : (typeof f.paintSub === 'string' ? unrle16(f.paintSub, cols * rows * 64) : undefined)
    });
    const fl = map.floors[map.floors.length - 1];
    if (fl.logicSub && fl.logicSub.length !== cols * rows * 64) fl.logicSub = undefined;
    if (fl.paintSub && fl.paintSub.length !== cols * rows * 64) fl.paintSub = undefined;
    if (fl.logicSub && fl.cells.length === cols * rows) repairLogic(fl.logicSub, fl.cells, cols, rows);
    const props = parseProps(f.props);
    if (props.length) fl.props = props;
    const traps = parseTraps(f.traps);
    if (traps.length) (fl as any).traps = traps;
    if (Array.isArray(f.bgRect) && f.bgRect.length === 4 && f.bgRect.every((v: any) => Number.isFinite(+v))) fl.bgRect = f.bgRect.map((v: any) => +v | 0) as any;
  });
  if (Array.isArray(j.textures)) {
    const okSrc = (s: string) => {
      if (typeof s !== 'string' || s.length > 8_000_000) return false;
      if (s.startsWith('data:image/')) return true;
      if (s.includes('://') || s.includes('..')) return false;
      return /^(?:\.\/)?(?:starter-pack|textures)\//.test(s) || /^[\w./-]+\.(png|jpe?g|webp|gif)$/i.test(s);
    };
    map.textures = j.textures.filter((t: any) => t && okSrc(String(t.src)))
      .slice(0, 400).map((t: any, i: number) => {
        const o: any = { id: Math.max(1, t.id | 0) || i + 1, name: String(t.name || 'Texture').slice(0, 40), src: String(t.src) };
        if (t.sx != null) o.sx = t.sx | 0; if (t.sy != null) o.sy = t.sy | 0;
        if (t.sw != null) o.sw = t.sw | 0; if (t.sh != null) o.sh = t.sh | 0;
        if (t.rep != null && Number(t.rep) >= 1) o.rep = Math.min(16, Number(t.rep) | 0);
        return o;
      });
  }
  if (j.guns && typeof j.guns === 'object') {
    const guns: any = {};
    for (const id of Object.keys(j.guns).slice(0, 80)) {
      const g = parseGun(j.guns[id], id); if (g) guns[String(id).slice(0, 28)] = g;
    }
    if (Object.keys(guns).length) map.guns = guns;
  }
  if (j.box) map.box = parseBox(j.box);
  if (j.egg) map.egg = parseEgg(j.egg);
  if (j.feel) map.feel = parseFeel(j.feel);
  if (j.power) map.power = parsePower(j.power);
  if (j.chunk && j.chunk.cols > 0 && j.chunk.rows > 0) map.chunk = { cols: Math.min(512, j.chunk.cols | 0), rows: Math.min(512, j.chunk.rows | 0) };
  return map;
}

export function serializeMap(map: GMap): string {
  const floors = map.floors.map(f => {
    const o: any = { name: f.name, cols: f.cols, rows: f.rows, bg: f.bg || null, bgStyle: f.bgStyle || null, cells: rle(f.cells), windows: f.windows, doors: f.doors, stairs: f.stairs, objects: f.objects };
    if (f.traps && f.traps.length) o.traps = f.traps;
    if (f.logicSub && f.logicSub.length === f.cols * f.rows * 64) o.logicSub = rle(f.logicSub);
    if (f.paintSub && f.paintSub.length === f.cols * f.rows * 64 && f.paintSub.some(v => v)) o.paintSub = rle(f.paintSub);
    if (f.props && f.props.length) o.props = f.props;
    if (f.bgRect) o.bgRect = f.bgRect;
    return o;
  });
  const out: any = { format: 'groanyard-map', version: 1, name: map.name, cellPx: map.cellPx, legend: map.legend, floors };
  if (map.textures && map.textures.length) out.textures = map.textures;
  if (map.guns && Object.keys(map.guns).length) out.guns = map.guns;
  if (map.box) out.box = map.box;
  if (map.chunk) out.chunk = map.chunk;
  if (map.egg) out.egg = map.egg;
  if (map.feel) out.feel = map.feel;
  if (map.power) out.power = map.power;
  return JSON.stringify(out);
}

export function components(cells: ArrayLike<number>, cols: number, rows: number, code: number): [number, number][][] {
  const seen = new Uint8Array(cells.length), out: [number, number][][] = [];
  for (let i = 0; i < cells.length; i++) {
    if (cells[i] !== code || seen[i]) continue;
    const comp: [number, number][] = [], st = [i]; seen[i] = 1;
    while (st.length) {
      const c = st.pop()!, x = c % cols, y = (c - x) / cols; comp.push([x, y]);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
        const ni = ny * cols + nx; if (!seen[ni] && cells[ni] === code) { seen[ni] = 1; st.push(ni); }
      }
    }
    out.push(comp);
  }
  return out;
}

/* ---------- built-in maps, written as text so they are easy to read and change ----------
   Legend: '#' wall  '.' floor  'W' window (dir is guessed: the side facing outside ' ')  ' ' outside
           'D' door (letters a..z after the map give names/prices)  'S' stairs  'P' player spawn
           'o' furniture (solid)  and objects are listed separately in cell coordinates. */
export interface AsciiFloor { name: string; rows: string[]; doors?: { name: string; cost: number }[]; stairs?: MapStairs[]; objects?: MapObject[] }

export function mapFromAscii(name: string, floors: AsciiFloor[]): GMap {
  const out: GMap = { format: 'groanyard-map', version: 1, name, cellPx: 40, legend: legendOf(null), floors: [], builtin: true };
  for (const af of floors) {
    const rows = af.rows.length, cols = Math.max(...af.rows.map(r => r.length));
    const cells = new Uint8Array(cols * rows);
    const ch = (x: number, y: number) => (y >= 0 && y < rows && x >= 0 && x < cols ? (af.rows[y][x] || ' ') : ' ');
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
      const c = ch(x, y);
      cells[y * cols + x] = c === '#' || c === 'o' ? CODE.wall : c === 'W' ? CODE.window : c === 'D' ? CODE.door : c === 'S' ? CODE.stairs : c === ' ' ? CODE.zspawn : 0;
    }
    // outside cells: keep magenta (spawn zone) only near windows, the rest just walkable ground
    const f: MapFloor = { name: af.name, cols, rows, bg: null, bgStyle: 'placeholder', cells, windows: [], doors: [], stairs: af.stairs || [], objects: [...(af.objects || [])] };
    for (const comp of components(cells, cols, rows, CODE.window)) {
      let dir: Dir = 'n';
      for (const d of ['n', 's', 'e', 'w'] as Dir[]) { const [vx, vy] = DIRV[d]; if (comp.every(([x, y]) => ch(x + vx, y + vy) === ' ')) { dir = d; break; } }
      f.windows.push({ cells: comp, dir });
    }
    components(cells, cols, rows, CODE.door).forEach((comp, i) => {
      const meta = (af.doors || [])[i] || { name: 'Door ' + (i + 1), cost: 750 + 250 * Math.min(i, 4) };
      f.doors.push({ cells: comp, cost: meta.cost, name: meta.name });
    });
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) if (ch(x, y) === 'P') f.objects.push({ t: 'pspawn', x, y });
    // outside ground that is not right next to a window becomes plain walkable ground (0)
    for (let i = 0; i < cells.length; i++) if (cells[i] === CODE.zspawn) {
      const x = i % cols, y = (i - x) / cols; let near = false;
      for (let dy = -2; dy <= 2 && !near; dy++) for (let dx = -2; dx <= 2; dx++) if (ch(x + dx, y + dy) === 'W') { near = true; break; }
      if (!near) cells[i] = CODE.walk;
    }
    out.floors.push(f);
  }
  return out;
}

/** AS: an object's size multipliers, clamped (old maps: 1 × 1) */
export const OBJ_MIN_MUL = 0.25, OBJ_MAX_MUL = 6;
export function objMul(o: { sw?: number; sh?: number }) {
  const k = (v: unknown) => { const n = Number(v); return n > 0 ? Math.max(OBJ_MIN_MUL, Math.min(OBJ_MAX_MUL, n)) : 1; };
  return { sw: k(o.sw), sh: k(o.sh) };
}
/** AS: an object's box in world units: centre (cell centre + off-grid offset), size (the box is 2×1 cells), angle */
export function objBox(o: MapObject, cell = 40) {
  const { sw, sh } = objMul(o), bw = o.t === 'crate' ? 2 : 1;
  return { x: (o.x + 0.5) * cell + (Number(o.dx) || 0), y: (o.y + 0.5) * cell + (Number(o.dy) || 0), w: bw * cell * sw, h: cell * sh, bw: bw * cell, bh: cell,
    rot: o.ang != null ? Number(o.ang) * Math.PI / 180 : (o.turn || 0) * Math.PI / 4 };
}
/** AS: the per-item editor toggles (only stored when turned off) */
function shapeFlags(o: any) { const r: any = {}; for (const k of ['keep', 'snapRot', 'snapGrid']) if (o && o[k] === false) r[k] = false; return r; }
