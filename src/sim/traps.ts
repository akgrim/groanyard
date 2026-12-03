/* Electric doorway traps (BO1 Kino-style): 1000 points, need power, ~25s on, ~60s cooldown.
   They kill zombies and hurt a player who walks through. */

import { CELL as C } from './data';
import { Dir, DIRV } from './map';

export const TRAP_COST = 1000;
export const TRAP_ON = 25;
export const TRAP_CD = 60;
/** Enough to down a player without Jugger-Nog (100 hp), not enough to drop a 250-hp player in one step. */
export const TRAP_PLAYER_DMG = 100;
export const TRAP_NAME = 'Electric trap';

export interface MapTrap { x: number; y: number; dir: Dir; span: number; cost: number }

export function parseTrap(o: any): MapTrap | null {
  if (!o) return null;
  const dir: Dir = o.dir === 'n' || o.dir === 's' || o.dir === 'e' || o.dir === 'w' ? o.dir : 'e';
  return {
    x: o.x | 0, y: o.y | 0, dir,
    span: Math.max(1, Math.min(8, o.span != null ? o.span | 0 : 3)),
    cost: o.cost != null ? Math.max(0, o.cost | 0) : TRAP_COST
  };
}

export function parseTraps(raw: any): MapTrap[] {
  if (!Array.isArray(raw)) return [];
  return raw.map(parseTrap).filter((t): t is MapTrap => !!t).slice(0, 24);
}

export function trapCells(t: MapTrap): [number, number][] {
  const [dx, dy] = DIRV[t.dir] || DIRV.e;
  const n = Math.max(1, Math.min(8, t.span || 3));
  const out: [number, number][] = [];
  for (let i = 0; i < n; i++) out.push([t.x + dx * i, t.y + dy * i]);
  return out;
}

export function trapCenter(t: MapTrap): { x: number; y: number } {
  const cells = trapCells(t);
  let sx = 0, sy = 0;
  for (const [x, y] of cells) { sx += x + 0.5; sy += y + 0.5; }
  return { x: sx / cells.length * C, y: sy / cells.length * C };
}

/** World-space test: is (wx, wy) inside the trap's doorway cells? */
export function inTrap(t: MapTrap, wx: number, wy: number, pad = 6): boolean {
  for (const [cx, cy] of trapCells(t)) {
    const x0 = cx * C - pad, y0 = cy * C - pad, x1 = (cx + 1) * C + pad, y1 = (cy + 1) * C + pad;
    if (wx >= x0 && wx < x1 && wy >= y0 && wy < y1) return true;
  }
  return false;
}

export interface TrapState { on: boolean; t: number; cd: number; hit: number }
export function freshTrap(): TrapState { return { on: false, t: 0, cd: 0, hit: 0 }; }
