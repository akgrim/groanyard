import { it, expect } from 'vitest';
import { Sim, buildLevel, houseMap, EMPTY_CMD } from '../src/sim';
import { BOLT } from '../src/sim/nades';
/* AP: crossbow bolts stick and explode; Pack-a-Punched bolts lure zombies first (BO1 monkey-bolt). */
function shot(up: boolean) {
  const sim = Sim.create(buildLevel(houseMap()), 5), p = sim.world.players[0], w = sim.world;
  const b: any = { id: 999, owner: p.id, x: p.x, y: p.y, f: p.f, vx: 0, vy: 0, dmg: 0, pierce: 1, splash: 0, life: 1, hits: [], up, bolt: true };
  sim.plantBolt(b, p.x + 200, p.y, -1);
  const n = w.nades.find(q => q.kind === 'bolt')!;
  return { sim, w, n };
}
it('AP: plain bolt explodes, no lure', () => {
  const { sim, w, n } = shot(false);
  expect(n.lure).toBeFalsy(); expect(n.fuse).toBe(BOLT.fuse);
  for (let i = 0; i < 40 * BOLT.fuse && w.nades.length; i++) sim.step([{ ...EMPTY_CMD }]);
expect(w.nades.length).toBe(0);
});
it('AP: PaP bolt lures zombies to it', () => {
  const { sim, n } = shot(true);
  expect(n.lure).toBe(true);
  expect(n.fuse).toBe(BOLT.upFuse);
  const p = sim.world.players[0], z = sim.spawnZombie('walker')!; z.state = 'in'; z.f = p.f; z.x = p.x; z.y = p.y;
  const d0 = Math.hypot(z.x - n.x, z.y - n.y);
  for (let i = 0; i < 30; i++) sim.step([{ ...EMPTY_CMD }]);
  expect(Math.hypot(z.x - n.x, z.y - n.y)).toBeLessThan(d0);
});
