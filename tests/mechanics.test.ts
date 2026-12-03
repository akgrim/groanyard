import { describe, it, expect } from 'vitest';
import { Sim, buildLevel, kenoMap, houseMap, makeCmd, EMPTY_CMD, CELL as C, speedTierChances, rollSpeedTier, shouldGib, explosiveCrawlerRef, awardGrenades, NADE, STICKY, CLAY, TELE_COOLDOWN, TELE_DELAY, TELE_COST, FEEL_HOLD, feelsNeeded, allFeelsFound } from '../src/sim';

describe('BO1 speed tiers (set_run_speed)', () => {
  it('uses the T5 script table: all walk on r1, mix mid, all sprint by r10', () => {
    const r1 = speedTierChances(1);
    expect(r1.base).toBe(1);
    expect(r1.walk).toBe(1);
    expect(r1.run).toBe(0);
    expect(r1.sprint).toBe(0);
    const r2 = speedTierChances(2);
    expect(r2.base).toBe(8);
    expect(r2.walk).toBeCloseTo(28 / 35, 8);
    expect(r2.run).toBeCloseTo(7 / 35, 8);
    const r6 = speedTierChances(6);
    expect(r6.walk).toBe(0);
    expect(r6.run).toBeCloseTo(31 / 35, 8);
    const r10 = speedTierChances(10);
    expect(r10.walk).toBe(0);
    expect(r10.run).toBe(0);
    expect(r10.sprint).toBe(1);
  });
  it('spawned walkers on round 1 are all walk tier', () => {
    const sim = Sim.create(buildLevel(houseMap()), 99);
    sim.world.round = 1;
    const counts = { walk: 0, run: 0, sprint: 0 };
    for (let i = 0; i < 80; i++) {
      const z = sim.spawnZombie('walker');
      if (!z) break;
      counts[z.tier]++;
      sim.world.zombies.length = 0;
    }
    expect(counts.walk).toBeGreaterThan(20);
    expect(counts.run + counts.sprint).toBe(0);
  });
});

describe('BO1 explosive gib → crawler', () => {
  it('requires >= 10% of pre-hit health and a surviving zombie', () => {
    expect(shouldGib(20, 180)).toBe(true);  // 20/200 = 10%
    expect(shouldGib(19, 181)).toBe(false);
    expect(shouldGib(50, 0)).toBe(true); // killing blow can gib, but crawler needs leftover HP
  });
  it('a feet-side blast that deals 10%+ and leaves HP makes a walker crawl; a killing blast does not; bullets never do', () => {
    const sim = Sim.create(buildLevel(houseMap()), 7);
    const p = sim.world.players[0];
    const z = sim.spawnZombie('walker')!;
    z.state = 'in'; z.hp = z.maxhp = 2000; z.ang = 0; z.hasLegs = true; z.crawling = false;
    // blast behind (west) = legs
    sim.explodeAt(z.f, z.x - 16, z.y, 80, 300, p.id, true, false);
    expect(z.hp).toBeGreaterThan(0);
    expect(z.crawling).toBe(true);
    expect(z.hasLegs).toBe(false);

    const z2 = sim.spawnZombie('walker')!;
    z2.state = 'in'; z2.hp = z2.maxhp = 2000; z2.ang = 0; z2.crawling = false; z2.hasLegs = true;
    sim.explodeAt(z2.f, z2.x - 16, z2.y, 80, 5000, p.id, true, false);
    expect(z2.hp).toBeLessThanOrEqual(0);
    expect(z2.crawling).toBe(false);

    const z3 = sim.spawnZombie('walker')!;
    z3.state = 'in'; z3.hp = z3.maxhp = 2000; z3.ang = 0; z3.crawling = false; z3.hasLegs = true;
    sim.damageZombie(z3, 400, p.id, 1, 0, 'torso'); // bullets, no blast point
    expect(z3.crawling).toBe(false);

    const z4 = sim.spawnZombie('walker')!;
    z4.state = 'in'; z4.hp = z4.maxhp = 2000; z4.ang = 0; z4.crawling = false; z4.hasLegs = true;
    sim.explodeAt(z4.f, z4.x - 16, z4.y, 80, 50, p.id, true, false); // < 10%
    expect(z4.crawling).toBe(false);
  });
});

