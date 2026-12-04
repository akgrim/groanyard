/* Placeable props and floor decor. Collision presets: solid (blocks body + bullets),
   low (blocks walking, bullets pass), none (flat carpets, decals, overlays). */
import { CELL as C } from './data';
import { Poly, rotatedRectPoly, pointInPoly } from './collide';

export type PropCover = 'none' | 'low' | 'solid';
export type PropGroup = 'furniture' | 'cover' | 'outdoor' | 'appliance' | 'decor' | 'overlay';

export interface PropDef {
  id: string; name: string; group: PropGroup;
  w: number; h: number; cover: PropCover;
  color: number; // placeholder tint
  tile?: number; // index on starter-pack/props.png (64px)
  /** has a front (seats, shelves, screens): drawn in 4 facings, N/E/S/W, chosen from placement */
  faced?: boolean;
  /** how tall it stands, 0 = flat .. 1 = above head height (shadow length, "standing up" look) */
  ht?: number;
}
export type Face = 'n' | 'e' | 's' | 'w';

export interface MapProp {
  /** AS: corner drags keep the proportions (default on) */ keep?: boolean; /** AS: free extra turn (radians) on top of rot/face */ tilt?: number; /** AS: snap rotation 15° / snap to grid (default on) */ snapRot?: boolean; snapGrid?: boolean;
  kind: string; x: number; y: number; // world units, centre
  rot?: number; scale?: number;
  /** AE: per-axis size multipliers along the art's own width / height (from corner-drag resizing); override scale */
  sw?: number; sh?: number;
  /** faced props: turned a further 45° clockwise */ diag?: boolean;
  cover?: PropCover;
  block?: boolean; // false = force no collision
  /** which way the front points; when missing it is worked out from the walls (backs against the nearest wall) or from rot */
  face?: Face;
}

export const PROP_TILE = 64;

const D = (id: string, name: string, group: PropGroup, w: number, h: number, cover: PropCover, color: number, tile: number): PropDef =>
  ({ id, name, group, w, h, cover, color, tile });

export const PROP_DEFS: Record<string, PropDef> = {};
const add = (d: PropDef) => { PROP_DEFS[d.id] = d; };
let t = 0;
const next = () => t++;
// furniture
add(D('table', 'Table', 'furniture', 36, 22, 'solid', 0x6b4f33, next()));
add(D('chair', 'Chair', 'furniture', 14, 14, 'low', 0x5a3f2a, next()));
add(D('couch', 'Couch', 'furniture', 48, 20, 'solid', 0x4a3a5a, next()));
add(D('bed', 'Bed', 'furniture', 44, 24, 'solid', 0x5a4a3a, next()));
add(D('desk', 'Desk', 'furniture', 40, 20, 'solid', 0x5c4030, next()));
add(D('shelf', 'Shelf', 'furniture', 16, 32, 'solid', 0x4a3828, next()));
add(D('bookcase', 'Bookcase', 'furniture', 20, 36, 'solid', 0x3a2a1c, next()));
add(D('cabinet', 'Cabinet', 'furniture', 22, 18, 'solid', 0x4a4030, next()));
add(D('counter', 'Counter', 'furniture', 48, 16, 'solid', 0x6a5a48, next()));
add(D('piano', 'Piano', 'furniture', 40, 18, 'solid', 0x1a1410, next()));
// cover
add(D('crate_wood', 'Crate', 'cover', 18, 18, 'solid', 0x7a5a32, next()));
add(D('barrel', 'Barrel', 'cover', 16, 16, 'solid', 0x5a4030, next()));
add(D('sandbag', 'Sandbags', 'cover', 28, 14, 'low', 0x7a6a40, next()));
// outdoor
add(D('car', 'Car', 'outdoor', 52, 24, 'solid', 0x3a4a5a, next()));
add(D('wreck', 'Wreck', 'outdoor', 48, 22, 'solid', 0x4a3a30, next()));
add(D('fence', 'Fence', 'outdoor', 36, 8, 'low', 0x6a5a40, next()));
add(D('lamp', 'Lamp', 'outdoor', 10, 10, 'low', 0xc8b060, next()));
add(D('tree', 'Tree', 'outdoor', 22, 22, 'solid', 0x2a5a28, next()));
add(D('bush', 'Bush', 'outdoor', 18, 16, 'low', 0x3a6a30, next()));
add(D('rock', 'Rock', 'outdoor', 16, 14, 'solid', 0x6a6a60, next()));
// appliance
add(D('fridge', 'Fridge', 'appliance', 18, 16, 'solid', 0xc8c8c0, next()));
// flat decor
add(D('carpet', 'Carpet', 'decor', 48, 32, 'none', 0x6a2030, next()));
add(D('rug', 'Rug', 'decor', 28, 20, 'none', 0x4a3040, next()));
add(D('blood_pool', 'Blood pool', 'decor', 22, 16, 'none', 0x5a1010, next()));
add(D('debris', 'Debris', 'decor', 20, 16, 'none', 0x5a5040, next()));
add(D('papers', 'Papers', 'decor', 16, 12, 'none', 0xe8e0c8, next()));
add(D('puddle', 'Puddle', 'decor', 22, 14, 'none', 0x3a5060, next()));
add(D('glass', 'Broken glass', 'decor', 18, 14, 'none', 0xc0d0d8, next()));
// tile-break overlays
add(D('crack', 'Crack', 'overlay', 28, 10, 'none', 0x2a2a28, next()));
add(D('grime', 'Grime', 'overlay', 32, 24, 'none', 0x3a3828, next()));
add(D('dirt_patch', 'Dirt patch', 'overlay', 26, 20, 'none', 0x4a3a28, next()));

