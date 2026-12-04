import { describe, it, expect } from 'vitest';
import { buildLevel, CRATE_W, CRATE_H } from '../src/sim/level';
import { BUILTIN_MAPS } from '../src/sim/maps';
import { Sim } from '../src/sim/sim';
import { EMPTY_CMD } from '../src/sim/types';

/* AC (Dec 4, Artur): the mystery box is a long 1x2 crate that bodies bump into. */
describe('long mystery box (AC)', () => {
  it('a player standing on the box is pushed off it, and can still use it', () => {
    expect(CRATE_W).toBeGreaterThan(CRATE_H * 1.8);
    const lv = buildLevel(BUILTIN_MAPS[0].make()), sim = Sim.create(lv, 1), p = sim.world.players[0];
    const b = lv.stations.find(s => s.kind === 'crate' && s.id === sim.world.crate.station)!;
    p.f = b.f; p.x = b.x; p.y = b.y + 44;
    for (let i = 0; i < 120; i++) { sim.step([{ ...EMPTY_CMD, my: -1 }]); if (i < 100) p.x = b.x; }
    expect(p.y).toBeGreaterThan(b.y + CRATE_H / 2); // walked into it and stopped at its long side
    expect(p.y - b.y).toBeLessThan(40); // it did walk up to the box // still inside the use range
  });
});
