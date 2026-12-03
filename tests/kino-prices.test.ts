import { describe, it, expect } from 'vitest';
import { WEAPONS, upgradedDef, UPGRADED_AMMO_COST } from '../src/sim/data';
import { kenoMap } from '../src/sim/keno';
import { buildLevel } from '../src/sim/level';

// BO1 Kino der Toten wall prices (CoD wiki Kino der Toten page via the 3 Dec research drop); ammo is half the price,
// upgraded ammo 4500.
const KINO: Record<string, number> = { olympia: 500, m14: 500, mp5k: 1000, pm63: 1000, mpl: 1000, ak74u: 1200, m16: 1200, stakeout: 1500 };
describe('Kino wall prices', () => {
  it('gun costs match Kino', () => { for (const [id, c] of Object.entries(KINO)) expect(WEAPONS[id].cost, id).toBe(c); });
  it('every Keno wall buy charges the Kino price and half for ammo', () => {
    const lv = buildLevel(kenoMap()), guns = lv.stations.filter(s => s.kind === 'gun');
    expect(guns.length).toBeGreaterThanOrEqual(8);
    for (const s of guns) { expect(s.cost, s.ref).toBe(KINO[s.ref]); expect(s.ammo, s.ref).toBe(KINO[s.ref] / 2); }
    expect(UPGRADED_AMMO_COST).toBe(4500);
  });
});
describe('Olympia damage', () => {
  it('is doubled, base and Pack-a-Lunch (was 25 x8 pellets, PaP 40)', () => {
    expect(WEAPONS.olympia.dmg).toBe(50);
    expect(upgradedDef(WEAPONS.olympia).dmg).toBe(80);
    expect(WEAPONS.olympia.pellets).toBe(8);
  });
});
