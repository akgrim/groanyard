import { describe, it, expect } from 'vitest';
import { boxEntries, pickEntry, teddyChance, KINO_BOX_POOL, WAFFE_ID, wonderShare } from '../src/sim/box';
import { Sim, buildLevel, kenoMap, START_WEAPON } from '../src/sim';

const ctx = (round: number, over: any = {}) => ({ round, held: new Set<string>(), heldByAnyone: new Set<string>(), waffe: false, ...over });
function freq(round: number, n: number, over: any = {}) {
  const h = { rng: 12345 }, e = boxEntries(ctx(round, over)), c: Record<string, number> = {};
  for (let i = 0; i < n; i++) { const id = pickEntry(h, e)!; c[id] = (c[id] || 0) + 1; }
  return c;
}
describe('Kino der Toten box pool', () => {
  it('never offers the start gun, Kino wall guns, or the Waffe while locked', () => {
    const c = freq(12, 40000);
    for (const id of ['m1911', 'olympia', 'm14', 'mp5k', 'pm63', 'mpl', 'ak74u', 'm16', 'stakeout', WAFFE_ID, 'winters_growl']) expect(c[id] || 0).toBe(0);
    for (const id of KINO_BOX_POOL) expect(c[id] || 0).toBeGreaterThan(0);
  });
  it('rounds 1-4: every item is one equal entry', () => {
    const c = freq(2, 84000), each = 84000 / KINO_BOX_POOL.length;
    for (const id of KINO_BOX_POOL) expect(Math.abs(c[id] - each) / each).toBeLessThan(0.08);
  });
  it('wonder weapons take 15 % from round 5 and 20 % from round 10', () => {
    for (const [r, share] of [[6, 0.15], [14, 0.2]] as const) {
      const c = freq(r, 60000), w = (c.raygum || 0) + (c.thundergunk || 0);
      expect(Math.abs(w / 60000 - share)).toBeLessThan(0.012);
      expect(wonderShare(r)).toBe(share);
    }
  });
  it('excludes what you hold, and one-player weapons anyone holds', () => {
    const c = freq(6, 20000, { held: new Set(['aug', 'raygum']), heldByAnyone: new Set(['aug', 'raygum', 'thundergunk', 'crossbow']) });
    expect(c.aug || 0).toBe(0); expect(c.raygum || 0).toBe(0); expect(c.thundergunk || 0).toBe(0); expect(c.crossbow || 0).toBe(0);
    expect(c.python).toBeGreaterThan(0);
  });
  it('the Waffe joins the box (only) once unlocked', () => {
    const c = freq(12, 40000, { waffe: true });
    expect(c[WAFFE_ID]).toBeGreaterThan(0);
  });
  it('teddy bear follows the BO1 treasure_chest_should_move table', () => {
    expect([1, 2, 3].map(u => teddyChance(u, 0))).toEqual([0, 0, 0]);
    expect([4, 7].map(u => teddyChance(u, 0))).toEqual([0.15, 0.15]);
    expect(teddyChance(8, 0)).toBe(1);
    expect(teddyChance(8, 1)).toBe(0.3); expect(teddyChance(12, 2)).toBe(0.3); expect(teddyChance(13, 1)).toBe(0.5);
  });
});
describe('box in the real sim (Keno)', () => {
  it('first 3 pulls never move it, pull 8 at the first spot always does, Olympia never comes out', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const sim: any = Sim.create(buildLevel(kenoMap()), seed, 1), w = sim.world, p = w.players[0];
      w.round = 3; p.points = 1e7;
      const box = () => sim.level.stations[w.crate.station];
      let moved = -1;
      for (let pull = 1; pull <= 8 && moved < 0; pull++) {
        sim.doAction(p, { kind: 'crate', ref: box().id, cost: 0, can: true });
        expect(w.crate.uses).toBe(pull);
        for (let i = 0; i < 200 && w.crate.state === 'spin'; i++) sim.updateCrate();
        if (w.crate.state === 'flee') moved = pull;
        else { expect(w.crate.weapon).not.toBe('olympia'); expect(w.crate.weapon).not.toBe(START_WEAPON); w.crate.state = 'idle'; w.crate.owner = -1; }
      }
      expect(moved).toBeGreaterThanOrEqual(4); expect(moved).toBeLessThanOrEqual(8);
      for (let i = 0; i < 200 && w.crate.state === 'flee'; i++) sim.updateCrate();
      expect(w.crate.uses).toBe(0); expect(w.crate.moves).toBe(1);
    }
  });
});