describe('frag grenades', () => {
  it('awards +2 per round from the T5 function, cap 4, and starts at 2 on round 1', () => {
    expect(awardGrenades(0)).toBe(2);
    expect(awardGrenades(1)).toBe(3);
    expect(awardGrenades(2)).toBe(4);
    expect(awardGrenades(3)).toBe(4);
    expect(awardGrenades(4)).toBe(4);
    const sim = Sim.create(buildLevel(houseMap()), 3);
    sim.startRound(1);
    expect(sim.world.players[0].nades).toBe(2);
    sim.world.players[0].nades = 2;
    sim.startRound(2);
    expect(sim.world.players[0].nades).toBe(4);
  });
  it('Cling-tex: arms on pin, marks aim, throws on release, cannot be cooked', () => {
    const sim = Sim.create(buildLevel(houseMap()), 5);
    const w = sim.world, p = w.players[0];
    p.nades = 2; p.nadeArmed = false;
    sim.updatePlayerNade(p, makeCmd(0, 0, 0, false, false, false, false, true, false, 80));
    expect(p.nadeArmed).toBe(true);
    for (let i = 0; i < 90; i++) sim.updatePlayerNade(p, makeCmd(0, 0, 0, false, false, false, false, false, true, 80));
    expect(p.cookT).toBeLessThanOrEqual(0.5); // aim marker only, no fuse and no overcook
    expect(w.nades.length).toBe(0);
    sim.updatePlayerNade(p, makeCmd(0, 0, 0, false, false, false, false, false, false, 80));
    expect(p.nadeArmed).toBe(false);
    expect(w.nades.length).toBe(1);
    expect(p.nades).toBe(1);
    expect(w.nades[0].fuse).toBeGreaterThan(STICKY.fuse + 1); // fuse is not ticking in the air
  });
  it('Cling-tex sticks to a zombie, goes off ~2 s later and kills it; stats match the lethal', () => {
    const sim = Sim.create(buildLevel(houseMap()), 5);
    const w = sim.world, p = w.players[0];
    expect(STICKY.fuse).toBeGreaterThanOrEqual(1.5); expect(STICKY.fuse).toBeLessThanOrEqual(2);
    expect(STICKY.max).toBe(4); expect(STICKY.damage).toBe(NADE.damage); expect(STICKY.splash).toBe(NADE.splash);
    const z = sim.spawnZombie('walker')!;
    z.state = 'in'; z.f = p.f; z.x = p.x + 60; z.y = p.y; z.hp = z.maxhp = 250; z.speed = 0;
    p.ang = 0; p.nades = 1; p.nadeArmed = true; p.cookT = 0.1;
    sim.throwNade(p, makeCmd(0, 0, 0, false, false, false, false, false, false, 20));
    const n = w.nades[0];
    let stuckAt = -1, gone = -1;
    for (let t = 0; t < 120; t++) {
      z.x = p.x + 60; z.y = p.y; z.speed = 0; z.vx = z.vy = 0;
      sim.updateNades();
      if (stuckAt < 0 && n.rest) stuckAt = t;
      if (!w.nades.length) { gone = t; break; }
    }
    expect((gone - stuckAt) / 30).toBeGreaterThan(1.4); expect((gone - stuckAt) / 30).toBeLessThan(2.2);
    expect(stuckAt).toBeGreaterThanOrEqual(0);
    expect(w.nades.length).toBe(0); // it went off
    expect(z.hp).toBeLessThanOrEqual(0);
  });
});

describe('Keno stairs', () => {
  it('has two staircases on the main route and walking halfway swaps floors; zombies follow', () => {
    const sim = Sim.create(buildLevel(kenoMap()), 8);
    const lv = sim.level, p = sim.world.players[0];
    const ups = lv.stairs.filter(s => s.f === 0 && s.to === 1);
    expect(ups.length).toBeGreaterThanOrEqual(2);
    const s = ups[0];
    p.f = 0; p.x = (s.x + s.w / 2) * C; p.y = (s.y + s.h) * C - 8;
    for (let i = 0; i < 50 && p.f === 0; i++) sim.step([makeCmd(0, -1, -1.57, false, false, false, false)]);
    expect(p.f).toBe(1);
    const z = sim.spawnZombie('walker')!;
    z.state = 'in'; z.f = 0; z.x = (s.x + s.w / 2) * C; z.y = (s.y + s.h) * C + 10; z.speed = 140;
    for (let i = 0; i < 180 && z.f === 0; i++) sim.step([EMPTY_CMD]);
    expect(z.f).toBe(1);
    p.y = (s.y) * C + 8;
    for (let i = 0; i < 50 && p.f === 1; i++) sim.step([makeCmd(0, 1, 1.57, false, false, false, false)]);
    expect(p.f).toBe(0);
  });
});

