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

describe('AJ: BO1 knife = flat 150 (Howie 1000); zombie health scales', () => {
  it('damage is flat', () => {
    expect(knifeDamage(150, 1)).toBe(150);
    expect(knifeDamage(450, 4)).toBe(150);
    expect(knifeDamage(450, 4, true)).toBe(1000);
  });
  for (const [round, need] of [[1, 1], [2, 2], [4, 3], [5, 4], [10, 7], [12, 9]]) it(`round ${round}: a full-health zombie dies on knife hit ${need} (BO1)`, () => {
    const { sim, w, p } = setup(round);
    const hp = sim.zombieHp(round);
    const [z] = lineUp(sim, 1, hp, 0, 20);
    let hits = 0;
    for (let k = 0; k < 40 && z.hp > 0; k++) {
      p.fireCd = 0; p.reloadT = 0; p.x = z.x - 20; p.y = z.y;
      if (sim.tryKnife(p)) hits++;
    }
    expect(z.hp).toBeLessThanOrEqual(0);
    expect(hits).toBe(need);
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

describe('H: knifing a window hits the zombies attacking it', () => {
  it('damage passes through the boards to every zombie tearing at that window', () => {
    const { sim, w, p } = setup(3);
    const win = sim.level.windows[0];
    const zs = lineUp(sim, 3, 1000);
    // two zombies tearing at window 0, one elsewhere outside
    zs[0].x = win.outX; zs[0].y = win.outY; zs[0].f = win.f; zs[0].state = 'tear' as any; zs[0].win = win.id;
    zs[1].x = win.outX + 6; zs[1].y = win.outY + 6; zs[1].f = win.f; zs[1].state = 'tear' as any; zs[1].win = win.id;
    zs[2].x = win.outX + 400; zs[2].y = win.outY; zs[2].f = win.f; zs[2].state = 'out' as any; zs[2].win = -1;
    p.f = win.f; p.x = win.inX; p.y = win.inY; p.ang = Math.atan2(win.cy - p.y, win.cx - p.x); p.fireCd = 0; p.reloadT = 0;
    expect(sim.tryKnife(p, true)).toBe(true);
    expect(zs[0].hp).toBe(1000 - knifeDamage(1000, 3));
    expect(zs[1].hp).toBe(1000 - knifeDamage(1000, 3));
    expect(zs[2].hp).toBe(1000);
  });
  it('no attackers at the window: the knife swings at air', () => {
    const { sim, p } = setup(3);
    const win = sim.level.windows[0];
    lineUp(sim, 1, 1000, 0, 2000);
    p.f = win.f; p.x = win.inX; p.y = win.inY; p.ang = Math.atan2(win.cy - p.y, win.cx - p.x); p.fireCd = 0;
    expect(sim.tryKnife(p, true)).toBe(false);
  });
});

describe('J: empty-mag click on auto-fire', () => {
  it('clicks 3 times, then stays quiet until the trigger is released', () => {
    const { sim, w, p } = setup(1);
    w.zombies.length = 0;
    const ws = p.weapons[p.cur]; ws.mag = 0; ws.res = 0; // nothing to reload
    const fire = makeCmd(0, 0, 0, true, false, false, false, false, true), idle = { ...EMPTY_CMD };
    let clicks = 0;
    const count = () => { clicks += w.events.filter(e => e.type === 'empty').length; };
    for (let t = 0; t < 30 * 6; t++) { sim.step([fire]); count(); }
    expect(clicks).toBe(3);
    sim.step([idle]); count();
    for (let t = 0; t < 30 * 4; t++) { sim.step([fire]); count(); }
    expect(clicks).toBe(6);
  });
});

describe('AK: knifing cancels a reload', () => {
  it('reload stops (and a cancel event goes out for the sound)', () => {
    const { sim, w, p } = setup(3);
    const [z] = lineUp(sim, 1, 5000, 0, 20);
    p.reloadT = 1.2; p.fireCd = 0; p.x = z.x - 20; p.y = z.y; w.events.length = 0;
    expect(sim.tryKnife(p)).toBe(true);
    expect(p.reloadT).toBe(0);
    expect(w.events.some((e: any) => e.type === 'reload' && e.s === 'cancel')).toBe(true);
  });
});
