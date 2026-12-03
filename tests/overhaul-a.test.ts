import { describe, it, expect } from 'vitest';
import { Sim } from '../src/sim/sim';
import { buildLevel } from '../src/sim/level';
import { houseMap, kenoMap } from '../src/sim/maps';
import { D, UPGRADED_AMMO_COST, PAP_COST, BOX_COST, upgradedDef } from '../src/sim/data';
import { NADE } from '../src/sim/nades';
import { PRESET_GUNS } from '../src/sim/weapons';
import { headChance, rollHeadshot, HEAD_CHANCE } from '../src/sim/headshot';
import { KNIFE, HOWIE } from '../src/sim/knife';
import { makeCmd, packCmd, unpackCmd } from '../src/sim/cmd';
import { rand } from '../src/sim/rng';

function house() { return Sim.create(buildLevel(houseMap()), 1); }

describe('headshot chance (top-down, not geometric)', () => {
  it('pistol chance is mid, sniper higher, shotgun low, never 100%', () => {
    expect(HEAD_CHANCE.pistol).toBeCloseTo(0.30, 2);
    expect(HEAD_CHANCE.sniper).toBeGreaterThan(HEAD_CHANCE.pistol);
    expect(HEAD_CHANCE.shotgun).toBeLessThan(HEAD_CHANCE.smg);
    expect(headChance('m1911')).toBeGreaterThan(0.2);
    expect(headChance('m1911')).toBeLessThan(0.55);
    expect(headChance('l96a1')).toBeGreaterThan(headChance('mp5k'));
    expect(headChance('olympia')).toBeLessThan(0.2);
  });
  it('rollHeadshot is deterministic and lands near the chance', () => {
    let hits = 0;
    const n = 4000;
    for (let i = 0; i < n; i++) if (rollHeadshot(0.3, (i * 17 % 1000) / 1000)) hits++;
    expect(hits / n).toBeGreaterThan(0.25);
    expect(hits / n).toBeLessThan(0.35);
  });
});

describe('knife and Howie Knife', () => {
  it('matches BO1 knife damage, cooldown and lunge, Howie is the 3000 wall-buy', () => {
    expect(KNIFE.damage).toBe(150);
    expect(KNIFE.cooldown).toBeGreaterThanOrEqual(0.5);
    expect(KNIFE.cooldown).toBeLessThanOrEqual(0.6);
    expect(KNIFE.lunge).toBeGreaterThan(0);
    expect(HOWIE.name).toMatch(/Howie/);
    expect(HOWIE.cost).toBe(3000);
    expect(HOWIE.damage).toBe(1000);
    expect(HOWIE.cooldown).toBeCloseTo(0.4, 5);
    const r9 = 950, r10 = 1045;
    expect(HOWIE.damage).toBeGreaterThanOrEqual(r9);
    expect(HOWIE.damage).toBeLessThan(r10 * 2);
  });
  it('a knife lunge from in front kills a round-1 walker and pays 130', () => {
    const sim = house();
    const p = sim.world.players[0];
    p.x = 8 * 40; p.y = 8 * 40;
    const z = sim.spawnZombie('walker');
    expect(z).toBeTruthy();
    z!.state = 'in'; z!.x = p.x + 28; z!.y = p.y; z!.f = p.f; z!.hp = sim.zombieHp(1); z!.win = -1;
    p.ang = 0; p.points = 500;
    sim.tryKnife(p, true);
    expect(z!.hp).toBeLessThanOrEqual(0);
    expect(p.points).toBe(500 + 130);
    expect(p.kills).toBe(1);
  });
});

describe('BO1 reload table and PaP magazines (Scrappy 3 Dec 2026)', () => {
  it('sourced reload and empty times', () => {
    const g = PRESET_GUNS;
    expect(g.m1911.reload).toBeCloseTo(1.63, 5);
    expect(g.m1911.reloadEmpty).toBeCloseTo(1.8, 5);
    expect(g.m14.reload).toBeCloseTo(2.4, 5);
    expect(g.m14.reloadEmpty).toBeCloseTo(3.45, 5);
    expect(g.m16.reload).toBeCloseTo(2.03, 5);
    expect(g.ak74u.reload).toBeCloseTo(2.1, 5);
    expect(g.ak74u.reloadEmpty).toBeCloseTo(2.8, 5);
    expect(g.hk21.mag).toBe(125);
    expect(g.cz75.mag).toBe(15);
    expect(g.wunderwaffle.reload).toBe(6);
    expect(g.python.reloadPerShell).toBeCloseTo(0.65, 5);
    expect(g.stakeout.reloadPerShell).toBeCloseTo(0.567, 5);
  });
  it('PaP magazine sizes follow the sourced list', () => {
    const g = PRESET_GUNS;
    expect(upgradedDef(g.m1911).mag).toBe(6);
    expect(upgradedDef(g.python).mag).toBe(12);
    expect(upgradedDef(g.ak74u).mag).toBe(40);
    expect(upgradedDef(g.hk21).mag).toBe(150);
    expect(upgradedDef(g.stakeout).mag).toBe(10);
    expect(upgradedDef(g.spas12).mag).toBe(24);
    expect(upgradedDef(g.pm63).mag).toBe(25);
    expect(upgradedDef(g.commando).mag).toBe(40);
    expect(upgradedDef(g.wunderwaffle).reload).toBeCloseTo(4.7, 5);
  });
  it('empty mags use reloadEmpty, mid-mag uses reload, Speedy Cola halves both', () => {
    const sim = house();
    const p = sim.world.players[0];
    const ws = p.weapons[0];
    ws.id = 'm14'; ws.mag = 0; ws.res = 40;
    sim.startReload(p);
    expect(p.reloadT).toBeCloseTo(3.45, 5);
    p.reloadT = 0; ws.mag = 4; ws.res = 40;
    sim.startReload(p);
    expect(p.reloadT).toBeCloseTo(2.4, 5);
    p.reloadT = 0; p.perks.quickhands = 1; ws.mag = 0; ws.res = 40;
    sim.startReload(p);
    expect(p.reloadT).toBeCloseTo(3.45 / 2, 5);
  });
});