describe('Film Feels', () => {
  it('are three hidden reels, separate from Meteor-wright rocks, hold-to-collect', () => {
    const lv = buildLevel(kenoMap());
    expect(lv.feels.length).toBe(3);
    expect(lv.feel.need).toBe(3);
    const eggs = new Set(lv.eggs.map(e => e.f + ':' + Math.round(e.x) + ':' + Math.round(e.y)));
    for (const f of lv.feels) expect(eggs.has(f.f + ':' + Math.round(f.x) + ':' + Math.round(f.y))).toBe(false);
    expect(feelsNeeded(lv.feel, 3)).toBe(3);
    expect(allFeelsFound(3, lv.feel, 3)).toBe(true);
  });
  it('unlocks a shorted, no-cooldown teleporter that restocks ammo, and makes the PaP room unsafe', () => {
    const sim = Sim.create(buildLevel(kenoMap()), 17);
    const w = sim.world, lv = sim.level, p = w.players[0];
    w.power = true;
    p.nades = 0; p.weapons[0].mag = 1; p.weapons[0].res = 0;
    expect(lv.feels.length).toBe(3);
    for (const f of w.feels) {
      p.f = f.f; p.x = f.x; p.y = f.y;
      for (let i = 0; i < Math.ceil(FEEL_HOLD / (1 / 30)) + 3; i++) {
        const pr = sim.prompt(p);
        if (pr?.kind === 'feel') sim.holdAction(p, pr);
      }
    }
    expect(w.feelDone).toBe(true);
    expect(w.events.some(e => e.type === 'tele' && e.s === 'short')).toBe(true);
    // no cooldown, ammo refill on trip
    w.tele.phase = 'ready';
    p.f = lv.teleStage!.f; p.x = lv.teleStage!.x; p.y = lv.teleStage!.y;
    sim.useTele(p, sim.telePrompt(p, 'stage')!);
    for (let i = 0; i < Math.ceil(TELE_DELAY / (1 / 30)) + 2; i++) sim.step([EMPTY_CMD]);
    expect(w.inPap).toBe(true);
    expect(p.nades).toBe(NADE.max);
    expect(p.weapons[0].mag).toBeGreaterThan(1);
    // leave immediately
    w.tele.t = 0.01;
    const leaving = () => w.inPap || (w.tele.phase as string) === 'eeroom' || (w.tele.phase as string) === 'away' || (w.tele.phase as string) === 'windup';
    for (let i = 0; i < 300 && leaving(); i++) sim.step([EMPTY_CMD]);
    expect(w.tele.phase).toBe('ready'); // no 90s cooldown
    expect(TELE_COST).toBe(0);
  });
  it('after the short, a visit can pull walkers into the Pack-a-Lunch room', () => {
    const sim = Sim.create(buildLevel(kenoMap()), 22);
    const w = sim.world, lv = sim.level, p = w.players[0];
    w.power = true; w.feelDone = true; w.round = 12;
    // a handful of walkers on the ground
    for (let i = 0; i < 10; i++) {
      const z = sim.spawnZombie('walker')!;
      z.state = 'in'; z.f = 0; z.x = p.x + 80 + i * 8; z.y = p.y; z.hp = 200;
    }
    w.tele.phase = 'ready';
    p.f = lv.teleStage!.f; p.x = lv.teleStage!.x; p.y = lv.teleStage!.y;
    sim.useTele(p, sim.telePrompt(p, 'stage')!);
    for (let i = 0; i < Math.ceil(TELE_DELAY / (1 / 30)) + 2; i++) sim.step([EMPTY_CMD]);
    expect(w.inPap).toBe(true);
    // force a few intrusion rolls
    for (let i = 0; i < 40; i++) { w.papThreatT = 0; sim.papIntrude(true); }
    const inRoom = w.zombies.filter(z => z.hp > 0 && z.f === lv.papSpot!.f);
    expect(inRoom.length).toBeGreaterThan(0);
  });
});

describe('claymores', () => {
  it('cost 1000, start with 2, refill to 2 each round, and trigger in a forward cone', () => {
    expect(CLAY.cost).toBe(1000);
    expect(CLAY.ammo).toBe(2);
    const sim = Sim.create(buildLevel(kenoMap()), 4);
    const p = sim.world.players[0];
    p.clayOwned = true; p.claymores = 1;
    sim.startRound(3);
    expect(p.claymores).toBe(2);
    p.ang = 0;
    sim.placeClaymore(p);
    expect(sim.world.mines.length).toBe(1);
    const m = sim.world.mines[0];
    const z = sim.spawnZombie('walker')!;
    z.state = 'in'; z.f = m.f; z.x = m.x + 40; z.y = m.y; z.hp = 800;
    m.t = 0;
    sim.updateMines();
    expect(m.beep).toBe(true);
  });
});
