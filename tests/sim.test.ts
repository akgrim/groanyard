import { describe, it, expect } from 'vitest';
import { Sim, buildLevel, houseMap, farmMap, hashWorld, cloneWorld, parseMap, serializeMap, rle, unrle, makeCmd, packCmd, unpackCmd, CELL, EMPTY_CMD, visibility, D, CODE } from '../src/sim';
import { autopilot } from './autopilot';

function run(seed: number, ticks: number, mapMaker = houseMap) {
  const sim = Sim.create(buildLevel(mapMaker()), seed);
  const bot = autopilot(sim, seed ^ 99);
  const hashes: string[] = [];
  for (let t = 0; t < ticks; t++) { sim.step([bot()]); if (t % 300 === 0) hashes.push(hashWorld(sim.world)); if (sim.world.mode !== 'play') break; }
  return { sim, hash: hashWorld(sim.world), hashes };
}

describe('determinism', () => {
  it('same seed + same inputs gives the same state hash (replay)', () => {
    const a = run(1234, 4000), b = run(1234, 4000);
    expect(a.sim.world.tick).toBeGreaterThan(600);
    expect(a.hashes).toEqual(b.hashes);
    expect(a.hash).toBe(b.hash);
  });
  it('a different seed gives a different game', () => {
    expect(run(1234, 1500).hash).not.toBe(run(4321, 1500).hash);
  });
  it('replaying a recorded command log reproduces the game exactly', () => {
    const sim = Sim.create(buildLevel(farmMap()), 77), bot = autopilot(sim, 5), log: number[][] = [];
    for (let t = 0; t < 2500 && sim.world.mode === 'play'; t++) { const c = bot(); log.push(packCmd(c)); sim.step([c]); }
    const replay = Sim.create(buildLevel(farmMap()), 77);
    for (const c of log) replay.step([unpackCmd(c)]);
    expect(hashWorld(replay.world)).toBe(hashWorld(sim.world));
  });
  it('a saved world continues identically after loading (snapshot)', () => {
    const level = buildLevel(houseMap());
    const sim = Sim.create(level, 99), bot = autopilot(sim, 3), log: any[] = [];
    for (let t = 0; t < 1200; t++) sim.step([bot()]);
    const snap = cloneWorld(sim.world);
    for (let t = 0; t < 900; t++) { const c = bot(); log.push(c); sim.step([c]); }
    const loaded = new Sim(buildLevel(houseMap()), snap); loaded.updateReach();
    for (const c of log) loaded.step([c]);
    expect(hashWorld(loaded.world)).toBe(hashWorld(sim.world));
  });
});

describe('commands', () => {
  it('pack and unpack round-trip', () => {
    const c = makeCmd(0.5, -1, 2.5, true, false, true, false);
    expect(unpackCmd(packCmd(c))).toEqual(c);
  });
});

describe('map format (PocketOS editor compatible)', () => {
  it('rle round-trips', () => {
    const cells = new Uint8Array([0, 0, 0, 1, 1, 2, 0, 5, 5, 5, 5]);
    expect(Array.from(unrle(rle(cells), cells.length))).toEqual(Array.from(cells));
  });
  it('serialize -> parse keeps the map', () => {
    const m = farmMap(), m2 = parseMap(serializeMap(m));
    expect(m2.floors.length).toBe(2);
    expect(Array.from(m2.floors[0].cells)).toEqual(Array.from(m.floors[0].cells));
    expect(m2.floors[0].stairs[0]).toMatchObject({ dir: 'n', to: 1 });
  });
  it('loads a hand-written PocketOS editor export (windows, doors, stairs, objects, bg image)', () => {
    // 12x8 floor: walls around, one window on the left, one door, yellow stairs, objects. Same JSON the editor saves.
    const cols = 12, rows = 8, g = new Uint8Array(cols * rows);
    for (let y = 1; y < 7; y++) for (let x = 1; x < 11; x++) g[y * cols + x] = (x === 1 || x === 10 || y === 1 || y === 6) ? 1 : 0;
    g[3 * cols + 1] = 2; g[4 * cols + 6] = 3; g[3 * cols + 8] = 4;
    for (let x = 1; x < 11; x++) g[4 * cols + x] = x === 6 ? 3 : (x === 1 || x === 10 ? 1 : 1);
    g[4 * cols + 6] = 3;
    const text = JSON.stringify({
      format: 'groanyard-map', version: 1, name: 'Shed', cellPx: 32, legend: { wall: '#ff0000', window: '#00ff00', door: '#0000ff', stairs: '#ffff00', zspawn: '#ff00ff', pspawn: '#00ffff', tol: 90 },
      floors: [
        { name: 'Ground', cols, rows, bg: 'data:image/webp;base64,AAAA', cells: rle(g), windows: [{ cells: [[1, 3]], dir: 'w' }], doors: [{ cells: [[6, 4]], cost: 900, name: 'Shed door' }],
          stairs: [{ x: 8, y: 3, w: 1, h: 1, dir: 'n', to: 1 }], objects: [{ t: 'pspawn', x: 4, y: 2 }, { t: 'gun', x: 3, y: 2, weapon: 'longtom', cost: 500, ammo: 250 }, { t: 'perk', x: 9, y: 2, perk: 'quickhands', cost: 2000, power: true }, { t: 'power', x: 2, y: 5 }, { t: 'crate', x: 5, y: 2 }, { t: 'bench', x: 7, y: 5 }] },
        { name: 'Loft', cols, rows, bg: null, cells: rle(new Uint8Array(cols * rows)), windows: [], doors: [], stairs: [], objects: [] }
      ]
    });
    const map = parseMap(text), lv = buildLevel(map);
    expect(lv.windows.length).toBe(1);
    expect(lv.doors[0]).toMatchObject({ cost: 900, name: 'Shed door' });
    expect(lv.stairs[0]).toMatchObject({ f: 0, to: 1 });
    expect(lv.floors[1].grid[3 * cols + 8]).toBe(CODE.stairs);
    expect(lv.stations.map(s => s.kind).sort()).toEqual(['bench', 'crate', 'gun', 'perk', 'power']);
    expect(lv.pspawn).toMatchObject({ f: 0, x: 4.5 * CELL, y: 2.5 * CELL });
    expect(lv.floors[0].bg).toMatch(/^data:image/);
    const sim = Sim.create(lv, 1);
    expect(sim.world.power).toBe(false);
    for (let t = 0; t < 300; t++) sim.step([EMPTY_CMD]);
    expect(sim.world.round).toBeGreaterThanOrEqual(1);
  });
  it('rejects files that are not maps', () => {
    expect(() => parseMap('{"hello":1}')).toThrow(/not a Groanyard map/);
  });
});