describe('economy fidelity vs Scrappy research (3 Dec 2026)', () => {
  it('start 500, box 950, PaP 5000, upgraded ammo 4500, barrier cap has the off-by-10 bug', () => {
    const sim = house();
    expect(sim.world.players[0].points).toBe(500);
    expect(BOX_COST).toBe(950);
    expect(PAP_COST).toBe(5000);
    expect(UPGRADED_AMMO_COST).toBe(4500);
    expect(D.points.hit).toBe(10);
    expect(D.points.torso).toBe(60);
    expect(D.points.head).toBe(100);
    expect(D.points.knife).toBe(130);
    expect(sim.repairCap(1)).toBe(40);
    expect(sim.repairCap(2)).toBe(90);
    expect(sim.repairCap(10)).toBe(490);
    expect(sim.repairCap(20)).toBe(490);
    expect(D.player.hp).toBe(100);
    expect(D.types.walker.damage).toBe(50);
  });
  it('Max Ammo fills reserve and grenades, not the current magazine', () => {
    const sim = house();
    const p = sim.world.players[0];
    const ws = p.weapons[0];
    ws.mag = 2; ws.res = 0; p.nades = 0;
    sim.applyPower(p, 'fullclip', p.x, p.y);
    expect(ws.mag).toBe(2);
    expect(ws.res).toBeGreaterThan(0);
    expect(p.nades).toBe(NADE.max);
  });
  it('going down knocks off 5% of current points; a teammate revive returns that tax', () => {
    const sim = Sim.create(buildLevel(houseMap()), 1, 2);
    const a = sim.world.players[0], b = sim.world.players[1];
    a.points = 1000;
    sim.downPlayer(a);
    expect(a.points).toBe(950);
    expect(a.downed).toBe(true);
    const before = b.points;
    sim.revive(a, b);
    expect(a.downed).toBe(false);
    expect(b.points).toBe(before + 50);
  });
  it('Insta-Kill gun kills pay 110, knife pays 130 (wiki figures)', () => {
    const sim = house();
    sim.world.fx.onetap = 30;
    expect(sim.killPoints('torso')).toBe(110);
    expect(sim.killPoints('head')).toBe(110);
    expect(sim.killPoints('knife')).toBe(130);
  });
  it('cmd packing keeps knife and sprint flags', () => {
    const c = makeCmd(0, 1, 1.2, false, false, false, false, false, false, 0, false, false, true, true);
    const back = unpackCmd(packCmd(c));
    expect(back.knife).toBe(1);
    expect(back.sprint).toBe(1);
    const old = unpackCmd([0, 0, 0, 0, 0]);
    expect(old.knife).toBe(0);
    expect(old.sprint).toBe(0);
  });
});

describe('Keno nav after room filler and Howie buy', () => {
  it('Howie Knife wall-buy sits in the alley at 3000', () => {
    const lv = buildLevel(kenoMap());
    const h = lv.stations.find(s => s.kind === 'howie');
    expect(h).toBeTruthy();
    expect(h!.cost).toBe(3000);
    expect(Math.floor(h!.x / 40)).toBe(10);
    expect(Math.floor(h!.y / 40)).toBe(36);
  });
});

describe('booth: r1 pistol points after the headshot fix', () => {
  it('six round-1 walkers with the M1911 do not all pay headshot money', () => {
    const sim = house();
    sim.world.round = 1;
    sim.world.roundState = 'active';
    sim.world.toSpawn = 0;
    sim.world.breakT = 99;
    const p = sim.world.players[0];
    const start = p.points;
    let heads = 0;
    const hsChance = headChance('m1911');
    for (let i = 0; i < 6; i++) {
      const z = sim.spawnZombie('walker')!;
      z.state = 'in'; z.win = -1; z.x = p.x + 40; z.y = p.y; z.f = p.f;
      z.hp = sim.zombieHp(1); z.maxhp = z.hp;
      let lastHead = false;
      let guard = 0;
      while (z.hp > 0 && guard++ < 40) {
        lastHead = rollHeadshot(hsChance, rand(sim.world));
        sim.damageZombie(z, 20 * (lastHead ? 3.5 : 1), p.id, 1, 0, lastHead ? 'head' : 'torso');
      }
      expect(z.hp).toBeLessThanOrEqual(0);
      if (lastHead) heads++;
    }
    const paid = p.points - start;
    // Geometric 100% heads was 6*120 = 720. Body-heavy sits near 6*(7*10+60)=780.
    expect(p.kills).toBe(6);
    expect(paid).toBeGreaterThan(500);
    expect(paid).toBeLessThan(1600);
    expect(heads).toBeLessThan(6);
  });
});
