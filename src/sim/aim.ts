/* Aim assist for touch and gamepad: nudge the aim toward the nearest zombie close to the aim line.
   Runs on the client before the command is made, so the server only ever sees a final angle. */
import { World } from './types';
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
