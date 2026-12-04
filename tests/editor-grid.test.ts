import { describe, it, expect } from 'vitest';
import { EditorModel } from '../src/editor/model';
import { parseMap, buildLevel, CELL as C, CODE, SUB, subI, expandCells, repairLogic, fineLogic } from '../src/sim';

const walkAt = (lv: any, fi: number, cx: number, cy: number) => {
  const F = lv.floors[fi], s = F.navCell, i = Math.floor((cy * C + C / 2) / s) * F.navCols + Math.floor((cx * C + C / 2) / s);
  return !!F.navWalk[i];
};

describe('editor sub-grid layout (B: invisible walls, C: paint bars)', () => {
  it('whole-cell wall paint lands only on the painted cell in TEST', () => {
    const m = new EditorModel();
    m.paint(10, 7, 'wall');
    const lv = buildLevel(parseMap(m.toJSON()));
    expect(walkAt(lv, 0, 10, 7)).toBe(false);
    // every other cell around stays walkable (the old row-major write leaked walls into neighbours)
    for (let y = 2; y < 14; y++) for (let x = 2; x < 26; x++) if (!(x === 10 && y === 7)) expect(walkAt(lv, 0, x, y), `${x},${y}`).toBe(true);
  });
  it('erase leaves no wall behind', () => {
    const m = new EditorModel();
    m.fillRect(4, 4, 12, 9, 'wall'); m.syncLogicCells?.();
    m.fillRect(4, 4, 12, 9, 'walk');
    const f = m.floor();
    expect([...f.logicSub!].some(v => v === CODE.wall)).toBe(false);
    const lv = buildLevel(parseMap(m.toJSON()));
    for (let y = 4; y <= 9; y++) for (let x = 4; x <= 12; x++) expect(walkAt(lv, 0, x, y)).toBe(true);
  });
  it('resize keeps walls where they were', () => {
    const m = new EditorModel();
    m.paint(3, 5, 'wall');
    m.resizeFloor(40, 30);
    const f = m.floor(), fine = fineLogic(f.logicSub!, f.cols, f.rows, new Int16Array(f.cols * f.rows).fill(-1));
    expect(fine.grid[(5 * SUB + 4) * fine.cols + 3 * SUB + 4]).toBe(CODE.wall);
    expect(f.logicSub!.filter(v => v === CODE.wall).length).toBe(SUB * SUB);
  });
  it('old saves with scattered walls are repaired on load', () => {
    const cols = 10, rows = 8, cells = new Uint8Array(cols * rows), sub = expandCells(cells, cols, rows);
    sub[subI(cols, 6, 2, 3, 0)] = CODE.wall; // a stray wall fragment in an empty cell
    expect(repairLogic(sub, cells, cols, rows)).toBe(1);
    expect(sub.some(v => v)).toBe(false);
  });
  it('a painted cell is one contiguous 8x8 block of its texture id', () => {
    const m = new EditorModel();
    m.paintTexWorld(5 * C + 1, 3 * C + 1, 8, 7);
    const f = m.floor(), i0 = subI(f.cols, 5, 3, 0, 0);
    expect([...f.paintSub!.slice(i0, i0 + SUB * SUB)].every(v => v === 7)).toBe(true);
    expect(f.paintSub!.filter(v => v === 7).length).toBe(SUB * SUB);
  });
});
