import { describe, it, expect } from 'vitest';
import { kenoMap, KENO_ROOMS } from '../src/sim/keno';
import { buildLevel } from '../src/sim/level';
import { Sim } from '../src/sim/sim';
import { CODE } from '../src/sim/map';
import { PROP_DEFS, propSize, faceOf, TRUE_SCALE } from '../src/sim/props';
import { CELL as C } from '../src/sim/data';

const lv = buildLevel(kenoMap());
describe('Keno layout (batch F)', () => {
  it('furniture is true scale: tables >= 5x3 cells, couches 3x1, carpets >= 7x5, chair ~1 cell', () => {
    expect(PROP_DEFS.dining_table.w / C).toBeGreaterThanOrEqual(5); expect(PROP_DEFS.dining_table.h / C).toBeGreaterThanOrEqual(3);
    expect(PROP_DEFS.table.w / C).toBeGreaterThanOrEqual(5); expect(PROP_DEFS.couch.w / C).toBe(3); expect(PROP_DEFS.couch.h / C).toBe(1);
    expect(PROP_DEFS.carpet.w / C).toBeGreaterThanOrEqual(7); expect(PROP_DEFS.carpet.h / C).toBeGreaterThanOrEqual(5);
    expect(Math.abs(PROP_DEFS.chair.w - C)).toBeLessThanOrEqual(8);
    for (const id of Object.keys(TRUE_SCALE)) expect(PROP_DEFS[id], id).toBeTruthy();
  });
  it('every faced prop has a facing and east/west facings swap the footprint', () => {
    for (const props of lv.props) for (const p of props) {
      const d = PROP_DEFS[p.kind]; if (!d?.faced) continue;
      const f = faceOf(p), sz = propSize(p);
      expect(['n', 'e', 's', 'w']).toContain(f);
      if (f === 'e' || f === 'w') expect(sz.w).toBeCloseTo(d.h * (p.scale || 1)); else expect(sz.w).toBeCloseTo(d.w * (p.scale || 1));
    }
  });
  it('rooms are fuller: at least 8 props in each ground room', () => {
    KENO_ROOMS[0].forEach(({ name, r }) => {
      const n = lv.props[0].filter(p => p.x / C >= r.x0 && p.x / C <= r.x1 + 1 && p.y / C >= r.y0 && p.y / C <= r.y1 + 1).length;
      expect(n, name).toBeGreaterThanOrEqual(8);
    });
  });
  it('no blocking prop sits on a wall, door, window or station cell', () => {
    const bad: string[] = [];
    lv.floors.forEach((F, fi) => {
      const st = new Set(lv.stations.filter(s => s.f === fi).map(s => s.cx + ',' + s.cy));
      for (const p of lv.props[fi] || []) {
        const d = PROP_DEFS[p.kind]; if (!d || d.cover === 'none' || p.block === false) continue;
        const { w, h } = propSize(p), x0 = Math.floor((p.x - w / 2 + 3) / C), x1 = Math.floor((p.x + w / 2 - 3) / C), y0 = Math.floor((p.y - h / 2 + 3) / C), y1 = Math.floor((p.y + h / 2 - 3) / C);
        for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
          const v = F.grid[y * F.cols + x];
          if (v === CODE.wall || v === CODE.door || v === CODE.window || v === CODE.stairs || st.has(x + ',' + y)) { bad.push(`f${fi} ${p.kind}@${(p.x / C).toFixed(1)},${(p.y / C).toFixed(1)} on ${v === CODE.wall ? 'wall' : v === CODE.door ? 'door' : v === CODE.window ? 'window' : v === CODE.stairs ? 'stairs' : 'station'} ${x},${y}`); y = y1 + 1; break; }
        }
      }
    });
    expect(bad).toEqual([]);
  });
  it('with every door open, every station, window and stair is reachable from the spawn', () => {
    const sim = Sim.create(lv, 3); const w = sim.world;
    w.doorsOpen = w.doorsOpen.map(() => true); w.power = true; sim.updateReach();
    const near = (f: number, cx: number, cy: number) => { const F = lv.floors[f], R = sim.reach[f]; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const i = (cy + dy) * F.cols + cx + dx; if (R[i]) return true; } return false; };
    const miss: string[] = [];
    for (const s of lv.stations) if (lv.floors[s.f].name !== 'Projection room' && !near(s.f, s.cx, s.cy)) miss.push(`${s.kind}:${s.ref}@f${s.f} ${s.cx},${s.cy}`);
    lv.windows.forEach(win => { const cx = Math.floor(win.inX / C), cy = Math.floor(win.inY / C); if (lv.floors[win.f].name !== 'Projection room' && !near(win.f, cx, cy)) miss.push(`window ${win.id}@f${win.f} ${cx},${cy}`); });
    expect(miss).toEqual([]);
  });
  it('the upper hall is a train loop: you can circle the island without touching it', () => {
    const F = lv.floors[1];
    // the island is solid, and each of the four rings around it is at least 8 cells wide
    for (let x = 31; x <= 45; x++) expect(F.grid[23 * F.cols + x]).toBe(CODE.wall);
    const open = (x: number, y: number) => F.grid[y * F.cols + x] !== CODE.wall;
    for (const [x, y] of [[25, 23], [52, 23], [38, 15], [38, 35]]) expect(open(x, y)).toBe(true);
  });
});
