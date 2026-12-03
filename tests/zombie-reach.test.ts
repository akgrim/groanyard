import { describe, it, expect } from 'vitest';
import { Sim, buildLevel, kenoMap, EMPTY_CMD } from '../src/sim';
import { cellOf } from '../src/sim/level';

function run(seed: number, openDoors: boolean, rounds: number) {
  const sim: any = Sim.create(buildLevel(kenoMap()), seed, 1), w = sim.world, lv = sim.level, p = w.players[0];
  p.inv = 1e9; p.points = 1e7;
  if (openDoors) { w.doorsOpen = w.doorsOpen.map(() => true); w.navDirty = true; sim.updateReach(); }
  let bad = 0, seen = 0;
  for (let t = 0; t < rounds; t++) {
    sim.step(w.players.map(() => ({ ...EMPTY_CMD })));
    if (t % 15) continue;
    for (const z of w.zombies) {
      if (z.state !== 'in' || z.dieT > 0) continue; seen++;
      if (!sim.zombieReachable(z)) bad++;
    }
  }
  return { bad, seen, sim };
}
describe('zombies and locked rooms', () => {
  it('locked doors are never walkable for zombies in the flow field', () => {
    const sim: any = Sim.create(buildLevel(kenoMap()), 3, 1), lv = sim.level, w = sim.world;
    sim.refreshNav(true);
    for (const d of lv.doors) {
      const F = lv.floors[d.f];
      for (let i = 0; i < (F.navDoorOf?.length || 0); i++) if (F.navDoorOf[i] === d.id) expect(sim.nav[d.f].direct[i]).toBeGreaterThanOrEqual(0x3fffffff);
    }
    expect(w.doorsOpen.every((o: boolean) => !o)).toBe(true);
  });
  for (const seed of [2, 9]) it(`with every door shut, no zombie is ever inside a locked room (rounds 1-3, seed ${seed})`, () => {
    const r = run(seed, false, 30 * 150); expect(r.seen).toBeGreaterThan(20); expect(r.bad).toBe(0);
  }, 90000);
  it('only windows opening into reachable space are used while doors are shut', () => {
    const sim: any = Sim.create(buildLevel(kenoMap()), 4, 1), lv = sim.level, w = sim.world;
    lv.windows.forEach((win: any, i: number) => { const F = lv.floors[win.f]; expect(w.winActive[i]).toBe(!!sim.reach[win.f][cellOf(F, win.inX, win.inY)]); });
    for (let k = 0; k < 300; k++) { const wi = sim.pickWindow(k % 2 === 0); if (wi >= 0) expect(w.winActive[wi]).toBe(true); }
  });
  it('a zombie dropped into a locked room is respawned at a valid window at once', () => {
    const sim: any = Sim.create(buildLevel(kenoMap()), 5, 1), lv = sim.level, w = sim.world;
    w.round = 1; w.roundState = 'active';
    // find a cell no player can reach
    const F = lv.floors[0]; let cx = -1, cy = -1;
    for (let i = 0; i < F.grid.length && cx < 0; i++) if (!sim.reach[0][i] && sim.pWalk(F, i)) { cx = i % F.cols; cy = Math.floor(i / F.cols); }
    expect(cx).toBeGreaterThanOrEqual(0);
    const z = sim.spawnZombie('walker'); z.state = 'in'; z.f = 0; z.x = cx * 40 + 20; z.y = cy * 40 + 20;
    sim.rescueStranded();
    expect(z.state).toBe('out'); expect(w.winActive[z.win]).toBe(true);
    expect(w.events.some((e: any) => e.type === 'zrespawn' && e.a === z.id)).toBe(true);
  });
});