// theater / room-restyle set (HD sprites in assets/hd/prop_*.png)
add(D('seats', 'Theater seats', 'furniture', 64, 30, 'low', 0x7a1820, next()));
add(D('ticket_booth', 'Ticket booth', 'furniture', 40, 40, 'solid', 0x6a5030, next()));
add(D('stanchion', 'Rope stanchions', 'furniture', 44, 10, 'low', 0xb08a30, next()));
add(D('vanity', 'Vanity mirror', 'furniture', 44, 22, 'solid', 0x5a3a24, next()));
add(D('costume_rack', 'Costume rack', 'furniture', 42, 16, 'solid', 0x5a2a5a, next()));
add(D('mannequin', 'Mannequin', 'furniture', 12, 14, 'low', 0xd8c8a8, next()));
add(D('projector', 'Film projector', 'appliance', 34, 28, 'solid', 0x4a4030, next()));
add(D('reel_cans', 'Film cans', 'cover', 18, 18, 'low', 0x80807a, next()));
add(D('dining_table', 'Dining table', 'furniture', 34, 34, 'solid', 0xe0dccc, next()));
add(D('palm', 'Potted palm', 'furniture', 18, 18, 'low', 0x3a6a30, next()));
add(D('easel', 'Poster easel', 'furniture', 16, 14, 'low', 0x6a4a2a, next()));
add(D('side_table', 'Side table', 'furniture', 14, 14, 'low', 0x4a3020, next()));
add(D('strap_chair', 'Strap chair', 'furniture', 22, 24, 'none', 0x4a3020, next()));
// title room
add(D('locker', 'Locker', 'furniture', 30, 26, 'solid', 0x4a5a50, next()));
add(D('computer', 'Computer terminal', 'appliance', 54, 34, 'solid', 0xb8b098, next()));

add(D('armchair', 'Armchair', 'furniture', 40, 40, 'low', 0x5a2a2a, next()));
add(D('coffee_table', 'Coffee table', 'furniture', 80, 40, 'low', 0x5a3a22, next()));
add(D('bar_stool', 'Bar stool', 'furniture', 22, 22, 'low', 0x6a4a2a, next()));

/** True scale (batch F): one map cell (40 px) is about one chair. Tables are 5x3 cells, couches 3x1, carpets 7x5,
 *  bookcases 2 cells wide. w runs along the front of faced items, h is their depth. */
export const TRUE_SCALE: Record<string, [number, number]> = {
  chair: [34, 34], strap_chair: [36, 38], armchair: [40, 40], couch: [120, 40], table: [200, 120], dining_table: [200, 120],
  coffee_table: [80, 40], side_table: [30, 30], desk: [80, 40], computer: [54, 34], bookcase: [80, 26], shelf: [40, 22],
  cabinet: [40, 24], locker: [30, 26], counter: [160, 36], bar_stool: [22, 22], piano: [80, 56], seats: [160, 34],
  ticket_booth: [80, 80], stanchion: [80, 10], vanity: [80, 30], costume_rack: [100, 26], mannequin: [22, 22],
  projector: [60, 40], reel_cans: [26, 26], crate_wood: [38, 38], barrel: [30, 30], sandbag: [80, 26], car: [80, 180],
  wreck: [80, 160], fence: [120, 10], tree: [60, 60], fridge: [36, 32], bed: [80, 120], carpet: [280, 200], rug: [200, 120],
  palm: [30, 30], easel: [30, 20], lamp: [20, 20]
};
for (const [id, [w, h]] of Object.entries(TRUE_SCALE)) if (PROP_DEFS[id]) { PROP_DEFS[id].w = w; PROP_DEFS[id].h = h; }

