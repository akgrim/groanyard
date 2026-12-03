/* BO1 game-flow spec (Artur, Dec 3 2026 5:32 PM) checked against the T5 scripts (plutoniummod/t5-scripts). */
import { describe, it, expect } from 'vitest';
import { Sim, buildLevel, houseMap, D } from '../src/sim';
import { bo1RoundCount, bo1SpawnDelay, bo1ZombieHealth, bo1SpawnHealth, bo1BarrierCap, bo1BoardEarnMax, bo1PenaltyLoss, roundUpToTen, TEAM_KILL_POINTS, BLEEDOUT_SECONDS } from '../src/sim/bo1';
import { speedTierChances, rollSpeedTier } from '../src/sim/speed';
import { bodySpot, spotMult } from '../src/sim/sim';
import { WEAPONS } from '../src/sim/weapons';

const ROUNDS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 20, 40];
const COUNTS: Record<number, number[]> = {
  1: [6, 8, 13, 18, 24, 27, 28, 28, 29, 33, 60, 168],
  2: [7, 9, 15, 21, 27, 31, 32, 33, 34, 42, 96, 312],
  3: [9, 10, 18, 25, 32, 38, 40, 43, 45, 60, 168, 600],
  4: [10, 12, 21, 29, 37, 45, 49, 52, 56, 78, 240, 888]
};

describe('zombie count (round_spawning + default_max_zombie_func)', () => {
  for (const n of [1, 2, 3, 4]) it(`${n} player${n > 1 ? 's' : ''}: rounds 1-10, 20, 40`, () => {
    expect(ROUNDS.map(r => bo1RoundCount(r, n))).toEqual(COUNTS[n]);
  });
  it('no artificial cap at very high rounds', () => {
    expect(bo1RoundCount(100, 4)).toBe(24 + Math.trunc(18 * 20 * 15));
  });
  it('the sim uses it for normal rounds', () => {
    const sim = Sim.create(buildLevel(houseMap()), 3, 2);
    expect(sim.roundCount(20, 2)).toBe(96);
  });
});

describe('spawn delay (round_think)', () => {
  it('2.0 s on round 1, x0.95 each round, 0.08 floor in GSC order', () => {
    expect(bo1SpawnDelay(1)).toBe(2);
    expect(bo1SpawnDelay(2)).toBeCloseTo(1.9, 9);
    expect(bo1SpawnDelay(10)).toBeCloseTo(2 * 0.95 ** 9, 9);
    expect(bo1SpawnDelay(63)).toBeCloseTo(0.0832, 4);
    expect(bo1SpawnDelay(64)).toBeCloseTo(0.079, 3);
    for (let r = 65; r < 120; r++) expect(bo1SpawnDelay(r)).toBe(0.08);
  });
});

describe('speed tiers (set_run_speed)', () => {
  it('round 1 is all walkers; round 10+ all sprinters', () => {
    expect(speedTierChances(1).walk).toBe(1);
    expect(speedTierChances(10).sprint).toBe(1);
    expect(speedTierChances(40).sprint).toBe(1);
  });
  it('round 2 uses move speed 8: 8..42 -> 28/35 walk, 7/35 run', () => {
    const c = speedTierChances(2);
    expect(c.base).toBe(8);
    expect(c.walk).toBeCloseTo(28 / 35, 9); expect(c.run).toBeCloseTo(7 / 35, 9); expect(c.sprint).toBe(0);
  });
  it('round 6 (base 40): 31/35 run, 4/35 sprint; round 7 (base 48): 23/35 run', () => {
    expect(speedTierChances(6).run).toBeCloseTo(31 / 35, 9); expect(speedTierChances(6).walk).toBe(0);
    const c = speedTierChances(7); expect(c.run).toBeCloseTo(23 / 35, 9); expect(c.sprint).toBeCloseTo(12 / 35, 9);
  });
  it('sampled distribution matches the table', () => {
    let s = 1; const ri = (n: number) => { s = (s * 1103515245 + 12345) >>> 0; return s % n; };
    let run = 0; const N = 35000;
    for (let i = 0; i < N; i++) if (rollSpeedTier(4, ri) === 'run') run++;
    expect(run / N).toBeCloseTo(speedTierChances(4).run, 1);
  });
});

describe('zombie health (ai_calculate_health)', () => {
  it('150, +100 to round 9, then +int(10%) per round', () => {
    expect([1, 2, 5, 9].map(bo1ZombieHealth)).toEqual([150, 250, 550, 950]);
    expect([10, 11, 12, 15, 20, 30, 50].map(bo1ZombieHealth)).toEqual([1045, 1149, 1263, 1679, 2701, 7000, 47073]);
  });
  it('same health solo and co-op (BO1 has no player-count health boost)', () => {
    const a = Sim.create(buildLevel(houseMap()), 5, 1), b = Sim.create(buildLevel(houseMap()), 5, 4);
    expect(a.zombieHp(12)).toBe(b.zombieHp(12));
  });
  it('never capped: keeps growing until the 32-bit wrap at round 163, then zombies spawn with 1 HP', () => {
    expect(bo1ZombieHealth(162)).toBe(2035642980);
    expect(bo1ZombieHealth(163)).toBeLessThan(0);
    expect(bo1SpawnHealth(163)).toBe(1);
  });
});

describe('barrier points cap (round_think + rebuild_barrier_reward)', () => {
  it('cap is min(50r, 500) but the check makes real earnings 40/90/140 ... 490', () => {
    expect([1, 2, 3, 9, 10, 30].map(bo1BarrierCap)).toEqual([50, 100, 150, 450, 500, 500]);
    expect([1, 2, 3, 9, 10, 30].map(r => bo1BoardEarnMax(r))).toEqual([40, 90, 140, 440, 490, 490]);
  });
});

