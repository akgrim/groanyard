/* Kino-style traps. All need the power on.
   - electric: doorway zappers, 1000 points, ~30 s cooldown (CoD wiki "Electro-Shock Defenses"); kill zombies, hurt players.
   - fire: the alley passage fire trap, 1000 points, ~45 s cooldown (ZFRR Kino guide); same kill/hurt rules.
   - turret: auto-turret, 1500 points (ZFRR / codzmwiki), shoots the nearest zombie in range for TURRET_ON s.
   The 25 s "on" time and the turret's 30 s / 60 s numbers are our own guesses (no source found). */

import { CELL as C } from './data';
import { Dir, DIRV } from './map';

export const TRAP_COST = 1000;
export const TRAP_ON = 25;
export const TRAP_CD = 30;
export const FIRE_CD = 45;
export const TURRET_COST = 1500;
export const TURRET_ON = 30;
export const TURRET_CD = 60;
export const TURRET_RANGE = 8 * 40;
export const TURRET_RATE = 0.12;
export type TrapKind = 'electric' | 'fire' | 'turret';
export const trapName = (k?: TrapKind) => k === 'fire' ? 'Fire trap' : k === 'turret' ? 'Auto-turret' : 'Electric trap';
export const trapOn = (k?: TrapKind) => k === 'turret' ? TURRET_ON : TRAP_ON;
export const trapCd = (k?: TrapKind) => k === 'turret' ? TURRET_CD : k === 'fire' ? FIRE_CD : TRAP_CD;
/** Enough to down a player without Jugger-Nog (100 hp), not enough to drop a 250-hp player in one step. */
/** BO1 Kino: the electric trap does not insta-kill players. It shocks them: damage over time (about one downed state's worth
 *  in 2.5 s with no Jugger-Nog, longer with it) and a slowdown that lingers a moment after they step out. Zombies still die at once. */
export const TRAP_PLAYER_DPS = 40;
export const TRAP_SHOCK_T = 0.9;      // seconds the shock slowdown lasts after the last zap
export const TRAP_SHOCK_SLOW = 0.5;   // speed multiplier while shocked
export const TRAP_NAME = 'Electric trap';

export interface MapTrap { x: number; y: number; dir: Dir; span: number; cost: number; kind?: TrapKind }

export function parseTrap(o: any): MapTrap | null {
  if (!o) return null;
  const dir: Dir = o.dir === 'n' || o.dir === 's' || o.dir === 'e' || o.dir === 'w' ? o.dir : 'e';
  const kind: TrapKind = o.kind === 'fire' || o.kind === 'turret' ? o.kind : 'electric';
  return {
    x: o.x | 0, y: o.y | 0, dir,
    span: kind === 'turret' ? 1 : Math.max(1, Math.min(8, o.span != null ? o.span | 0 : 3)),
    cost: o.cost != null ? Math.max(0, o.cost | 0) : kind === 'turret' ? TURRET_COST : TRAP_COST,
    ...(kind !== 'electric' ? { kind } : {})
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
  if (t.kind === 'turret') return false;
  for (const [cx, cy] of trapCells(t)) {
    const x0 = cx * C - pad, y0 = cy * C - pad, x1 = (cx + 1) * C + pad, y1 = (cy + 1) * C + pad;
    if (wx >= x0 && wx < x1 && wy >= y0 && wy < y1) return true;
  }
  return false;
}

export interface TrapState { on: boolean; t: number; cd: number; hit: number; fire?: number }
export function freshTrap(): TrapState { return { on: false, t: 0, cd: 0, hit: 0 }; }
