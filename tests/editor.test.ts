import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { EditorModel, newMap, gridFromImageData, legendOf } from '../src/editor/model';
import { Sim, buildLevel, parseMap, unrle, makeCmd, CELL, CODE, WEAPONS } from '../src/sim';

const POCKETOS_JS = '/workspace/pocketos-zombies/app/js/';
const FIXTURE = readFileSync(new URL('./fixtures/pocketos-house.json', import.meta.url), 'utf8');

/** The real PocketOS editor code (maps.js), loaded with a stub window, to prove files go both ways. */
function pocketos() {
  const g: any = globalThis;
  g.window = g.window || {};
  g.document = g.document || { createElement: () => ({ getContext: () => null, toDataURL: () => '' }) };
  const req = createRequire(import.meta.url);
  for (const f of ['data.js', 'maps.js']) { const p = req.resolve(POCKETOS_JS + f); delete req.cache[p]; req(p); }
  return g.window.GY.Maps;
}

/** Synthetic collision picture: walled 12x10 room, window on the left wall, door in a middle wall, stairs, player start. */
function picture(cellPx = 8) {
  const cols = 12, rows = 10, W = cols * cellPx, H = rows * cellPx, d = new Uint8ClampedArray(W * H * 4).fill(255);
  const cell = (cx: number, cy: number, rgb: number[]) => { for (let y = cy * cellPx; y < (cy + 1) * cellPx; y++) for (let x = cx * cellPx; x < (cx + 1) * cellPx; x++) { const o = (y * W + x) * 4; d[o] = rgb[0]; d[o + 1] = rgb[1]; d[o + 2] = rgb[2]; } };
  const RED = [255, 0, 0], GREEN = [0, 255, 0], BLUE = [0, 0, 255], YEL = [255, 255, 0], CYAN = [0, 255, 255];
  for (let x = 1; x <= 10; x++) { cell(x, 1, RED); cell(x, 8, RED); }
  for (let y = 1; y <= 8; y++) { cell(1, y, RED); cell(10, y, RED); cell(6, y, RED); }
  cell(1, 4, GREEN); cell(1, 5, GREEN);          // window in the outer wall (2 cells -> one window)
  cell(6, 4, BLUE);                               // door in the middle wall
  cell(8, 3, YEL); cell(8, 4, YEL);               // stairs (2 tall)
  cell(3, 4, CYAN);                               // player start
  d[3] = 255;
  return { width: W, height: H, data: d, cols, rows, cellPx };
}

describe('editor: import', () => {
  it('opens a real PocketOS editor export with everything intact', () => {
    const src = JSON.parse(FIXTURE), m = EditorModel.fromJSON(FIXTURE), f0 = m.map.floors[0];
    expect(m.map.floors.length).toBe(2);
    expect(f0.windows.length).toBe(src.floors[0].windows.length);
    expect(f0.doors.map(d => [d.name, d.cost])).toEqual(src.floors[0].doors.map((d: any) => [d.name, d.cost]));
    expect(f0.objects).toEqual(src.floors[0].objects);
    expect(f0.stairs[0]).toMatchObject({ x: 3, y: 3, w: 2, h: 3, dir: 'n', to: 1 });
    expect(Array.from(f0.cells)).toEqual(Array.from(unrle(src.floors[0].cells, f0.cols * f0.rows)));
    expect(m.warnings()).toEqual([]);
  });
  it('reads a colour collision picture: walls, windows, doors, stairs, start', () => {
    const p = picture(), m = new EditorModel(newMap(4, 4));
    m.map.cellPx = p.cellPx;
    const n = m.importCollision(p), f = m.floor();
    expect([f.cols, f.rows]).toEqual([12, 10]);
    expect(n.window).toBe(2); expect(n.door).toBe(1); expect(n.stairs).toBe(2);
    expect(f.windows.length).toBe(1);
    expect(f.windows[0].dir).toBe('w');               // outside is away from the player start
    expect(f.doors.length).toBe(1); expect(f.doors[0].cost).toBe(750);
    expect(f.stairs.length).toBe(1); expect(f.stairs[0]).toMatchObject({ x: 8, y: 3, w: 1, h: 2, dir: 'n' });
    expect(m.doorLinks()[0]).toEqual(['Area 1', 'Area 2']);
    expect(f.cells[4 * 12 + 3]).toBe(CODE.pspawn);
  });
  it('anti-aliased edges and odd colours still read as the nearest legend colour or walkable', () => {
    const img = { width: 2, height: 1, data: new Uint8ClampedArray([240, 20, 15, 255, 30, 30, 30, 255]) };
    const g = gridFromImageData(img, 1, legendOf(null));
    expect(Array.from(g.cells)).toEqual([CODE.wall, CODE.walk]);
  });
  it('changing a legend colour re-reads the picture', () => {
    const p = picture(), m = new EditorModel(newMap(4, 4)); m.map.cellPx = p.cellPx; m.importCollision(p);
    expect(m.counts().wall).toBeGreaterThan(20);
    m.setLegend('wall', '#123456');
    expect(m.counts().wall).toBe(0);
    m.setLegend('wall', '#ff0000');
    expect(m.counts().wall).toBeGreaterThan(20);
  });
});

