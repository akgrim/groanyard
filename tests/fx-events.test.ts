import { describe, it, expect } from 'vitest';
import { Sim, buildLevel, kenoMap } from '../src/sim';

// The animation cues are driven by sim events carrying a position; make sure the sim still emits them.
function mk() {
  const sim: any = Sim.create(buildLevel(kenoMap()), 1, 1);
  const w = sim.world; w.players[0].points = 999999; return sim;
}
describe('animation cue events', () => {
  it('perk, wall-buy and bench events carry the station position', () => {
    const sim = mk(), lv = sim.level;
    const perk = lv.stations.find((s: any) => s.kind === 'perk'), gun = lv.stations.find((s: any) => s.kind === 'gun'), bench = lv.stations.find((s: any) => s.kind === 'bench');
    sim.world.events.length = 0; sim.doAction(sim.world.players[0], { kind: 'perk', ref: perk.id, cost: 0, can: true });
    expect(sim.world.events.find((e: any) => e.type === 'perk')).toMatchObject({ x: perk.x, y: perk.y, f: perk.f });
    sim.world.events.length = 0; sim.doAction(sim.world.players[0], { kind: 'gun', ref: gun.id, cost: 0, can: true });
    expect(sim.world.events.find((e: any) => e.type === 'wallbuy')).toMatchObject({ x: gun.x, y: gun.y, f: gun.f });
    sim.world.events.length = 0; sim.doAction(sim.world.players[0], { kind: 'bench', ref: bench.id, cost: 0, can: true });
    expect(sim.world.events.find((e: any) => e.type === 'bench')).toMatchObject({ x: bench.x, y: bench.y, f: bench.f });
  });
  it('door event carries the door centre', () => {
    const sim = mk(); sim.world.events.length = 0;
    sim.doAction(sim.world.players[0], { kind: 'door', ref: 0, cost: 0, can: true });
    const d = sim.level.doors[0];
    expect(sim.world.events.find((e: any) => e.type === 'door')).toMatchObject({ x: d.cx, y: d.cy, f: d.f });
  });
});
