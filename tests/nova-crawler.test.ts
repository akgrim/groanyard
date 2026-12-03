import { describe, it, expect } from 'vitest';
import { Sim, buildLevel, kenoMap, GAS_SECONDS, GAS_RADIUS } from '../src/sim';
import D from '../src/data/difficulty.json';

const mk = () => { const sim = Sim.create(buildLevel(kenoMap()), 7); return { sim, w: sim.world, p: sim.world.players[0] }; };
describe('Gas Gremlins (BO1 nova-crawler behaviour, parody name)', () => {
  it('are fast: well above a walker, near the sprint band', () => {
    const g = (D.types as any).gremlin.speed as number[];
    expect(g[0]).toBeGreaterThanOrEqual(100);
    expect(g[1]).toBeLessThanOrEqual((D.speed as any).sprint[1]);
    expect(g[0]).toBeGreaterThan((D.speed as any).walk[1]);
    const { sim } = mk(); const z = sim.spawnZombie('gremlin')!; expect(z.speed).toBeGreaterThanOrEqual(g[0]); expect(z.speed).toBeLessThanOrEqual(g[1]);
    expect(z.crawling).toBe(true);
  });
  it('burst into gas whoever kills them (player, trap, blast) but only once', () => {
    const { sim, w, p } = mk();
    for (const [by, kind] of [[p, 'torso'], [null, 'trap'], [null, 'blast']] as const) {
      const z = sim.spawnZombie('gremlin')!, n = w.gases.length;
      sim.killZombie(z, by as any, kind); sim.killZombie(z, by as any, kind);
      expect(w.gases.length).toBe(n + 1);
    }
  });
  it('do not stack clouds on a nuke or teleport wipe', () => {
    const { sim, w } = mk();
    const z = sim.spawnZombie('gremlin')!, y = sim.spawnZombie('gremlin')!, n = w.gases.length;
    sim.killZombie(z, null, 'nuke'); sim.killZombie(y, null, 'tele');
    expect(w.gases.length).toBe(n);
  });
  it('the cloud hurts a player standing in it, and not one outside it', () => {
    const { sim, w, p } = mk(); p.inv = 0; p.hp = p.maxhp;
    const z = sim.spawnZombie('gremlin')!; z.x = p.x; z.y = p.y; z.f = p.f; z.state = 'in';
    sim.killZombie(z, null, 'trap');
    expect(w.gases[w.gases.length - 1].r).toBe(GAS_RADIUS); expect(w.gases[w.gases.length - 1].t).toBeCloseTo(GAS_SECONDS, 5);
    const hp0 = p.hp; for (let i = 0; i < 30; i++) sim.updateGas();
    expect(p.hp).toBeLessThan(hp0);
    const q = mk(); q.p.inv = 0; const z2 = q.sim.spawnZombie('gremlin')!; z2.x = q.p.x + GAS_RADIUS * 3; z2.y = q.p.y; z2.f = q.p.f; z2.state = 'in';
    q.sim.killZombie(z2, null, 'trap'); const h2 = q.p.hp; for (let i = 0; i < 30; i++) q.sim.updateGas();
    expect(q.p.hp).toBe(h2);
  });
});