describe('points and penalties', () => {
  it('kill bonuses: limb 50, torso 60, neck 70, head 100, knife 130; hit 10', () => {
    const P = (D as any).points;
    expect([P.hit, P.limb, P.torso, P.neck, P.head, P.knife]).toEqual([10, 50, 60, 70, 100, 130]);
  });
  it('team kill points are 0: T5 add_to_team_score() is empty ("Disable team points")', () => {
    expect(TEAM_KILL_POINTS).toBe(0);
  });
  it('round_up_to_ten penalties', () => {
    expect(roundUpToTen(41)).toBe(50); expect(roundUpToTen(40)).toBe(40);
    expect(bo1PenaltyLoss(1234, 0.05)).toBe(70); // int(61.7)=61 -> 70
    expect(bo1PenaltyLoss(5, 0.05)).toBe(0);
    expect(bo1PenaltyLoss(1000, 0.25)).toBe(250);
  });
  it('bleedout 45 s', () => { expect(BLEEDOUT_SECONDS).toBe(45); });
});

describe('M1911 and hit locations', () => {
  it('starts 8+32, Max Ammo fills to 80; head 3.5, chest 1.25, abdomen 1.1, limbs 1', () => {
    const m = WEAPONS.m1911 as any;
    expect([m.dmg, m.mag, m.startReserve, m.reserve]).toEqual([20, 8, 32, 80]);
    expect(['head', 'chest', 'abdomen', 'limb', 'neck'].map(s => spotMult(m, s as any))).toEqual([3.5, 1.25, 1.1, 1, 1]);
    const sim = Sim.create(buildLevel(houseMap()), 9);
    expect(sim.world.players[0].weapons[0].res).toBe(32);
  });
  it('body spot split covers neck / chest / abdomen / limb', () => {
    expect([0.01, 0.2, 0.5, 0.9].map(bodySpot)).toEqual(['neck', 'chest', 'abdomen', 'limb']);
  });
  it('knife does 150', () => { expect(D.player.knifeDmg).toBe(150); });
});

describe('high rounds stay playable', () => {
  it('Wunderwaffle and Thundergunk kill a round-60 zombie in one hit', () => {
    expect((WEAPONS.wunderwaffle as any).wonderKill).toBe(true);
    expect((WEAPONS.thundergunk as any).wonderKill).toBe(true);
  });
});

describe('zones, respawn and shared power-up points (sim)', () => {
  it('only windows in the occupied zone (and zones behind open doors) are used for spawning', () => {
    const sim = Sim.create(buildLevel(houseMap()), 11) as any;
    sim.step([{ mx: 0, my: 0, aim: 0, fire: 0, use: 0, reload: 0, swap: 0 } as any]);
    const lv = sim.level, ok = lv.windows.map((_: any, i: number) => sim.winSpawnable(i));
    const start = sim.zones.winZone.filter((_: number, i: number) => ok[i]);
    expect(new Set(start).size).toBe(1);
    expect(ok.filter(Boolean).length).toBeLessThan(lv.windows.length);
    // open every door: the zones next to the start room join
    sim.world.doorsOpen.fill(true); sim.updateReach(); sim.updateZones();
    const after = lv.windows.filter((_: any, i: number) => sim.winSpawnable(i)).length;
    expect(after).toBeGreaterThan(ok.filter(Boolean).length);
  });
  it('a dying zombie cannot swipe', () => {
    const sim = Sim.create(buildLevel(houseMap()), 12) as any, w = sim.world, p = w.players[0];
    w.round = 1; w.roundState = 'active';
    const z = sim.spawnZombie('walker'); z.state = 'in'; z.x = p.x + 20; z.y = p.y; z.f = p.f; z.hp = 0; z.dieT = 0.5; z.attackT = 0.44;
    for (let i = 0; i < 10; i++) sim.updateZombies();
    expect(p.hp).toBe(p.maxhp);
  });
  it('bleeding out: -25% self, -10% each teammate; back next round with the M1911, no perks, 1500 floor after round 6', () => {
    const sim = Sim.create(buildLevel(houseMap()), 13, 2) as any, w = sim.world, [a, b] = w.players;
    a.points = 1000; b.points = 2000; a.perks = { ironhide: true };
    sim.bleedOut(a);
    expect(a.out).toBe(true); expect(a.points).toBe(750); expect(b.points).toBe(1800);
    w.round = 7; sim.endRound();
    expect(a.out).toBe(false); expect(a.perks).toEqual({}); expect(a.points).toBe(1500);
    expect(a.weapons.map((x: any) => [x.id, x.res])).toEqual([['m1911', 32]]);
  });
  it('down: 5% rounded up to ten, paid back to the reviver', () => {
    const sim = Sim.create(buildLevel(houseMap()), 14, 2) as any, [a, b] = sim.world.players;
    a.points = 1234; b.points = 0; sim.downPlayer(a);
    expect(a.points).toBe(1164); sim.revive(a, b); expect(b.points).toBe(70);
  });
  it('Nuke 400 and Carpenter 200 go to every player who is not down', () => {
    const sim = Sim.create(buildLevel(houseMap()), 15, 3) as any, [a, b, c] = sim.world.players;
    for (const q of [a, b, c]) q.points = 0;
    c.downed = true;
    sim.applyPower(a, 'bigboom', a.x, a.y); sim.applyPower(a, 'boardblitz', a.x, a.y);
    expect([a.points, b.points, c.points]).toEqual([600, 600, 0]);
  });
});
