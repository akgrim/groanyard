/* The title screen is a real level: Mace-on strapped into a chair in a small interrogation room,
   same engine, same art, no zombies. Wiggle both controls to snap the straps, walk around,
   walk back to the chair and press USE to sit down again. */
import { CODE, DEFAULT_LEGEND, GMap, MapFloor } from './map';
import { subLen, fillCellSub } from './subgrid';
import { STARTER_TEXTURES, TEX } from './starter';
import { defaultBox } from './box';
import { defaultEgg } from './egg';
import { defaultFeel } from './feels';
import { cellProp } from './props';
import { CELL as C } from './data';

export const MENU_COLS = 14, MENU_ROWS = 11;
/** inside cells; the walls are the one-cell ring around it */
export const MENU_ROOM = { x0: 2, y0: 2, x1: 11, y1: 8 };
/** the chair (cell 6,6) — the player spawns sitting in it, facing the table and the TV wall */
export const MENU_CHAIR = { cx: 6, cy: 6, x: 6.5 * C, y: 6.5 * C };
export const MENU_LAMP = { x: 6.5 * C, y: 4.5 * C };
export const SIT_RANGE = 34;
/** Lockers on the east wall (USE: unlocks the Wunderwaffle spoof for the next game) and the computer in the SE corner. */
export const MENU_LOCKERS = { x: 11.45 * C, y: 3.2 * C, w: 1.0 * C, h: 2.4 * C };
export const MENU_COMPUTER = { x: 10.9 * C, y: 8.1 * C };
export const USE_RANGE = 44;
export const ARM_NEED = 10;

export function menuRoomMap(): GMap {
  const cols = MENU_COLS, rows = MENU_ROWS, r = MENU_ROOM;
  const cells = new Uint8Array(cols * rows).fill(CODE.wall);
  for (let y = r.y0; y <= r.y1; y++) for (let x = r.x0; x <= r.x1; x++) cells[y * cols + x] = CODE.walk;
  const paint = new Uint16Array(subLen(cols, rows)), tex = TEX.interro_concrete || TEX.concrete || 1;
  for (let y = r.y0; y <= r.y1; y++) for (let x = r.x0; x <= r.x1; x++) fillCellSub(paint, cols, x, y, tex);
  const P = cellProp;
  const floor: MapFloor = {
    name: 'Interrogation room', cols, rows, bg: null, bgStyle: 'placeholder', cells, windows: [], doors: [], stairs: [],
    objects: [{ t: 'pspawn', x: MENU_CHAIR.cx, y: MENU_CHAIR.cy }],
    paintSub: paint,
    props: [
      P('strap_chair', MENU_CHAIR.cx, MENU_CHAIR.cy, Math.PI, 1.1),
      P('table', 6, 3.8),
      P('papers', 5.4, 3.7), P('lamp', 2.4, 2.4, 0, 0.9),
      P('locker', 11.5, 2.5, -Math.PI / 2), P('locker', 11.5, 3.3, -Math.PI / 2), P('locker', 11.5, 4.1, -Math.PI / 2),
      P('chair', 6, 1.95),
      P('side_table', 2.5, 8.2), P('desk', 10.9, 8.45, Math.PI), P('computer', 10.9, 8.3, Math.PI),
      P('blood_pool', 9, 7.4, 0.6), P('crack', 4, 7, 0.4), P('grime', 9, 3, 0)
    ]
  };
  return {
    format: 'groanyard-map', version: 1, name: 'Interrogation room', cellPx: 40, legend: { ...DEFAULT_LEGEND },
    floors: [floor], builtin: true, textures: STARTER_TEXTURES,
    box: defaultBox(), egg: defaultEgg(), feel: defaultFeel(), power: { consequence: 'none' }
  };
}

export type MenuMode = 'strapped' | 'free' | 'seated';
export interface MenuState { mode: MenuMode; arms: [number, number]; lastDir: [number, number]; free: [boolean, boolean]; prevUse: boolean }
export function newMenuState(): MenuState { return { mode: 'strapped', arms: [0, 0], lastDir: [0, 0], free: [false, false], prevUse: false }; }

/** side 0 = left control (move stick, A/D), 1 = right control (aim stick, ←/→). Each reversal strains that arm. */
export function menuWiggle(s: MenuState, side: 0 | 1, dir: number): 'strain' | 'snap' | 'free' | null {
  if (s.mode !== 'strapped' || s.free[side] || !dir) return null;
  const d = Math.sign(dir);
  if (s.lastDir[side] === d) return null;
  s.lastDir[side] = d; s.arms[side]++;
  if (s.arms[side] < ARM_NEED) return 'strain';
  s.free[side] = true;
  if (s.free[0] && s.free[1]) { s.mode = 'free'; return 'free'; }
  return 'snap';
}

export function nearChair(x: number, y: number): boolean { return Math.hypot(x - MENU_CHAIR.x, y - MENU_CHAIR.y) <= SIT_RANGE; }
export function nearLockers(x: number, y: number): boolean {
  const L = MENU_LOCKERS, dx = Math.max(0, Math.abs(x - L.x) - L.w / 2), dy = Math.max(0, Math.abs(y - L.y) - L.h / 2);
  return Math.hypot(dx, dy) <= USE_RANGE;
}
export function nearComputer(x: number, y: number): boolean { return Math.hypot(x - MENU_COMPUTER.x, y - MENU_COMPUTER.y) <= USE_RANGE + 6; }
/** What USE would do right here (null = nothing, so the USE button stays hidden). */
export function menuUsable(s: MenuState, x: number, y: number): 'sit' | 'lockers' | 'computer' | null {
  if (s.mode !== 'free') return null;
  if (nearChair(x, y)) return 'sit';
  if (nearLockers(x, y)) return 'lockers';
  if (nearComputer(x, y)) return 'computer';
  return null;
}

/** One tick of the menu room. Seated: any push on the move control stands him up again.
 *  Free: USE pressed next to the chair sits him down. Returns what happened. */
export function menuTick(s: MenuState, inp: { left: number; right: number; mx: number; my: number; use: boolean; x: number; y: number }): 'strain' | 'snap' | 'free' | 'sit' | 'stand' | 'lockers' | 'computer' | null {
  const press = inp.use && !s.prevUse; s.prevUse = inp.use;
  if (s.mode === 'strapped') {
    const a = menuWiggle(s, 0, inp.left);
    const b = menuWiggle(s, 1, inp.right);
    return b === 'free' || a === 'free' ? 'free' : (a === 'snap' || b === 'snap') ? 'snap' : (a || b);
  }
  if (s.mode === 'seated') { if (Math.hypot(inp.mx, inp.my) > 0.4) { s.mode = 'free'; return 'stand'; } return null; }
  if (!press) return null;
  const u = menuUsable(s, inp.x, inp.y);
  if (u === 'sit') { s.mode = 'seated'; return 'sit'; }
  return u;
}

/** O: where each seat stands by the table when a room is hosted / joined (world units) */
export function lobbySpot(seat: number) { const s = [[378, 190], [120, 190], [310, 280], [210, 280]][seat % 4]; return { x: s[0], y: s[1] }; }
