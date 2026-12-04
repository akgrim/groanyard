/* Second BO1 pass (Dec 3, 7 PM): spawn loop order, the 24-alive cap, room edge cases, HP, damage, points, prices. */
import { describe, it, expect } from 'vitest';
import { Sim, buildLevel, houseMap, D, DT, PERKS, CRATE_COST, UPGRADE_COST, EMPTY_CMD } from '../src/sim';
import { bo1SpawnDelay, bo1StartPoints, MAX_AI } from '../src/sim/bo1';
import { shouldGib } from '../src/sim/gib';

const fresh = (seed: number, n = 1) => Sim.create(buildLevel(houseMap()), seed, n) as any;
const idle = (sim: any) => sim.world.players.map(() => EMPTY_CMD);

describe('spawn loop order (round_spawning)', () => {
  it('first zombie at once, then one every zombie_spawn_delay', () => {
    const sim = fresh(21), w = sim.world; w.players[0].inv = 1e9;
    sim.startRound(5);
    sim.step(idle(sim)); expect(w.spawned).toBe(1);
    const gap = Math.ceil(bo1SpawnDelay(5) / DT);
    for (let i = 0; i < gap - 1; i++) sim.step(idle(sim));
    expect(w.spawned).toBe(1);
    sim.step(idle(sim)); sim.step(idle(sim)); expect(w.spawned).toBe(2);
  });
  it('10 s between rounds (zombie_between_round_time)', () => { expect(D.breakSeconds).toBe(10); });
});

describe('24 alive at once (zombie_ai_limit)', () => {
  it('round 20 (60 zombies solo): alive never passes 24, the rest wait in the queue', () => {
    const sim = fresh(22), w = sim.world, p = w.players[0]; p.inv = 1e9;
    sim.startRound(20); let peak = 0;
    for (let t = 0; t < 1500; t++) { p.inv = 1e9; sim.step(idle(sim)); peak = Math.max(peak, w.zombies.filter((z: any) => z.hp > 0).length); }
    expect(MAX_AI).toBe(24); expect(D.director.maxAlive).toBe(24);
    expect(peak).toBe(24);
    expect(w.toSpawn).toBe(60); expect(w.spawned).toBeLessThan(60);
  });
});

describe('speed tiers in the sim', () => {
  it('round 1 spawns only walkers; round 10 only sprinters', () => {
    const sim = fresh(23), w = sim.world;
    w.round = 1; const r1 = Array.from({ length: 120 }, () => sim.spawnZombie('walker').tier);
    w.round = 10; const r10 = Array.from({ length: 120 }, () => sim.spawnZombie('walker').tier);
    expect(new Set(r1)).toEqual(new Set(['walk'])); expect(new Set(r10)).toEqual(new Set(['sprint']));
  });
  it('round 3 (move speed 16): about 20/35 walk, 15/35 run', () => {
    const sim = fresh(24), w = sim.world; w.round = 3; let walk = 0; const N = 3500;
    for (let i = 0; i < N; i++) { if (sim.spawnZombie('walker').tier === 'walk') walk++; if (w.zombies.length > 50) w.zombies.length = 0; }
    expect(walk / N).toBeGreaterThan(20 / 35 - 0.04); expect(walk / N).toBeLessThan(20 / 35 + 0.04);
  });
});

describe('room spawning edge cases', () => {
  it('doors locked: every spawn uses a window of the start room', () => {
    const sim = fresh(25), w = sim.world; sim.step(idle(sim)); w.round = 3;
    const startZone = sim.zones.winZone[sim.pickWindow(false)];
    for (let i = 0; i < 80; i++) { const z = sim.spawnZombie('walker'); expect(sim.zones.winZone[z.win]).toBe(startZone); }
  });
  it('a zombie waiting at a window two rooms away is moved to an active window after 5 s; round total unchanged', () => {
    const sim = fresh(26), w = sim.world; sim.step(idle(sim));
    w.doorsOpen.fill(true); sim.updateReach(); sim.updateZones();
    const far = sim.level.windows.findIndex((_: any, i: number) => w.winActive[i] && !sim.winSpawnable(i));
    expect(far).toBeGreaterThanOrEqual(0);
    w.round = 2; w.roundState = 'active'; w.toSpawn = 8; w.spawned = 3;
    const z = sim.spawnZombie('walker'); const win = sim.level.windows[far];
    Object.assign(z, { state: 'out', win: far, x: win.spX, y: win.spY, f: win.f });
    for (let t = 0; t < 140; t++) sim.rescueStranded();
    expect(z.win).toBe(far);
    for (let t = 0; t < 20; t++) sim.rescueStranded();
    expect(sim.winSpawnable(z.win)).toBe(true);
    expect(z.hp).toBe(z.maxhp); expect([w.toSpawn, w.spawned]).toEqual([8, 3]);
  });
});

describe('player health, revive', () => {
  it('100 HP, 250 with Jugger-Nog: 2 swipes vs 5 swipes of 50', () => {
    expect(D.player.hp).toBe(100); expect(D.player.ironHideHp).toBe(250); expect(D.types.walker.damage).toBe(50);
    expect(Math.ceil(D.player.hp / 50)).toBe(2); expect(Math.ceil(D.player.ironHideHp / 50)).toBe(5);
  });
  it('revive takes 3 s', () => { expect(D.player.reviveSeconds).toBe(3); });
});

describe('damage', () => {
  it('gib check is 10% of the health BEFORE the hit (zombie_should_gib), not of max HP', () => {
    expect(shouldGib(25, 175)).toBe(true);   // 25 of 200 = 12.5% even if max HP were 1000
    expect(shouldGib(19, 181)).toBe(false);  // 9.5%
  });
  it('bullets never make crawlers; only blasts can', () => {
    const sim = fresh(27), w = sim.world; w.round = 5;
    for (let i = 0; i < 200; i++) { const z = sim.spawnZombie('walker'); z.state = 'in'; sim.damageZombie(z, z.hp * 0.5, 0, 1, 0, 'limb'); expect(z.crawling).toBe(false); w.zombies.length = 0; }
  });
});

describe('barrier points with Double Points', () => {
  const repairAll = (sim: any, twice: boolean) => {
    const w = sim.world, p = w.players[0]; w.round = 1; w.fx.twice = twice ? 30 : 0; p.points = 0; p.repairPts = 0;
    for (let b = 0; b < 12; b++) { w.boards[0] = 0; for (let t = 0; t < 16; t++) sim.holdAction(p, { kind: 'window', ref: 0 }); }
    return p.points;
  };
  it('round 1 pays 40 (4 boards), or 80 with Double Points (the cap counts boards, not points)', () => {
    expect(repairAll(fresh(28), false)).toBe(40);
    expect(repairAll(fresh(29), true)).toBe(80);
  });
});

describe('prices and start points', () => {
  it('500 start (500 x start round), box 950, Jugg 2500, PaP 5000', () => {
    expect(fresh(30).world.players[0].points).toBe(500);
    expect([bo1StartPoints(1), bo1StartPoints(10)]).toEqual([500, 5000]);
    expect([CRATE_COST, PERKS.ironhide.cost, UPGRADE_COST]).toEqual([950, 2500, 5000]);
  });
});
