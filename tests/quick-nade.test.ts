import { it, expect } from 'vitest';
import { Sim, buildLevel, houseMap, makeCmd, EMPTY_CMD } from '../src/sim';
/* AL: grenade fast double-tap = quick throw; a slow second tap cancels (the single tap + aim drag is the aimed throw). */
function run(gap: number) {
  const sim = Sim.create(buildLevel(houseMap()), 3), p = sim.world.players[0]; p.nades = 2;
  const nade = () => sim.step([makeCmd(0, 0, 0, false, false, false, false, true)]);
  nade(); expect(p.nadeArmed).toBe(true);
  for (let i = 0; i < gap; i++) sim.step([{ ...EMPTY_CMD }]);
  nade(); return p;
}
it('AL: quick throw vs slow tap', () => {
  const q = run(4); expect(q.nadeArmed).toBe(false); expect(q.nades).toBe(1);
  const s = run(20); expect(s.nadeArmed).toBe(false); expect(s.nades).toBe(2);
});
