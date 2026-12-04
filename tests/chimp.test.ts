import { it, expect } from 'vitest';
import { Sim, buildLevel, houseMap, makeCmd, EMPTY_CMD } from '../src/sim';
import { CHIMP } from '../src/sim/nades';
/* AO: Clangin' Chimp (BO1 monkey parody): from the box, thrown on NADE, lures zombies, then explodes. */
it('AO: chimp is in the box pool and lures + kills', () => {
  const sim = Sim.create(buildLevel(houseMap()), 5), p = sim.world.players[0];
  expect((sim as any).boxEntriesFor(p).some((e: any) => (e.id || e) === CHIMP.id || JSON.stringify(e).includes(CHIMP.id))).toBe(true);
  p.chimps = 1; p.nades = 2;
  const nade = () => sim.step([makeCmd(0, 0, 0, false, false, false, false, true)]);
  nade(); nade();
  expect(p.chimps).toBe(0); expect(p.nades).toBe(2);
  let n = sim.world.nades.find(q => q.kind === 'chimp')!; expect(n).toBeTruthy();
  for (let i = 0; i < 90 && !n.lure; i++) sim.step([{ ...EMPTY_CMD }]);
  expect(n.lure).toBe(true);
  const z = sim.spawnZombie('walker')!; z.state = 'in'; z.f = n.f; z.x = p.x; z.y = p.y; p.x += 0; z.hp = 500; z.maxhp = 500;
  for (let i = 0; i < 3; i++) sim.step([{ ...EMPTY_CMD }]);
  const d0 = Math.hypot(z.x - n.x, z.y - n.y);
  for (let i = 0; i < 30; i++) sim.step([{ ...EMPTY_CMD }]);
  expect(Math.hypot(z.x - n.x, z.y - n.y)).toBeLessThan(d0);
  for (let i = 0; i < 30 * CHIMP.fuse; i++) sim.step([{ ...EMPTY_CMD }]);
  expect(sim.world.nades.some(q => q.kind === 'chimp')).toBe(false);
  expect(sim.world.zombies.includes(z) && z.hp > 0).toBe(false);
});
