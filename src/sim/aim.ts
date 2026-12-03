/* Aim assist and auto-shoot. Both run on the client before the command is made, so the server
   only ever sees a final angle and a fire bit. Auto-shoot is radius-based: nearest visible
   zombie inside a ring that shrinks while the player is moving and grows back when they stop. */
import { World, Zombie } from './types';
import { rayHit, Poly } from './collide';

/** World-unit radius when standing still. ~10 cells, a comfortable hold-the-room reach. */
export const AUTO_R_STILL = 400;
/** Radius while moving. Smaller so you are not shooting around corners you are running past. */
export const AUTO_R_MOVE = 180;
/** How quickly the ring lerps toward the stand/move target, in "time constants" per second. */
export const AUTO_R_LERP = 7;

export function autoRadius(current: number, moving: boolean, dt: number, still = AUTO_R_STILL, move = AUTO_R_MOVE, rate = AUTO_R_LERP): number {
  const target = moving ? move : still;
  const t = 1 - Math.exp(-rate * Math.max(0, dt));
  return current + (target - current) * t;
}

/** True if a wall or closed door blocks the segment. Windows do not block (bullet geometry). */
export function hasLOS(x0: number, y0: number, x1: number, y1: number, polys: Poly[], open?: boolean[]): boolean {
  const hit = rayHit(x0, y0, x1, y1, polys, open);
  if (!hit) return true;
  const dist = Math.hypot(x1 - x0, y1 - y0);
  const hd = Math.hypot(hit.x - x0, hit.y - y0);
  return hd >= dist - 8;
}

export function aimAssist(w: World, pid: number, ang: number, maxDelta = 0.22, range = 520): number {
  const p = w.players.find(q => q.id === pid); if (!p) return ang;
  let best = ang, bd = maxDelta;
  for (const z of w.zombies) {
    if (z.f !== p.f || z.state === 'out') continue;
    const dx = z.x - p.x, dy = z.y - p.y, d = Math.hypot(dx, dy); if (d > range) continue;
    let da = Math.atan2(dy, dx) - ang; while (da > Math.PI) da -= Math.PI * 2; while (da < -Math.PI) da += Math.PI * 2;
    if (Math.abs(da) < bd) { bd = Math.abs(da); best = ang + da * 0.7; }
  }
  return best;
}

export type LosFn = (z: Zombie, p: { x: number; y: number; f: number }) => boolean;

/** Nearest living, visible zombie on the same floor, inside `range`, optionally limited to a cone. */
export function nearestTarget(w: World, pid: number, ang?: number, cone = Math.PI, range = AUTO_R_STILL, los?: LosFn): { ang: number; dist: number; id: number } | null {
  const p = w.players.find(q => q.id === pid); if (!p) return null;
  let best: { ang: number; dist: number; id: number } | null = null;
  for (const z of w.zombies) {
    if (z.f !== p.f || z.hp <= 0 || z.state === 'out') continue;
    const dx = z.x - p.x, dy = z.y - p.y, d = Math.hypot(dx, dy); if (d < 8 || d > range) continue;
    if (los && !los(z, p)) continue;
    const a = Math.atan2(dy, dx);
    if (ang != null) {
      let da = a - ang; while (da > Math.PI) da -= Math.PI * 2; while (da < -Math.PI) da += Math.PI * 2;
      if (Math.abs(da) > cone) continue;
    }
    if (!best || d < best.dist) best = { ang: a, dist: d, id: z.id };
  }
  return best;
}

/** Fire at the nearest visible zombie inside `range`. If the aim stick (or mouse) is pointing,
    that direction overrides which target is chosen (still must be in range and in sight). */
export function autoShoot(w: World, pid: number, aim: number, aiming: boolean, range = AUTO_R_STILL, los?: LosFn): { aim: number; fire: boolean } {
  if (aiming) {
    const t = nearestTarget(w, pid, aim, 0.7, range, los);
    return t ? { aim: t.ang, fire: true } : { aim, fire: false };
  }
  const t = nearestTarget(w, pid, undefined, Math.PI, range, los);
  return t ? { aim: t.ang, fire: true } : { aim, fire: false };
}

export function losFromPolys(polys: Poly[], open?: boolean[]): LosFn {
  return (z, p) => hasLOS(p.x, p.y, z.x, z.y, polys, open);
}
