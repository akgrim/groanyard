import { describe, it, expect } from 'vitest';
import { Sim, buildLevel, kenoMap, DT, INSTANT_ATTACK_CHANCE } from '../src/sim';

describe('instant attack roll', () => {
  const run = (seed: number, n: number) => {
    const sim: any = Sim.create(buildLevel(kenoMap()), seed, 1), w = sim.world, p = w.players[0]; p.inv = 0; p.hp = p.maxhp = 1e9;
    w.round = 1; w.roundState = 'active';
    let instant = 0, windup = 0;
    for (let i = 0; i < n; i++) {
      const z = sim.spawnZombie('walker'); z.attackT = 0; z.atkRolled = false;
      sim.attack(z, p, true);                 // first tick in reach
      if (z.attackT < 0) instant++; else windup++;
      z.attackT = 0; z.atkRolled = false; w.zombies.length = 0;
    }
    return { instant, windup };
  };
  it('the chance is a tweakable constant, 20 %', () => { expect(INSTANT_ATTACK_CHANCE).toBe(0.2); });
  it('about 1 in 5 approaches swing at once (3000 trials, 17-23 %)', () => {
    const { instant } = run(5, 3000), rate = instant / 3000; expect(rate).toBeGreaterThan(0.17); expect(rate).toBeLessThan(0.23);
  });
  it('rolls once per approach, not once per tick', () => {
    const sim: any = Sim.create(buildLevel(kenoMap()), 9, 1), w = sim.world, p = w.players[0]; p.inv = 0; p.hp = p.maxhp = 1e9; w.round = 1;
    const z = sim.spawnZombie('walker'); z.attackT = 0; const r0 = w.rng;
    sim.attack(z, p, true); const r1 = w.rng; for (let i = 0; i < 5; i++) sim.attack(z, p, true);
    expect(r1).not.toBe(r0); expect(w.rng).toBe(r1);
    sim.attack(z, p, false); expect(z.atkRolled).toBe(false);   // leaving reach re-arms the roll
  });
  it('the 80 % still wait the normal wind-up (0.45 s)', () => {
    const sim: any = Sim.create(buildLevel(kenoMap()), 1, 1), w = sim.world, p = w.players[0]; p.inv = 0; p.hp = p.maxhp = 1e9; w.round = 1;
    for (let s = 0; s < 40; s++) { const z = sim.spawnZombie('walker'); z.attackT = 0; z.atkRolled = false; sim.attack(z, p, true); if (z.attackT >= 0) { let t = 1; while (z.attackT >= 0 && t < 60) { sim.attack(z, p, true); t++; } expect(t * DT).toBeGreaterThan(0.3); return; } }
    throw new Error('no wind-up zombie in 40 tries');
  });
  it('is deterministic: same seed, same rolls', () => { expect(run(7, 400)).toEqual(run(7, 400)); });
});
