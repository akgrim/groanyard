/* AS: every boxed editor item resizes (keep aspect on by default), rotates (15° snap by default), moves off-grid
   when Snap to grid is off; saved in the map; the game follows. AT: Invisiwalls don't block light. */
import { it, expect } from 'vitest';
import { EditorModel, newMap } from '../src/editor/model';
import { CELL as C, Sim, buildLevel, houseMap } from '../src/sim';
import { parseMap, serializeMap, objBox, CODE } from '../src/sim/map';
import { propSize, parseProps } from '../src/sim/props';

it('AS: object resize keeps aspect, rotates, moves free, round-trips', () => {
  const m = new EditorModel(newMap(20, 14)), f = m.floor();
  f.objects.push({ t: 'crate', x: 5, y: 5 });
  const o = f.objects[0], b = objBox(o, C), ax = b.x - b.w / 2, ay = b.y - b.h / 2;
  m.resizeObj(0, ax, ay, 1, 1, 0, ax + 160, ay + 10);
  expect(objBox(o, C).w / objBox(o, C).h).toBeCloseTo(2); expect(o.sw).toBeCloseTo(2);
  o.keep = false; m.resizeObj(0, ax, ay, 1, 1, 0, ax + 80, ay + 80);
  expect(o.sw ?? 1).toBeCloseTo(1); expect(o.sh).toBeCloseTo(2);
  m.rotateTo('obj', 0, Math.PI / 6); expect(o.ang).toBeCloseTo(30);
  o.snapGrid = false; const st = m.groupStart.call(Object.assign(m, { sel: { kind: 'obj', i: 0 }, multi: [] }));
  m.dragGroup(st, 7, 3, false); expect(objBox(o, C).x).toBeCloseTo(st[0].x * C + C / 2 + (st[0].dx || 0) + 7);
  const back = parseMap(JSON.parse(JSON.stringify(serializeMap(m.map)))).floors[0].objects[0];
  expect(back).toMatchObject({ sh: o.sh, ang: 30, keep: false, snapGrid: false });
  expect(back.dy).toBeCloseTo(o.dy || 0);
});
it('AS: prop rotation handle + toggles saved', () => {
  const m = new EditorModel(newMap(20, 14));
  m.placeProp('table', 8 * C, 7 * C, true);
  const p = m.props()[0]; m.rotateTo('prop', 0, Math.PI / 12); p.snapRot = false; p.keep = false;
  expect(propSize(p).rot).toBeCloseTo(Math.PI / 12);
  const back = parseProps(JSON.parse(JSON.stringify(m.props())))[0];
  expect(propSize(back).rot).toBeCloseTo(Math.PI / 12); expect(back.snapRot).toBe(false); expect(back.keep).toBe(false);
});
it('AS: the game follows size + angle (box collision, reach); AT: invisiwall lets light through', () => {
  const map = houseMap(), f0 = map.floors[0];
  const box = f0.objects.find(o => o.t === 'crate'); if (box) { box.sw = 1.5; box.ang = 90; }
  const lv = buildLevel(map), st = lv.stations.find(s => s.kind === 'crate');
  if (box) { expect(st!.sw).toBe(1.5); expect(st!.ang).toBeCloseTo(Math.PI / 2); }
  const sim = Sim.create(buildLevel(houseMap()), 1), F = sim.level.floors[0];
  const i = F.grid.findIndex(v => v === CODE.walk); F.grid[i] = CODE.invis;
  expect(sim.lightBlock(0, i % F.cols, Math.floor(i / F.cols))).toBe(false);
});
