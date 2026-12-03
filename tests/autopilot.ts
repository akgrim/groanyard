/* A simple scripted player for tests: aims at the nearest zombie inside, backs away when close,
   reloads, and rebuilds windows. Deterministic (its own seeded random). */
import { Sim, makeCmd, Cmd, rand } from '../src/sim';

export function autopilot(sim: Sim, seed = 7) {
  const r = { rng: seed };
  return (pi = 0): Cmd => {
    const w = sim.world, p = w.players[pi];
    let target = null as null | { x: number; y: number }, bd = 1e9;
    for (const z of w.zombies) if (z.f === p.f && z.state !== 'out') { const d = Math.hypot(z.x - p.x, z.y - p.y); if (d < bd) { bd = d; target = z; } }
    let mx = 0, my = 0, aim = p.ang, fire = false, knife = false;
    const ws = p.weapons[p.cur], dry = ws.mag === 0 && ws.res === 0;
    if (target) {
      aim = Math.atan2(target.y - p.y, target.x - p.x); fire = !dry && bd < 600;
      // out of ammo (BO1 round 1 is 8+32): knife like a player would, step in, slash, step back
      if (dry) { knife = bd < 60; const k = bd < 50 ? -1 : 1; mx = k * (target.x - p.x) / bd; my = k * (target.y - p.y) / bd; }
      else if (bd < 110) { mx = -(target.x - p.x) / bd; my = -(target.y - p.y) / bd; }
    } else { mx = rand(r) * 2 - 1; my = rand(r) * 2 - 1; }
    const pr = sim.prompt(p);
    const use = !!pr && pr.kind === 'window' && !target;
    return makeCmd(mx * 0.8, my * 0.8, aim, fire, use, ws.mag === 0 && !dry, false, false, false, 0, false, knife);
  };
}
