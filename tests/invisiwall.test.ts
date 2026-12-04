import { describe, it, expect } from 'vitest';
import { Sim } from '../src/sim/sim';
import { buildLevel } from '../src/sim/level';
import { menuRoomMap } from '../src/sim/menuRoom';
import { CODE } from '../src/sim/map';
import { polysFromGrid } from '../src/sim/collide';
import { PAINT_CODES } from '../src/editor/model';

/* AA (Dec 4, Artur): Invisiwall = collision only, blocks players, zombies and bullets, never drawn. */
describe('Invisiwall (AA)', () => {
  it('blocks walking and bullets like a wall, and is in the Wall palette group', () => {
    const map = menuRoomMap(); const f = map.floors[0];
    const i = 7 * f.cols + 3; f.cells[i] = CODE.invis;
    const lv = buildLevel(map), sim = Sim.create(lv, 1), F = lv.floors[0];
    const j = F.grid.findIndex(v => v === CODE.invis);
    expect(j).toBeGreaterThan(-1);
    expect(sim.pWalk(F, j)).toBe(false);
    expect(sim.bulletStop(F, j)).toBe(true);
    const bodyN = polysFromGrid(F as any, 'body').length, bullN = polysFromGrid(F as any, 'bullet').length;
    f.cells[i] = CODE.walk; const F2 = buildLevel(map).floors[0];
    expect(polysFromGrid(F2 as any, 'bullet').length).toBeLessThan(bullN + 0); // the invis cell added a bullet blocker
    expect(polysFromGrid(F2 as any, 'body').length).toBeLessThanOrEqual(bodyN);
    expect(PAINT_CODES.indexOf('invis')).toBe(PAINT_CODES.indexOf('wall') + 1);
  });
});