describe('gameplay rules', () => {
  it('rounds start, zombies spawn at windows, and the bot scores points', () => {
    const { sim } = run(42, 3000);
    expect(sim.world.round).toBeGreaterThanOrEqual(2);
    expect(sim.world.players[0].kills).toBeGreaterThan(5);
    expect(sim.world.players[0].score).toBeGreaterThan(300);
  });
  it('buying a door costs points, opens it, and opens up more windows', () => {
    const sim = Sim.create(buildLevel(houseMap()), 5), p = sim.world.players[0], door = sim.level.doors[0];
    const before = sim.world.winActive.filter(Boolean).length;
    p.x = door.cx - 40; p.y = door.cy; p.points = 2000;
    sim.step([makeCmd(0, 0, 0, false, true, false, false)]);
    expect(sim.world.doorsOpen[0]).toBe(true);
    expect(p.points).toBe(2000 - door.cost);
    expect(sim.world.winActive.filter(Boolean).length).toBeGreaterThan(before);
  });
  it('not enough points: nothing happens', () => {
    const sim = Sim.create(buildLevel(houseMap()), 5), p = sim.world.players[0], door = sim.level.doors[0];
    p.x = door.cx - 40; p.y = door.cy; p.points = 100;
    sim.step([makeCmd(0, 0, 0, false, true, false, false)]);
    expect(sim.world.doorsOpen[0]).toBe(false);
    expect(p.points).toBe(100);
  });
  it('walking up the stairs past the middle switches to the loft, and back down again', () => {
    const sim = Sim.create(buildLevel(farmMap()), 3), p = sim.world.players[0], s = sim.level.stairs[0];
    p.x = (s.x + s.w / 2) * CELL; p.y = (s.y + s.h) * CELL + 20;
    for (let t = 0; t < 60 && p.f === 0; t++) sim.step([makeCmd(0, -1, -1.57, false, false, false, false)]);
    expect(p.f).toBe(1);
    for (let t = 0; t < 60 && p.f === 1; t++) sim.step([makeCmd(0, 1, 1.57, false, false, false, false)]);
    expect(p.f).toBe(0);
  });
  it('perks, wall guns, power and the Overclocker work', () => {
    const sim = Sim.create(buildLevel(houseMap()), 8), w = sim.world, p = w.players[0];
    p.points = 50000;
    const at = (kind: string, ref = '') => sim.level.stations.find(s => s.kind === kind && (!ref || s.ref === ref))!;
    const press = (s: { x: number; y: number; f: number }) => { p.x = s.x; p.y = s.y + 0.1; p.f = s.f; sim.step([makeCmd(0, 0, 0, false, true, false, false)]); sim.step([makeCmd(0, 0, 0, false, false, false, false)]); };
    press(at('gun', 'longtom')); expect(p.weapons.map(x => x.id)).toContain('longtom');
    press(at('perk', 'ironhide')); expect(p.maxhp).toBe(D.player.ironHideHp);
    const rp = at('perk', 'rapidpulse'); press(rp); expect(p.perks.rapidpulse).toBeUndefined(); // needs power
    press(at('power')); expect(w.power).toBe(true);
    press(rp); expect(p.perks.rapidpulse).toBe(1);
    press(at('bench')); for (let t = 0; t < 100; t++) sim.step([EMPTY_CMD]);
    expect(p.weapons[p.cur].up).toBe(true);
  });
  it('Second Wind gets you back up once; without it the game ends', () => {
    const sim = Sim.create(buildLevel(houseMap()), 8), p = sim.world.players[0];
    p.perks.secondwind = 1; sim.hurtPlayer(p, 999, p.x + 10, p.y);
    expect(p.downed).toBe(true);
    for (let t = 0; t < 120; t++) sim.step([EMPTY_CMD]);
    expect(p.downed).toBe(false);
    expect(sim.world.mode).toBe('play');
    p.inv = 0; sim.hurtPlayer(p, 999, p.x + 10, p.y); sim.step([EMPTY_CMD]);
    expect(sim.world.mode).toBe('over');
  });
});

