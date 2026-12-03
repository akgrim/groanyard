import { describe, it, expect } from 'vitest';
import { kenoMap } from '../src/sim/keno';
import { buildLevel } from '../src/sim/level';
import { CODE } from '../src/sim/map';
import { BUILTIN_MAPS } from '../src/sim/maps';

function checkLevel(lv: ReturnType<typeof buildLevel>) {
  const guns = lv.stations.filter(s => s.kind === 'gun');
  for (const s of guns) {
    expect(s.wall, `gun ${s.ref} has a wall`).toBeTruthy();
    const F = lv.floors[s.f], d = { n: [0, -1], s: [0, 1], w: [-1, 0], e: [1, 0] }[s.wall!]!;
    const at = (x: number, y: number) => F.grid[y * F.cols + x];
    expect([CODE.walk, CODE.pspawn]).toContain(at(s.cx, s.cy));
    expect(at(s.cx + d[0], s.cy + d[1]), `${s.ref} backs onto a wall`).toBe(CODE.wall);
    // pinned to the wall face, not the middle of the cell
    const fx = s.x / 40 - (s.cx + 0.5), fy = s.y / 40 - (s.cy + 0.5);
    expect(Math.sign(Math.round(fx * 10))).toBe(d[0]); expect(Math.sign(Math.round(fy * 10))).toBe(d[1]);
  }
  const cells = new Set(guns.map(s => s.f + ':' + s.cx + ',' + s.cy));
  expect(cells.size).toBe(guns.length);
  return guns.length;
}
describe('wall buys hang on walls', () => {
  it('every Keno wall buy is on a wall segment facing into the room', () => {
    expect(checkLevel(buildLevel(kenoMap()))).toBeGreaterThanOrEqual(6);
  });
  it('the built-in maps too', () => {
    for (const m of BUILTIN_MAPS) checkLevel(buildLevel(m.make()));
  });
});
