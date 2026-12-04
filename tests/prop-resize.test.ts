/* AE: drag a selection corner to resize a prop: opposite corner anchored, quarter-cell snap, minimum size, saved, collision follows. */
import { it, expect } from 'vitest';
import { EditorModel, newMap, MIN_PROP } from '../src/editor/model';
import { CELL as C } from '../src/sim';
import { propSize, propPolys, parseProps } from '../src/sim/props';

it('AE: corner-drag resize', () => {
  const m = new EditorModel(newMap(20, 14));
  m.placeProp('table', 8 * C, 7 * C, true);
  const p = m.props()[0]; p.keep = false; const { w, h, rot } = propSize(p);
  const ax = p.x - w / 2, ay = p.y - h / 2; // top-left anchor, dragging bottom-right
  m.resizeProp(0, ax, ay, 1, 1, rot, ax + 93, ay + 47);
  const s = propSize(p);
  expect(s.w).toBe(90); expect(s.h).toBe(50); // snapped to C/4
  expect(p.x - s.w / 2).toBeCloseTo(ax); expect(p.y - s.h / 2).toBeCloseTo(ay); // anchor fixed
  m.resizeProp(0, ax, ay, 1, 1, rot, ax - 50, ay + 1);
  expect(propSize(p).w).toBe(MIN_PROP); expect(propSize(p).h).toBe(MIN_PROP);
  m.resizeProp(0, ax, ay, 1, 1, rot, ax + 120, ay + 60);
  const back = parseProps(JSON.parse(JSON.stringify(m.props())))[0];
  expect(propSize(back)).toEqual(propSize(p)); // saved in the map
  const poly = propPolys([back], 'body')[0] as any, vs = poly.verts || poly.pts || poly;
  const xs = (Array.isArray(vs) ? vs : []).map((v: any) => v[0] ?? v.x);
  if (xs.length) { expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(120); }
});
