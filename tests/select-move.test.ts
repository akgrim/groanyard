/* Z: the Select tool moves props and placed objects, singly or as a group. */
import { describe, it, expect } from 'vitest';
import { EditorModel, newMap } from '../src/editor/model';
import { CODE, CELL as C } from '../src/sim';

function setup() {
  const m = new EditorModel(newMap(20, 14)), f = m.floor();
  for (let x = 0; x < 20; x++) f.cells[x] = CODE.wall; // top wall
  m.placeProp('couch', 5 * C, 8 * C, true);
  m.placeObject('perk', 3, 5); m.placeObject('gun', 6, 1); m.sel = null;
  return m;
}
describe('Z: select and move', () => {
  it('drags a prop snapped to the 1/8 grid, or free', () => {
    const m = setup(); m.sel = { kind: 'prop', i: 0 };
    const st = m.groupStart();
    m.push(); expect(m.dragGroup(st, 13, 7)).toBe(true);
    const p = m.props()[0], g = C / 8;
    expect(p.x % g).toBe(0); expect(p.y % g).toBe(0); expect(p.x).toBe(5 * C + 15); expect(p.y).toBe(8 * C + 5);
    m.dragGroup(st, 13, 7, true); expect(p.x).toBe(5 * C + 13); expect(p.y).toBe(8 * C + 7);
    m.undo(); expect(m.props()[0].x).toBe(5 * C); // one undo step
  });
  it('moves a mixed group together; objects step whole cells', () => {
    const m = setup();
    m.setGroup([{ kind: 'prop', i: 0 }, { kind: 'obj', i: 0 }]);
    m.dragGroup(m.groupStart(), 2 * C + 3, C - 2);
    expect(m.floor().objects[0]).toMatchObject({ x: 5, y: 6 });
    expect(m.props()[0].x).toBe(7 * C + 5); // 2C+3 snapped to 5/8 step
  });
  it('wall-only items stay on walls', () => {
    const m = setup(); m.sel = { kind: 'obj', i: 1 }; // the wall gun at (6,1)
    m.dragGroup(m.groupStart(), 0, 5 * C); // into open floor: refused
    expect(m.floor().objects[1]).toMatchObject({ x: 6, y: 1 });
    m.dragGroup(m.groupStart(), 3 * C, 0); // along the wall: fine
    expect(m.floor().objects[1]).toMatchObject({ x: 9, y: 1 });
  });
  it('arrow nudge, shift-click toggle, marquee, duplicate and delete', () => {
    const m = setup();
    m.sel = { kind: 'prop', i: 0 }; m.nudge(1, 0); expect(m.props()[0].x).toBe(5 * C + C / 8);
    m.nudge(0, 1, true); expect(m.props()[0].y).toBe(9 * C);
    m.sel = { kind: 'obj', i: 0 }; m.nudge(0, -1); expect(m.floor().objects[0].y).toBe(4);
    m.sel = null; m.toggleSel({ kind: 'obj', i: 0 }); m.toggleSel({ kind: 'prop', i: 0 }); expect(m.group().length).toBe(2);
    m.toggleSel({ kind: 'obj', i: 0 }); expect(m.group()).toEqual([{ kind: 'prop', i: 0 }]);
    const box = m.inRect(0, 2 * C, 20 * C, 14 * C); // everything below the wall row
    expect(box.map(q => q.kind).sort()).toEqual(['obj', 'prop']);
    m.setGroup(box);
    expect(m.duplicateGroup()).toBe(2);
    expect(m.floor().objects.filter(o => o.t === 'perk').length).toBe(2); expect(m.props().length).toBe(2);
    expect(m.deleteGroup()).toBe(true);
    expect(m.floor().objects.filter(o => o.t === 'perk').length).toBe(1); expect(m.props().length).toBe(1);
  });
  it('a locked layer can be left out of a marquee', () => {
    const m = setup();
    const only = m.inRect(0, 0, 20 * C, 14 * C, () => false, true);
    expect(only).toEqual([{ kind: 'prop', i: 0 }]);
  });
});