/** Furniture with a front, and how tall things stand. */
const FACED = ['armchair', 'coffee_table', 'table', 'chair', 'couch', 'bed', 'desk', 'shelf', 'bookcase', 'cabinet', 'counter', 'piano', 'seats', 'ticket_booth', 'vanity',
  'costume_rack', 'projector', 'dining_table', 'easel', 'strap_chair', 'locker', 'computer', 'fridge', 'car', 'wreck', 'sandbag', 'fence', 'stanchion'];
const HEIGHT: Record<string, number> = { bookcase: 1, shelf: 0.9, locker: 1, cabinet: 0.8, fridge: 0.9, costume_rack: 0.8, vanity: 0.7, ticket_booth: 1, mannequin: 0.9,
  piano: 0.55, counter: 0.5, computer: 0.55, projector: 0.5, couch: 0.4, chair: 0.45, strap_chair: 0.45, seats: 0.45, table: 0.35, dining_table: 0.35, desk: 0.35,
  bed: 0.3, side_table: 0.3, crate_wood: 0.45, barrel: 0.5, sandbag: 0.3, car: 0.6, wreck: 0.5, fence: 0.6, lamp: 0.9, tree: 1, bush: 0.4, rock: 0.3, palm: 0.8,
  easel: 0.8, stanchion: 0.5, reel_cans: 0.25, coffee_table: 0.25, armchair: 0.4, bar_stool: 0.35 };
export function finishDefs() { for (const id of Object.keys(PROP_DEFS)) { const d = PROP_DEFS[id]; if (FACED.includes(id)) d.faced = true; d.ht = HEIGHT[id] ?? (d.group === 'decor' || d.group === 'overlay' ? 0 : 0.3); } }
finishDefs();

export const PROP_IDS = Object.keys(PROP_DEFS);
export const PROP_GROUPS: { title: string; group: PropGroup }[] = [
  { title: 'Furniture', group: 'furniture' },
  { title: 'Cover', group: 'cover' },
  { title: 'Outdoor', group: 'outdoor' },
  { title: 'Appliances', group: 'appliance' },
  { title: 'Decor (flat)', group: 'decor' },
  { title: 'Overlays', group: 'overlay' }
];

export function propDef(kind: string): PropDef | null { return PROP_DEFS[kind] || null; }

export function parseProps(raw: any): MapProp[] {
  if (!Array.isArray(raw)) return [];
  const out: MapProp[] = [];
  for (const p of raw.slice(0, 800)) {
    if (!p || !PROP_DEFS[p.kind]) continue;
    const x = Number(p.x), y = Number(p.y);
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    const o: MapProp = { kind: String(p.kind), x, y };
    if (p.rot) o.rot = Number(p.rot) || 0;
    if (p.scale && Number(p.scale) > 0) o.scale = Math.max(0.3, Math.min(3, Number(p.scale)));
    if (p.keep === false) o.keep = false; if (p.snapRot === false) o.snapRot = false; if (p.snapGrid === false) o.snapGrid = false; // AS
    if (Number(p.tilt)) o.tilt = Number(p.tilt);
    for (const k of ['sw', 'sh'] as const) if (p[k] && Number(p[k]) > 0) o[k] = Math.max(PROP_MIN_MUL, Math.min(PROP_MAX_MUL, Number(p[k])));
    if (p.cover === 'none' || p.cover === 'low' || p.cover === 'solid') o.cover = p.cover;
    if (p.block === false) o.block = false;
    if (p.face === 'n' || p.face === 'e' || p.face === 's' || p.face === 'w') o.face = p.face;
    if (p.diag) o.diag = true;
    out.push(o);
  }
  return out;
}

export function propCoverOf(p: MapProp): PropCover {
  if (p.block === false) return 'none';
  if (p.cover) return p.cover;
  return PROP_DEFS[p.kind]?.cover || 'none';
}

