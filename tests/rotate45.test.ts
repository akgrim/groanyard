import { describe, it, expect } from 'vitest';
import { EditorModel, newMap } from '../src/editor/model';
import { buildLevel, parseMap, serializeMap } from '../src/sim';
import { turnProp, propSize, propArtRot, faceOf, PROP_DEFS } from '../src/sim/props';

describe('45° rotation (T)', () => {
  it('objects turn in 45° steps, save, and reach the game level', () => {
    const m = new EditorModel(newMap(12, 10));
    m.placeObject('perk', 5, 5);
    for (let i = 0; i < 3; i++) m.turnSel(1);
    expect(m.selItem().turn).toBe(3);
    m.turnSel(-1); expect(m.selItem().turn).toBe(2);
    for (let i = 0; i < 6; i++) m.turnSel(1);
    expect(m.selItem().turn).toBeUndefined(); // full circle
    m.turnSel(-1); expect(m.selItem().turn).toBe(7);
    const back = parseMap(JSON.parse(JSON.stringify(serializeMap(m.map))));
    expect(back.floors[0].objects.find(o => o.t === 'perk')!.turn).toBe(7);
    const lv = buildLevel(back);
    expect(lv.stations.find(s => s.kind === 'perk')!.turn).toBe(7);
  });
  it('free props step rot by 45° and the art turns with them', () => {
    const free = Object.keys(PROP_DEFS).find(k => !PROP_DEFS[k].faced)!;
    const p: any = { kind: free, x: 100, y: 100 };
    turnProp(p, 1); expect(p.rot).toBeCloseTo(Math.PI / 4);
    expect(propSize(p).rot).toBeCloseTo(Math.PI / 4);
    // art for the nearest face + the residual turn = the prop's real angle
    const FA: any = { s: 0, w: Math.PI / 2, n: Math.PI, e: -Math.PI / 2 };
    for (let i = 0; i < 8; i++) { turnProp(p, 1); const total = FA[faceOf(p)] + propArtRot(p); expect(Math.cos(total)).toBeCloseTo(Math.cos(p.rot || 0)); expect(Math.sin(total)).toBeCloseTo(Math.sin(p.rot || 0)); }
  });
  it('faced props step face and a diagonal, and collision turns with them', () => {
    const faced = Object.keys(PROP_DEFS).find(k => PROP_DEFS[k].faced)!;
    const p: any = { kind: faced, x: 100, y: 100, face: 's' };
    turnProp(p, 1); expect(p.diag).toBe(true); expect(propSize(p).rot).toBeCloseTo(Math.PI / 4); expect(propArtRot(p)).toBeCloseTo(Math.PI / 4);
    turnProp(p, 1); expect(p.diag).toBeUndefined(); expect(p.face).toBe('w');
    turnProp(p, -1); expect(p.face).toBe('s'); expect(p.diag).toBe(true);
    const m = newMap(8, 8); m.floors[0].props = [p];
    const back = parseMap(JSON.parse(JSON.stringify(serializeMap(m))));
    expect(back.floors[0].props![0].diag).toBe(true);
  });
});
