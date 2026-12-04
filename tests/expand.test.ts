import { describe, it, expect } from 'vitest';
import { EditorModel } from '../src/editor/model';
import { parseMap, serializeMap, buildLevel, Sim, expandMap, chunkOf, EXPAND_DIRS, CELL as C, CODE, SUB, subI, EMPTY_CMD } from '../src/sim';

function sample() {
  const m = new EditorModel();
  m.addFloor('Upstairs', false);
  m.paint(5, 5, 'wall'); m.paint(6, 5, 'window');
  m.paintTexWorld(8 * C + 1, 3 * C + 1, 8, 4);
  const f = m.floor();
  f.objects.push({ t: 'pspawn', x: 10, y: 10 }, { t: 'perk', x: 12, y: 4, perk: 'ironhide', cost: 2500 });
  f.props = [{ kind: 'table', x: 9 * C, y: 9 * C }];
  f.traps = [{ x: 3, y: 8, dir: 'e', span: 3, cost: 1000 }];
  f.stairs.push({ x: 14, y: 6, w: 2, h: 1, dir: 'n', to: 1, manual: true });
  m.regroup(0);
  return m;
}

describe('U: expand the map in any direction', () => {
  for (const dir of EXPAND_DIRS) it(`grows ${dir} by one map-sized chunk and keeps everything in place`, () => {
    const m = sample(), map = m.map, c0 = map.floors[0].cols, r0 = map.floors[0].rows;
    const r = expandMap(map, dir)!;
    expect(r).toBeTruthy();
    const f = map.floors[0];
    expect(f.cols).toBe(c0 + (dir.includes('e') || dir.includes('w') ? c0 : 0));
    expect(f.rows).toBe(r0 + (dir.includes('n') || dir.includes('s') ? r0 : 0));
    for (const fl of map.floors) { expect(fl.cols).toBe(f.cols); expect(fl.rows).toBe(f.rows); expect(fl.cells.length).toBe(f.cols * f.rows); }
    const { ox, oy } = r;
    expect(f.cells[(5 + oy) * f.cols + 5 + ox]).toBe(CODE.wall);
    expect(f.logicSub![subI(f.cols, 5 + ox, 5 + oy, 3, 3)]).toBe(CODE.wall);
    expect(f.paintSub![subI(f.cols, 8 + ox, 3 + oy, 0, 0)]).toBe(4);
    expect(f.objects.find(o => o.t === 'pspawn')).toMatchObject({ x: 10 + ox, y: 10 + oy });
    expect(f.props![0]).toMatchObject({ x: (9 + ox) * C, y: (9 + oy) * C });
    expect(f.traps![0]).toMatchObject({ x: 3 + ox, y: 8 + oy });
    expect(f.stairs[0]).toMatchObject({ x: 14 + ox, y: 6 + oy });
    expect(f.windows.some(w => w.cells.some(([x, y]) => x === 6 + ox && y === 5 + oy))).toBe(true);
    // the new area is empty, walkable ground
    const nx = dir.includes('w') ? 1 : dir.includes('e') ? f.cols - 2 : 1, ny = dir.includes('n') ? 1 : dir.includes('s') ? f.rows - 2 : 1;
    expect(f.cells[ny * f.cols + nx]).toBe(CODE.walk);
  });
  it('steps stay one original-map size even after several expansions', () => {
    const m = sample(), map = m.map, c0 = map.floors[0].cols;
    expandMap(map, 'e'); expandMap(map, 'w'); expandMap(map, 'e');
    expect(map.floors[0].cols).toBe(c0 * 4);
    expect(chunkOf(map).cols).toBe(c0);
  });
  it('saves, loads, builds collision + pathfinding and plays (TEST) on the new bounds', () => {
    const m = sample(); expandMap(m.map, 'nw');
    const text = serializeMap(m.map), back = parseMap(text);
    expect(back.floors[0].cols).toBe(m.map.floors[0].cols);
    expect(back.chunk).toEqual(m.map.chunk);
    const lv = buildLevel(back), F = lv.floors[0];
    expect(F.navCols * F.navCell).toBeCloseTo(F.cols * C, 0);
    // wall cell moved with the shift is solid; a cell in the new north-west chunk is walkable
    const at = (cx: number, cy: number) => !!F.navWalk[Math.floor((cy * C + C / 2) / F.navCell) * F.navCols + Math.floor((cx * C + C / 2) / F.navCell)];
    const ox = m.map.chunk!.cols, oy = m.map.chunk!.rows;
    expect(at(5 + ox, 5 + oy)).toBe(false);
    expect(at(3, 3)).toBe(true);
    const sim = Sim.create(lv, 3);
    expect(sim.world.players[0].x).toBeCloseTo((10 + ox) * C + C / 2, -1);
    for (let i = 0; i < 300; i++) sim.step([{ ...EMPTY_CMD }]);
    expect(sim.world.mode).toBe('play');
  });
  it('refuses to grow past 512 cells', () => {
    const m = sample(); let n = 0; while (expandMap(m.map, 'e') && n < 100) n++;
    expect(m.map.floors[0].cols).toBeLessThanOrEqual(512);
  });
});
