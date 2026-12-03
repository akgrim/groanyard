import { describe, it, expect } from 'vitest';
import { Sim } from '../src/sim/sim';
import { buildLevel } from '../src/sim/level';
import { houseMap, kenoMap, BUILTIN_MAPS } from '../src/sim/maps';
import { D, perkCost, PERKS, BOX_COST, PAP_COST } from '../src/sim/data';
import { PRESET_GUNS } from '../src/sim/weapons';
import { rollBox, defaultBox, pickOtherBox } from '../src/sim/box';
import { expandCells, paintSub, fineLogic, SUB } from '../src/sim/subgrid';
import { CELL as C, CODE } from '../src/sim';
import { buildCollision } from '../src/sim/collide';
import { swapLayer } from '../src/editor/layers';

describe('BO1-style health, counts, delay, prices', () => {
  const sim = Sim.create(buildLevel(houseMap()), 1);
  it('health is 150 + 100 through round 9, then ×1.1 from 950', () => {
    const expectHp = [0, 150, 250, 350, 450, 550, 650, 750, 850, 950, 1045, 1150, 1265, 1391, 1530];
    // round 12: floor(950*1.1^3)=1264.5 -> 1264; wiki lists 1264. Some tables say 1265.
    expect(sim.zombieHp(1)).toBe(150);
    expect(sim.zombieHp(9)).toBe(950);
    expect(sim.zombieHp(10)).toBe(1045);
    expect(sim.zombieHp(20)).toBe(2710);
    expect(sim.zombieHp(30)).toBe(7030);
  });
  it('solo zombie count follows the wiki early-round and post-10 formulas', () => {
    expect(sim.roundCount(1, 1)).toBe(6);
    expect(sim.roundCount(2, 1)).toBe(8);
    expect(sim.roundCount(3, 1)).toBe(13);
    expect(sim.roundCount(4, 1)).toBe(18);
    expect(sim.roundCount(5, 1)).toBe(24);
    expect(sim.roundCount(10, 1)).toBe(33);
    expect(sim.roundCount(20, 1)).toBe(60);
    expect(sim.roundCount(30, 1)).toBe(105);
  });
  it('spawn delay starts at 2s and is ×0.95 per round, floored at 0.08', () => {
    expect(sim.spawnDelay(1)).toBeCloseTo(2, 5);
    expect(sim.spawnDelay(2)).toBeCloseTo(1.9, 5);
    expect(sim.spawnDelay(64)).toBeCloseTo(0.08, 3);
    expect(sim.spawnDelay(80)).toBe(0.08);
  });
  it('perk, box and Pack-a-Lunch prices match the roster', () => {
    expect(perkCost('ironhide', 1)).toBe(2500);
    expect(perkCost('quickhands', 1)).toBe(3000);
    expect(perkCost('rapidpulse', 1)).toBe(2000);
    expect(perkCost('secondwind', 1)).toBe(500);
    expect(perkCost('secondwind', 2)).toBe(1500);
    expect(BOX_COST).toBe(950);
    expect(PAP_COST).toBe(5000);
    expect(PERKS.ironhide.name).toMatch(/Jugger-Nog/);
    expect(PERKS.quickhands.name).toMatch(/Speedy Cola/);
    expect(PERKS.rapidpulse.name).toMatch(/Double Tapioca/);
    expect(PERKS.secondwind.name).toMatch(/Quick Re-Vive/);
  });
  it('wonder weapons use spoof names, not official titles', () => {
    const names = Object.values(PRESET_GUNS).map(g => g.name + ' ' + g.up).join(' | ');
    expect(names).toMatch(/Ray Gum/);
    expect(names).toMatch(/Thunder Gunk/);
    expect(names).toMatch(/Wunderwaffle/);
    expect(names).not.toMatch(/Ray Gun[^G]|Thundergun|Wunderwaffe|Pack-a-Punch|Juggernog|Speed Cola|Double Tap[^i]/);
  });
});

describe('mystery box rolls', () => {
  it('is deterministic for a seed and relocates to a different spot', () => {
    const guns = ['m14', 'mp5k', 'raygum'];
    const cfg = defaultBox();
    cfg.weights = { m14: 10, mp5k: 10, raygum: 10 };
    cfg.teddyMinUses = 100;
    const h = { rng: 12345 };
    const a = rollBox(h, cfg, 0, guns, true);
    const h2 = { rng: 12345 };
    const b = rollBox(h2, cfg, 0, guns, true);
    expect(a).toEqual(b);
    expect(a.type).toBe('gun');
    const spots = [{ id: 1 }, { id: 2 }, { id: 3 }];
    const h3 = { rng: 99 };
    const next = pickOtherBox(h3, spots, 2);
    expect(next).not.toBe(2);
    expect([1, 3]).toContain(next);
  });
  it('can roll a teddy bear after the minimum uses', () => {
    const cfg = defaultBox();
    cfg.teddyMinUses = 0;
    cfg.teddyChance = 1;
    const r = rollBox({ rng: 1 }, cfg, 5, ['m14'], true);
    expect(r).toEqual({ type: 'teddy' });
  });
});

describe('sub-block collision', () => {
  it('a half-cell wall blocks a body that a full walk cell would not', () => {
    const cols = 4, rows = 4;
    const cells = new Uint8Array(cols * rows);
    const sub = expandCells(cells, cols, rows);
    // paint the right half of cell (1,1) as wall
    paintSub(sub, cols, rows, 1 * C + C * 0.6, 1 * C + C * 0.5, 4, CODE.wall);
    const doorOf = new Int16Array(cols * rows).fill(-1);
    const fine = fineLogic(sub, cols, rows, doorOf);
    const col = buildCollision([fine], C / SUB)[0];
    const painted = [...fine.grid].filter(v => v === CODE.wall).length;
    expect(painted).toBe(16); // half-cell = 4×4 sub-cells
    const left = fine.grid[(1 * SUB + 5) * fine.cols + (1 * SUB + 1)];
    const right = fine.grid[(1 * SUB + 5) * fine.cols + (1 * SUB + 6)];
    expect(left).toBe(CODE.walk);
    expect(right).toBe(CODE.wall);
    expect(col.body.length).toBeGreaterThan(0);
  });
});

describe('editor layer swap', () => {
  it('remembers the last tool on each layer', () => {
    const a = swapLayer('logic', 'place', { paint: 'paint', logic: 'select' });
    expect(a.layer).toBe('paint');
    expect(a.tool).toBe('paint');
    expect(a.mem.logic).toBe('place');
    const b = swapLayer(a.layer, 'pan', a.mem);
    expect(b.layer).toBe('logic');
    expect(b.tool).toBe('place');
  });
});

describe('Keno der Toten', () => {
  it('is the default map and includes every machine', () => {
    expect(BUILTIN_MAPS[0].id).toBe('keno');
    const lv = buildLevel(kenoMap());
    expect(lv.floors.length).toBe(2);
    expect(lv.windows.length).toBeGreaterThanOrEqual(2);
    expect(lv.doors.length).toBeGreaterThanOrEqual(5);
    expect(lv.stairs.length).toBeGreaterThanOrEqual(1);
    const kinds = lv.stations.map(s => s.kind);
    expect(kinds).toContain('gun');
    expect(kinds).toContain('perk');
    expect(kinds).toContain('power');
    expect(kinds).toContain('bench');
    expect(kinds.filter(k => k === 'crate').length).toBeGreaterThanOrEqual(4);
    expect(lv.pspawn.f).toBe(0);
  });
});
