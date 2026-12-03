/* A simple scripted player for tests: aims at the nearest zombie inside, backs away when close,
   reloads, and rebuilds windows. Deterministic (its own seeded random). */
import { Sim, makeCmd, Cmd, rand } from '../src/sim';

export function autopilot(sim: Sim, seed = 7) {
  const r = { rng: seed };
  return (pi = 0): Cmd => {
    const w = sim.world, p = w.players[pi];
    let target = null as null | { x: number; y: number }, bd = 1e9;
    for (const z of w.zombies) if (z.f === p.f && z.state !== 'out') { const d = Math.hypot(z.x - p.x, z.y - p.y); if (d < bd) { bd = d; target = z; } }
    let mx = 0, my = 0, aim = p.ang, fire = false;
    if (target) {
      aim = Math.atan2(target.y - p.y, target.x - p.x); fire = bd < 600;
      if (bd < 110) { mx = -(target.x - p.x) / bd; my = -(target.y - p.y) / bd; }
    } else { mx = rand(r) * 2 - 1; my = rand(r) * 2 - 1; }
    const ws = p.weapons[p.cur];
    const pr = sim.prompt(p);
    const use = !!pr && pr.kind === 'window' && !target;
    return makeCmd(mx * 0.8, my * 0.8, aim, fire, use, ws.mag === 0, false);
  };
}
