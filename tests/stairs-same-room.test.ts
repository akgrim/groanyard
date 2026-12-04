/* X: a staircase can lead to the same room it starts in (Artur: "from room x to room x", for looks). */
import { describe, it, expect } from 'vitest';
import { EditorModel, newMap } from '../src/editor/model';
import { buildLevel, parseMap, serializeMap, CODE, CELL as C } from '../src/sim';
import { Sim } from '../src/sim/sim';

describe('X: same-room stairs', () => {
  it('saves, gives no warning, and works as normal stairs that keep you on the same floor', () => {
    const m = new EditorModel(newMap(16, 12));
    m.placeObject('pspawn', 2, 2);
    m.placeStairs(6, 4, 7, 7, 'n', 0); // destination = this floor
    m.changed(true);
    const s = m.floor().stairs.find(q => q.x === 6)!;
    expect(s.to).toBe(0);
    expect(m.warnings().some(w => /lead nowhere/.test(w))).toBe(false);
    const lv = buildLevel(parseMap(JSON.parse(JSON.stringify(serializeMap(m.map)))));
    expect(lv.stairs.length).toBe(1);
    expect(lv.stairs[0].to).toBe(0);
    const F = lv.floors[0];
    expect(F.grid[5 * F.cols + 6]).toBe(CODE.stairs); // walkable stairs
    const sim = Sim.create(lv, 1);
    for (let y = 4 * C + 2; y < 8 * C; y += 6) expect(sim.stairCross(6.5 * C, y, 0)).toBe(0);
  });
});