describe('zombie AI', () => {
  it('a zombie in a far room paths around walls and furniture to reach the player', () => {
    const sim = Sim.create(buildLevel(farmMap()), 11), w = sim.world, p = w.players[0];
    w.doorsOpen.fill(true); sim.updateReach(); w.navDirty = true;
    w.roundState = 'break'; w.breakT = 1e9; // no spawns from the director
    const silo = sim.level.stations.find(s => s.kind === 'bench')!;
    const z = sim.spawnZombie('walker')!; z.state = 'in'; z.x = silo.x; z.y = silo.y + 30; z.f = 0; z.speed = 120;
    const start = Math.hypot(z.x - p.x, z.y - p.y);
    let reached = false;
    for (let t = 0; t < 30 * 20 && !reached; t++) { sim.step([makeCmd(0, 0, 0, false, false, false, false)]); if (Math.hypot(z.x - p.x, z.y - p.y) < 45) reached = true; }
    expect(start).toBeGreaterThan(600);
    expect(reached).toBe(true);
  });
  it('a zombie on the loft comes down the stairs to the player', () => {
    const sim = Sim.create(buildLevel(farmMap()), 12), w = sim.world, p = w.players[0];
    w.roundState = 'break'; w.breakT = 1e9;
    const z = sim.spawnZombie('walker')!; const loftPerk = sim.level.stations.find(s => s.f === 1)!;
    z.state = 'in'; z.f = 1; z.x = loftPerk.x + 10; z.y = loftPerk.y + 10; z.speed = 120;
    let reached = false;
    for (let t = 0; t < 30 * 25 && !reached; t++) { sim.step([EMPTY_CMD]); if (z.f === 0 && Math.hypot(z.x - p.x, z.y - p.y) < 45) reached = true; }
    expect(reached).toBe(true);
  });
  it('zombies spread out (separation) instead of stacking on one spot', () => {
    const sim = Sim.create(buildLevel(houseMap()), 13), w = sim.world, p = w.players[0];
    w.roundState = 'break'; w.breakT = 1e9; p.inv = 1e9;
    for (let i = 0; i < 12; i++) { const z = sim.spawnZombie('walker')!; z.state = 'in'; z.x = p.x + 150 + (i % 3) * 2; z.y = p.y + (i % 4) * 2; z.speed = 80; }
    for (let t = 0; t < 30 * 6; t++) sim.step([EMPTY_CMD]);
    let worst = 0;
    for (const a of w.zombies) for (const b of w.zombies) if (a !== b) worst = Math.max(worst, (a.r + b.r) - Math.hypot(a.x - b.x, a.y - b.y));
    expect(worst).toBeLessThan(10);
  });
  it('the director keeps alive zombies under the cap and spreads windows', () => {
    const sim = Sim.create(buildLevel(houseMap()), 21), w = sim.world, p = w.players[0];
    p.inv = 1e9; w.doorsOpen.fill(true); sim.updateReach(); w.round = 14; sim.startRound(15);
    const used = new Set<number>(); let maxAlive = 0; let sawRelax = false;
    for (let t = 0; t < 30 * 60; t++) { sim.step([EMPTY_CMD]); maxAlive = Math.max(maxAlive, w.zombies.length); for (const z of w.zombies) if (z.win >= 0) used.add(z.win); if (w.dir.phase === 'relax') sawRelax = true; }
    expect(maxAlive).toBeLessThanOrEqual(D.director.maxAlive);
    expect(used.size).toBeGreaterThanOrEqual(6);
    expect(sawRelax).toBe(true);
  });
  it('flankers exist from round 3 on', () => {
    const sim = Sim.create(buildLevel(houseMap()), 31), w = sim.world;
    w.players[0].inv = 1e9; sim.startRound(6);
    let flank = 0; for (let t = 0; t < 30 * 30; t++) { sim.step([EMPTY_CMD]); flank = Math.max(flank, w.zombies.filter(z => z.flank).length); }
    expect(flank).toBeGreaterThan(0);
  });
});

describe('field of view', () => {
  it('walls block light', () => {
    const lv = buildLevel(houseMap()), sim = Sim.create(lv, 1), p = sim.world.players[0];
    const poly = visibility(p.x, p.y, 2000, CELL, (cx, cy) => sim.lightBlock(0, cx, cy), 90);
    let maxD = 0; for (let i = 0; i < poly.length; i += 2) maxD = Math.max(maxD, Math.hypot(poly[i] - p.x, poly[i + 1] - p.y));
    expect(maxD).toBeLessThan(700); // stays inside the start room, not the full 2000 radius
  });
});