describe('editor: round trip', () => {
  it('export then import gives the same map', () => {
    const a = EditorModel.fromJSON(FIXTURE), j1 = a.toJSON(), b = EditorModel.fromJSON(j1), j2 = b.toJSON();
    expect(j2).toBe(j1);
    const src = JSON.parse(FIXTURE), out = JSON.parse(j1);
    for (const k of ['format', 'version', 'name', 'cellPx']) expect(out[k]).toEqual(src[k]);
    expect(out.legend).toMatchObject(src.legend); // old maps gain new legend keys (AA invis) with defaults
    out.floors.forEach((f: any, i: number) => {
      const s = src.floors[i];
      expect(f.cells).toBe(s.cells); expect(f.objects).toEqual(s.objects); expect(f.windows).toEqual(s.windows); expect(f.stairs).toEqual(s.stairs);
      expect(f.doors.map((d: any) => ({ cells: d.cells, cost: d.cost, name: d.name }))).toEqual(s.doors);
    });
  });
  // needs the PocketOS app source next to this project; skipped elsewhere (e.g. on GitHub)
  it.skipIf(!existsSync(POCKETOS_JS + 'maps.js'))('the PocketOS editor reads our export (files go both ways)', () => {
    const M = pocketos(), m = EditorModel.fromJSON(FIXTURE);
    m.placeObject('bench', 4, 4); m.placeStairs(20, 3, 21, 5, 'e', 1);
    const back = M.parse(m.toJSON());
    expect(back.floors.length).toBe(2);
    expect(back.floors[0].objects.some((o: any) => o.t === 'bench' && o.x === 4 && o.y === 4)).toBe(true);
    expect(back.floors[0].stairs.some((s: any) => s.x === 20 && s.dir === 'e' && s.to === 1)).toBe(true);
  });
  it("this floor's collision PNG reads back to the same cells", () => {
    const m = EditorModel.fromJSON(FIXTURE), before = Array.from(m.floor().cells);
    const img = m.collisionImageData();
    const m2 = new EditorModel(newMap(4, 4)); m2.map.cellPx = m.map.cellPx; m2.importCollision(img);
    expect(Array.from(m2.floor().cells)).toEqual(before);
  });
  it('the game builds and plays a map made in the editor', () => {
    const p = picture(), m = new EditorModel(newMap(4, 4)); m.map.cellPx = p.cellPx; m.importCollision(p);
    m.placeObject('gun', 4, 2); m.placeObject('perk', 4, 7); m.placeObject('power', 8, 7); m.placeObject('crate', 9, 2); m.placeObject('zspawn', 0, 0);
    const sim = Sim.create(buildLevel(parseMap(m.toJSON())), 5);
    for (let t = 0; t < 300; t++) sim.step([makeCmd(0, 0, 0, false, false, false, false)]);
    expect(sim.world.tick).toBe(300);
    expect(sim.level.stations.filter(s => s.kind === 'gun').length).toBe(1);
  });
});

