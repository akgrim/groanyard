/* V: every map entity the sim knows can be placed with the editor model and shows up in the built (TEST) level. */
import { describe, it, expect } from 'vitest';
import { EditorModel, newMap } from '../src/editor/model';
import { buildLevel, parseMap, serializeMap, CODE } from '../src/sim';

describe('V: editor entity inventory', () => {
  it('places every entity type and the TEST level contains each one', () => {
    const m = new EditorModel(newMap(40, 30)), f = m.floor();
    for (let x = 0; x < 40; x++) { f.cells[x] = CODE.wall; f.cells[29 * 40 + x] = CODE.wall; }
    for (let y = 0; y < 30; y++) { f.cells[y * 40] = CODE.wall; f.cells[y * 40 + 39] = CODE.wall; }
    for (let y = 1; y < 29; y++) f.cells[y * 40 + 20] = CODE.wall; // a dividing wall
    m.paint(20, 10, 'window', 1); m.paint(20, 20, 'door', 1);
    m.changed(true);
    const d = m.floor().doors[0]; d.cost = 750; d.power = false;
    const wall = (x: number) => m.wallSpot(x, 0)!; // tap the top wall
    const put = (t: any, x: number, y: number, extra: any = {}) => expect(m.placeObject(t, x, y, extra)).toBeGreaterThanOrEqual(0);
    put('gun', wall(3).x, wall(3).y, { weapon: 'longtom', cost: 600 });
    put('nade', wall(5).x, wall(5).y); put('clay', wall(7).x, wall(7).y); put('howie', wall(9).x, wall(9).y);
    put('perk', 4, 5, { perk: 'ironhide', cost: 2500, turn: 2 }); put('bench', 8, 5); put('crate', 12, 5); put('crate', 26, 5); put('power', 16, 5);
    put('trap', 4, 10, { span: 3 }); put('trap', 4, 14, { kind: 'fire' }); put('trap', 4, 18, { kind: 'turret', span: 1 });
    put('tel', 25, 10); put('pad', 30, 10); put('pad', 30, 20); put('pit', 34, 25); put('side', 36, 25);
    put('egg', 10, 25); put('feel', 12, 25); put('pspawn', 2, 2); put('zspawn', 37, 2);
    m.paint(37, 27, 'zspawn', 1); // spawn zone
    let ti = m.floor().objects.findIndex(o => o.t === 'tel'); m.linkPad(0, ti, 0, 30, 10); m.linkPad(0, ti, 0, 30, 20);
    m.placeStairs(25, 25, 26, 27);
    m.placeProp('lamp', 15 * 40, 15 * 40, true); m.placeProp('couch', 10 * 40, 15 * 40, true);
    m.changed(true);
    const lv = buildLevel(parseMap(JSON.parse(JSON.stringify(serializeMap(m.map)))));
    const kinds = lv.stations.map(s => s.kind);
    for (const k of ['gun', 'nade', 'clay', 'howie', 'perk', 'bench', 'crate', 'power']) expect(kinds, k).toContain(k);
    expect(lv.stations.filter(s => s.kind === 'crate').length).toBe(2);
    expect(lv.stations.find(s => s.kind === 'gun')!.wall).toBeTruthy();
    expect(lv.stations.find(s => s.kind === 'perk')!.turn).toBe(2);
    expect(lv.traps.map(t => t.kind || 'electric').sort()).toEqual(['electric', 'fire', 'turret']);
    expect(lv.teleStage).toBeTruthy(); expect(lv.telePads.length).toBe(2);
    expect(lv.pit).toBeTruthy(); expect(lv.sideSpot).toBeTruthy();
    expect(lv.eggs.length).toBe(1); expect(lv.feels.length).toBe(1);
    expect(lv.windows.length).toBeGreaterThanOrEqual(1);
    expect(lv.doors.some(dd => dd.cost === 750)).toBe(true);
    expect(lv.stairs.length).toBe(1); expect(lv.floors.length).toBe(2);
    expect(lv.zspawns.length).toBeGreaterThanOrEqual(1);
    expect(Math.floor(lv.pspawn.x / 40)).toBe(2);
    expect(lv.props[0].map(p => p.kind).sort()).toEqual(['couch', 'lamp']);
  });
});
