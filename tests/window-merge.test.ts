import { describe, it, expect } from 'vitest';
import { Sim } from '../src/sim/sim';
import { buildLevel } from '../src/sim/level';
import { menuRoomMap } from '../src/sim/menuRoom';
import { CODE } from '../src/sim/map';

/* AB (Dec 4, Artur): side-by-side windows are one stretched window: one board count, one attack point
   (the middle), rebuildable from anywhere along the inside edge. */
describe('merged windows (AB)', () => {
  it('three cells on one wall = one window, repairable from its end', () => {
    const map = menuRoomMap(), f = map.floors[0];
    const cells: [number, number][] = [[4, 1], [5, 1], [6, 1]];
    for (const [x, y] of cells) f.cells[y * f.cols + x] = CODE.window;
    (f as any).windows = [{ cells, dir: 'n' }];
    const lv = buildLevel(map);
    expect(lv.windows.length).toBe(1);
    expect(lv.windows[0].half).toBe(40);
    const sim = Sim.create(lv, 1), w = sim.world, p = w.players[0];
    w.winActive[0] = true; w.boards[0] = 0;
    p.x = 4.5 * 40; p.y = 2.5 * 40; // inside, under the left end cell, 2 cells from the middle
    const pr = sim.prompt(p);
    expect(pr && pr.kind).toBe('window');
  });
});