describe('editor: placing objects', () => {
  it('wall guns, perk machines and Pack-a-Lunch get sensible defaults and editable prices', () => {
    const m = new EditorModel(newMap(10, 10));
    const gi = m.placeObject('gun', 2, 2), g = m.floor().objects[gi];
    expect(g).toMatchObject({ t: 'gun', weapon: 'longtom', x: 2, y: 2 });
    m.setProp('weapon', 'buzzline'); expect(g.cost).toBe(WEAPONS.buzzline.cost); expect(g.ammo).toBe(Math.ceil(WEAPONS.buzzline.cost! / 2));
    m.setProp('cost', 1234); m.setProp('ammo', 99); expect([g.cost, g.ammo]).toEqual([1234, 99]);
    const t = m.floor().objects[m.placeObject('perk', 3, 3)]; m.setProp('power', true); expect(t.power).toBe(true);
    expect(m.floor().objects[m.placeObject('bench', 4, 4)]).toMatchObject({ t: 'bench', power: true });
    m.placeObject('crate', 4, 4); // same cell replaces
    expect(m.floor().objects.filter(o => o.x === 4 && o.y === 4).map(o => o.t)).toEqual(['crate']);
    expect(m.placeObject('gun', 99, 99)).toBe(-1);
  });
  it('there is only one player start, across all floors', () => {
    const m = new EditorModel(newMap(10, 10)); m.placeObject('pspawn', 1, 1); m.addFloor(); m.placeObject('pspawn', 5, 5);
    expect(m.map.floors.flatMap(f => f.objects).filter(o => o.t === 'pspawn').length).toBe(1);
    expect(m.playerSpawn()).toEqual({ x: 5.5, y: 5.5, f: 1 });
  });
  it('select, move, rotate and delete', () => {
    const p = picture(), m = new EditorModel(newMap(4, 4)); m.map.cellPx = p.cellPx; m.importCollision(p);
    m.sel = m.hitTest(1, 4); expect(m.sel).toEqual({ kind: 'window', i: 0 });
    m.rotateSel(); expect(m.floor().windows[0].dir).toBe('n');
    m.sel = m.hitTest(6, 4); expect(m.sel!.kind).toBe('door');
    expect(m.moveSel(0, 1)).toBe(true); m.changed();
    expect(m.floor().doors[0].cells).toEqual([[6, 5]]); expect(m.floor().cells[4 * 12 + 6]).toBe(0);
    m.sel = m.hitTest(6, 5); m.deleteSel(); m.changed();
    expect(m.floor().doors.length).toBe(0);
    m.placeObject('power', 2, 2); expect(m.moveSel(-5, 0)).toBe(false); expect(m.moveSel(1, 0)).toBe(true);
    expect(m.floor().objects[0]).toMatchObject({ x: 3, y: 2 });
  });
  it('auto-grouping keeps window directions and door prices when you paint more cells', () => {
    const m = new EditorModel(newMap(10, 10));
    m.paint(0, 3, 'window'); m.changed(); m.sel = { kind: 'window', i: 0 }; m.setProp('dir', 'e');
    m.paint(0, 4, 'window'); m.paint(5, 5, 'door'); m.changed(); m.sel = { kind: 'door', i: 0 }; m.setProp('cost', 2500); m.setProp('name', 'Barn');
    m.paint(5, 6, 'door', 1); m.changed();
    expect(m.floor().windows).toEqual([{ cells: [[0, 3], [0, 4]], dir: 'e' }]);
    expect(m.floor().doors[0]).toMatchObject({ cost: 2500, name: 'Barn' }); expect(m.floor().doors[0].cells.length).toBe(2);
    m.paint(0, 3, 'walk', 2); m.changed(); expect(m.floor().windows.length).toBe(0); // erase brush
  });
  it('undo and redo', () => {
    const m = new EditorModel(newMap(10, 10));
    m.push(); m.paint(2, 2, 'wall'); m.changed();
    m.push(); m.placeObject('gun', 5, 5); m.changed();
    expect(m.undo()).toBe(true); expect(m.floor().objects.length).toBe(0); expect(m.floor().cells[22]).toBe(CODE.wall);
    expect(m.undo()).toBe(true); expect(m.floor().cells[22]).toBe(0);
    expect(m.undo()).toBe(false);
    m.redo(); m.redo(); expect(m.floor().objects.length).toBe(1);
    m.push(); m.paint(1, 1, 'wall'); expect(m.redoStack.length).toBe(0);
  });
});

describe('editor: stairs and floors', () => {
  it('placing stairs adds a second floor and the game walks between them', () => {
    const m = new EditorModel(newMap(14, 14));
    m.placeObject('pspawn', 7, 11);
    const si = m.placeStairs(6, 4, 8, 8, 'n'); m.changed(false);
    expect(m.map.floors.length).toBe(2);
    expect(m.floor().stairs[si]).toMatchObject({ x: 6, y: 4, w: 3, h: 5, dir: 'n', to: 1, manual: true });
    expect(m.floor().cells[4 * 14 + 6]).toBe(CODE.stairs);
    m.regroup(); expect(m.floor().stairs.length).toBe(1); // regrouping does not duplicate them
    const lvl = buildLevel(parseMap(m.toJSON()));
    expect(lvl.stairs.length).toBe(1);
    const sim = Sim.create(lvl, 9), p = sim.world.players[0], s = lvl.stairs[0];
    p.x = (s.x + s.w / 2) * CELL; p.y = (s.y + s.h) * CELL + 20; p.f = 0;
    for (let t = 0; t < 90 && p.f === 0; t++) sim.step([makeCmd(0, -1, -1.57, false, false, false, false)]);
    expect(p.f).toBe(1);
  });
  it('yellow cells on the upper floor under existing stairs are a landing, not new stairs', () => {
    const m = new EditorModel(newMap(10, 10)); m.placeStairs(2, 2, 2, 4, 'n'); m.setFloor(1);
    m.paint(2, 2, 'stairs'); m.paint(2, 3, 'stairs'); m.changed();
    expect(m.floor().stairs.length).toBe(0);
  });
  it('removing a floor drops stairs that led to it and renumbers the rest', () => {
    const m = new EditorModel(newMap(10, 10)); m.addFloor('B', false); m.addFloor('C', false);
    m.placeStairs(1, 1, 1, 2, 'n', 1); m.placeStairs(5, 1, 5, 2, 'n', 2);
    m.removeFloor(1);
    expect(m.map.floors.map(f => f.name)).toEqual(['Ground floor', 'C']);
    expect(m.map.floors[0].stairs.map(s => s.to)).toEqual([1]);
  });
  it('warns about stairs that lead nowhere and maps with no zombie entry', () => {
    const m = new EditorModel(newMap(10, 10)); m.placeStairs(1, 1, 1, 2, 'n', 1); m.map.floors[0].stairs[0].to = 99; // same floor is allowed now (X); an unknown floor still warns
    const w = m.warnings().join(' ');
    expect(w).toMatch(/player start/); expect(w).toMatch(/zombies will have nowhere/); expect(w).toMatch(/lead nowhere/);
  });
});
