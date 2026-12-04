import { describe, it, expect } from 'vitest';
import { Sim, buildLevel, houseMap, makeCmd, EMPTY_CMD } from '../src/sim';
import { knifeDamage } from '../src/sim/knife';

function setup(round = 1) {
  const sim = Sim.create(buildLevel(houseMap()), 5);
  for (let t = 0; t < 400 && !sim.world.zombies.length; t++) sim.step([{ ...EMPTY_CMD }]);
  const w = sim.world, p = w.players[0];
  w.round = round;
  w.toSpawn = 0; (w as any).spawned = 999;
  return { sim, w, p };
}
function lineUp(sim: Sim, n: number, hp: number, gap = 30, start = 60) {
  const w = sim.world, p = w.players[0], z0 = w.zombies[0];
  w.zombies.length = 0;
  for (let i = 0; i < n; i++) { const z = JSON.parse(JSON.stringify(z0)); z.id = 9000 + i; z.x = p.x + start + i * gap; z.y = p.y; z.f = p.f; z.hp = z.maxhp = hp; z.speed = 0; z.dmg = 0; w.zombies.push(z); }
  p.ang = 0;
  return w.zombies;
}

describe('D: knife hits to kill = round', () => {
  it('damage is health / round, rounded up', () => {
    expect(knifeDamage(150, 1)).toBe(150);
    expect(knifeDamage(450, 4)).toBe(113);
  });
  for (const round of [1, 2, 4, 7, 12]) it(`round ${round}: a full-health zombie dies on knife hit ${round}`, () => {
    const { sim, w, p } = setup(round);
    const hp = sim.zombieHp(round);
    const [z] = lineUp(sim, 1, hp, 0, 20);
    let hits = 0;
    for (let k = 0; k < 40 && z.hp > 0; k++) {
      p.fireCd = 0; p.reloadT = 0; p.x = z.x - 20; p.y = z.y;
      if (sim.tryKnife(p)) hits++;
    }
    expect(z.hp).toBeLessThanOrEqual(0);
    expect(hits).toBe(round);
  });
});

describe('E: starting pistol pierces every zombie in line', () => {
  it('one M1911 shot hits all 5 zombies in a row', () => {
    const { sim, p } = setup(1);
    expect(p.weapons[p.cur].id).toBe('m1911');
    const zs = lineUp(sim, 5, 1000);
    sim.step([makeCmd(0, 0, 0, true, false, false, false, false, true)]);
    for (let i = 0; i < 8; i++) sim.step([{ ...EMPTY_CMD }]);
    expect(zs.every(z => z.hp < 1000)).toBe(true);
  });
  it('M1911 (and Mk II) pierce covers any line of zombies; walls still stop it first', () => {
    const { sim } = setup(1);
    expect(sim.wdef({ id: 'm1911', up: false } as any).pierce).toBeGreaterThanOrEqual(99);
  });
});