/** Front direction from a rotation: rot 0 = front facing south (down the screen). */
export function faceFromRot(rot = 0): Face {
  const fx = -Math.sin(rot), fy = Math.cos(rot);
  return Math.abs(fx) > Math.abs(fy) ? (fx > 0 ? 'e' : 'w') : (fy > 0 ? 's' : 'n');
}
export function faceOf(p: MapProp): Face { return p.face || faceFromRot(p.rot || 0); }
/** Footprint on the map. Faced props are axis-aligned: w runs along the front, h is the depth; east/west swap them. */
export const PROP_MIN_MUL = 0.02, PROP_MAX_MUL = 8;
/** Unrotated size along the art's own axes (before facing). */
export function propDims(p: MapProp): { uw: number; uh: number } {
  const d = PROP_DEFS[p.kind], s = p.scale || 1;
  return { uw: (d?.w || C) * (p.sw ?? s), uh: (d?.h || C) * (p.sh ?? s) };
}
export function propSize(p: MapProp): { w: number; h: number; rot: number } {
  const d = PROP_DEFS[p.kind];
  const { uw: w, uh: h } = propDims(p);
  const t = p.tilt || 0;
  if (d?.faced) { const f = faceOf(p), r = (p.diag ? Math.PI / 4 : 0) + t; return f === 'e' || f === 'w' ? { w: h, h: w, rot: r } : { w, h, rot: r }; }
  return { w, h, rot: (p.rot || 0) + t };
}
/** Angle each face is drawn at (matches faceFromRot). */
export const FACE_ANG: Record<Face, number> = { s: 0, w: Math.PI / 2, n: Math.PI, e: -Math.PI / 2 };
/** Extra rotation to apply on top of the art drawn for faceOf(p), so the editor and the game show the same 45° steps. */
export function propArtRot(p: MapProp): number {
  const d = PROP_DEFS[p.kind];
  if (d?.faced) return (p.diag ? Math.PI / 4 : 0) + (p.tilt || 0);
  let r = (p.rot || 0) + (p.tilt || 0) - FACE_ANG[faceOf(p)];
  while (r > Math.PI) r -= 2 * Math.PI; while (r < -Math.PI) r += 2 * Math.PI;
  return r;
}
const FACE_CW: Face[] = ['s', 'w', 'n', 'e'];
/** Turn a prop one 45° step (dir 1 = clockwise, -1 = back). Faced props step face + diag, free props step rot. */
export function turnProp(p: MapProp, dir: 1 | -1) {
  const d = PROP_DEFS[p.kind];
  if (!d?.faced) { const r = Math.round(((p.rot || 0) + dir * Math.PI / 4) / (Math.PI / 4)); p.rot = (((r % 8) + 8) % 8) * Math.PI / 4; if (!p.rot) delete p.rot; return; }
  const f = FACE_CW.indexOf(faceOf(p));
  if (dir > 0) { if (!p.diag) p.diag = true; else { delete p.diag; p.face = FACE_CW[(f + 1) % 4]; } }
  else { if (p.diag) delete p.diag; else { p.face = FACE_CW[(f + 3) % 4]; p.diag = true; } }
}
/** Back a faced prop onto the nearest wall (front into the room) when the map didn't say which way it faces. */
export function autoFace(props: MapProp[], solidAt: (x: number, y: number) => boolean) {
  for (const p of props) {
    const d = PROP_DEFS[p.kind]; if (!d?.faced || p.face) continue;
    const base = faceFromRot(p.rot || 0);
    const pd = propDims(p), depth = Math.max(pd.uw, pd.uh) / 2 + C * 0.9;
    let best: Face | null = null, bd = Infinity;
    const probe: [Face, number, number][] = [['s', 0, -1], ['n', 0, 1], ['e', -1, 0], ['w', 1, 0]]; // wall to the north -> face south, ...
    for (const [face, dx, dy] of probe) {
      for (let k = 4; k <= depth; k += 4) { if (solidAt(p.x + dx * k, p.y + dy * k)) { if (k < bd) { bd = k; best = face; } break; } }
    }
    p.face = best || base;
  }
}

export function propPolys(props: MapProp[] | undefined, kind: 'body' | 'bullet'): Poly[] {
  const out: Poly[] = [];
  for (const p of props || []) {
    const c = propCoverOf(p);
    if (c === 'none') continue;
    if (kind === 'bullet' && c !== 'solid') continue;
    const { w, h, rot } = propSize(p);
    out.push(rotatedRectPoly(p.x, p.y, w, h, rot));
  }
  return out;
}

export function stampPropsOnNav(navWalk: Uint8Array, cols: number, rows: number, cell: number, props: MapProp[] | undefined, doorOf?: Int16Array, stairSkip?: (x: number, y: number) => boolean) {
  const body = propPolys(props, 'body');
  if (!body.length) return;
  for (const p of body) {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const [vx, vy] of p.verts) { if (vx < minX) minX = vx; if (vy < minY) minY = vy; if (vx > maxX) maxX = vx; if (vy > maxY) maxY = vy; }
    const x0 = Math.max(0, Math.floor(minX / cell)), y0 = Math.max(0, Math.floor(minY / cell));
    const x1 = Math.min(cols - 1, Math.floor(maxX / cell)), y1 = Math.min(rows - 1, Math.floor(maxY / cell));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const i = y * cols + x;
      if (doorOf && doorOf[i] >= 0) continue;
      if (stairSkip && stairSkip((x + 0.5) * cell, (y + 0.5) * cell)) continue;
      if (pointInPoly((x + 0.5) * cell, (y + 0.5) * cell, p.verts)) navWalk[i] = 0;
    }
  }
}

export function cellProp(kind: string, cx: number, cy: number, rot = 0, scale = 1, extra?: Partial<MapProp>): MapProp {
  return { kind, x: (cx + 0.5) * C, y: (cy + 0.5) * C, rot, scale, ...extra };
}
