import { describe, it, expect } from 'vitest';
import { kenoMap } from '../src/sim/keno';
import { buildLevel } from '../src/sim/level';
import { Sim } from '../src/sim/sim';
import { TRAP_CD, FIRE_CD, TURRET_COST, trapCenter } from '../src/sim/traps';
import { EMPTY_CMD } from '../src/sim';

describe('Kino traps and turrets', () => {
  const lv = buildLevel(kenoMap());
  it('has electric doorway traps, an alley fire trap and two 1500-point turrets', () => {
    const kinds = lv.traps.map(t => t.kind || 'electric');
    expect(kinds.filter(k => k === 'electric').length).toBeGreaterThanOrEqual(4);
    expect(kinds.filter(k => k === 'fire').length).toBe(1);
    const tur = lv.traps.filter(t => t.kind === 'turret');
    expect(tur.length).toBe(2); for (const t of tur) expect(t.cost).toBe(TURRET_COST);
    expect(TRAP_CD).toBe(30); expect(FIRE_CD).toBe(45);
  });
  it('a turret needs power, then shoots zombies in range until they die, then recharges', () => {
    const sim = Sim.create(lv, 5), w = sim.world, p = w.players[0];
    const ti = lv.traps.findIndex(t => t.kind === 'turret'), tr = lv.traps[ti], c = trapCenter(tr);
    p.f = tr.f; p.x = c.x + 30; p.y = c.y; p.points = 5000;
    expect(sim.trapPrompt(p, ti).can).toBe(false);
    w.power = true;
    const pr = sim.trapPrompt(p, ti); expect(pr.can).toBe(true); expect(pr.cost).toBe(1500);
    sim.doAction(p, pr); expect(w.traps[ti].on).toBe(true); expect(p.points).toBe(3500);
    w.roundState = 'break' as any; w.breakT = 9999;
    const z = sim.spawnZombie('walker')!; z.state = 'in'; z.f = tr.f; z.x = c.x - 100; z.y = c.y - 20; z.hp = 600; z.maxhp = 600; z.speed = 0;
    let dead = false;
    for (let i = 0; i < 90 && !dead; i++) { sim.step([EMPTY_CMD]); dead = z.hp <= 0 || !w.zombies.includes(z); }
    expect(dead).toBe(true);
    for (let i = 0; i < 31 * 30; i++) sim.step([EMPTY_CMD]);
    expect(w.traps[ti].on).toBe(false); expect(w.traps[ti].cd).toBeGreaterThan(0);
  });
});
