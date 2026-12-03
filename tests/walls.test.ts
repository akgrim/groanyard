import { describe, it, expect } from 'vitest';
import { buildLevel, CODE } from '../src/sim';
import { kenoMap, KENO_ROOMS } from '../src/sim/keno';
import { menuRoomMap, MENU_ROOM, MENU_CHAIR, newMenuState, menuTick, ARM_NEED } from '../src/sim/menuRoom';
import { Sim, EMPTY_CMD } from '../src/sim';
import { insideMask } from '../src/game/floorArt';

const BLOCK = new Set<number>([CODE.wall, CODE.window, CODE.door, CODE.stairs]);

function sealed(map: ReturnType<typeof kenoMap>) {
  const lv = buildLevel(map);
  lv.floors.forEach((F, fi) => {
    const inside = insideMask(lv, fi);
    let count = 0;
    for (let cy = 0; cy < F.rows; cy++) for (let cx = 0; cx < F.cols; cx++) {
      const i = cy * F.cols + cx; if (!inside[i]) continue; count++;
      expect(cx > 0 && cy > 0 && cx < F.cols - 1 && cy < F.rows - 1, `floor ${fi} inside cell ${cx},${cy} on the map edge`).toBe(true);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const j = (cy + dy) * F.cols + cx + dx, v = F.grid[j];
        // an inside cell may only touch inside cells, walls, windows, doors or stairs: never open floor outside
        if (!inside[j]) expect(BLOCK.has(v), `floor ${fi} ${cx},${cy} bleeds into ${cx + dx},${cy + dy} (code ${v})`).toBe(true);
      }
    }
    expect(count).toBeGreaterThan(20);
  });
}

describe('walls are one cell thick and every room is closed', () => {
  it('Keno: rooms that face each other are split by exactly one wall cell', () => {
    for (const rooms of KENO_ROOMS) for (const a of rooms) for (const b of rooms) {
      if (a === b) continue;
      const ox = a.r.x0 <= b.r.x1 && b.r.x0 <= a.r.x1, oy = a.r.y0 <= b.r.y1 && b.r.y0 <= a.r.y1;
      if (ox && b.r.y0 > a.r.y1) expect(b.r.y0 - a.r.y1 - 1, `${a.name} / ${b.name}`).not.toBe(2);
      if (oy && b.r.x0 > a.r.x1) expect(b.r.x0 - a.r.x1 - 1, `${a.name} / ${b.name}`).not.toBe(2);
    }
  });
  it('Keno: each room is ringed by wall, window, door or stairs cells', () => {
    const map = kenoMap();
    KENO_ROOMS.forEach((rooms, fi) => {
      const F = map.floors[fi];
      const inRoom = (x: number, y: number) => rooms.some(o => x >= o.r.x0 && x <= o.r.x1 && y >= o.r.y0 && y <= o.r.y1);
      for (const { name, r } of rooms) for (let y = r.y0 - 1; y <= r.y1 + 1; y++) for (let x = r.x0 - 1; x <= r.x1 + 1; x++) {
        const ring = x < r.x0 || x > r.x1 || y < r.y0 || y > r.y1;
        if (!ring || inRoom(x, y)) continue;
        expect(BLOCK.has(F.cells[y * F.cols + x]), `${name} ring ${x},${y}`).toBe(true);
      }
    });
  });
  it('Keno: no walkable inside cell bleeds into the void or the yard', () => sealed(kenoMap()));
  it('Keno: every window opens onto somewhere (no windows buried in solid wall)', () => {
    const lv = buildLevel(kenoMap());
    for (const w of lv.windows) {
      const F = lv.floors[w.f], cx = Math.floor(w.cx / 40), cy = Math.floor(w.cy / 40);
      const around = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) => F.grid[(cy + dy) * F.cols + cx + dx]);
      expect(around.filter(v => v === CODE.walk || v === CODE.zspawn).length, `window ${w.f}:${cx},${cy}`).toBeGreaterThanOrEqual(2);
    }
  });
  it('menu interrogation room: one-cell walls, sealed, chair inside', () => {
    const map = menuRoomMap();
    const F = map.floors[0], r = MENU_ROOM;
    for (let y = r.y0 - 1; y <= r.y1 + 1; y++) for (let x = r.x0 - 1; x <= r.x1 + 1; x++) {
      const ring = x < r.x0 || x > r.x1 || y < r.y0 || y > r.y1;
      const v = F.cells[y * F.cols + x];
      expect(v, `${x},${y}`).toBe(ring ? CODE.wall : CODE.walk);
    }
    sealed(map);
    expect(map.floors[0].props!.some(p => p.kind === 'strap_chair')).toBe(true);
  });
});

describe('menu room level', () => {
  it('starts strapped in the chair; both arms must wiggle free, one arm is not enough', () => {
    const s = newMenuState(); const base = { mx: 0, my: 0, use: false, x: MENU_CHAIR.x, y: MENU_CHAIR.y };
    for (let i = 0; i < ARM_NEED * 2; i++) menuTick(s, { ...base, left: i % 2 ? 1 : -1, right: 0 });
    expect(s.mode).toBe('strapped'); expect(s.free).toEqual([true, false]);
    let last: string | null = null;
    for (let i = 0; i < ARM_NEED; i++) last = menuTick(s, { ...base, left: 0, right: i % 2 ? 1 : -1 });
    expect(last).toBe('free'); expect(s.mode).toBe('free');
  });
  it('holding one direction does not count as wiggling', () => {
    const s = newMenuState();
    for (let i = 0; i < 100; i++) menuTick(s, { left: 1, right: 1, mx: 0, my: 0, use: false, x: 0, y: 0 });
    expect(s.mode).toBe('strapped'); expect(s.arms).toEqual([1, 1]);
  });
  it('USE sits him down only next to the chair, and only on the press', () => {
    const s = newMenuState(); s.mode = 'free';
    expect(menuTick(s, { left: 0, right: 0, mx: 0, my: 0, use: true, x: MENU_CHAIR.x + 120, y: MENU_CHAIR.y })).toBe(null);
    expect(menuTick(s, { left: 0, right: 0, mx: 0, my: 0, use: true, x: MENU_CHAIR.x + 10, y: MENU_CHAIR.y })).toBe(null); // still held: not a new press
    expect(menuTick(s, { left: 0, right: 0, mx: 0, my: 0, use: false, x: MENU_CHAIR.x + 10, y: MENU_CHAIR.y })).toBe(null);
    expect(menuTick(s, { left: 0, right: 0, mx: 0, my: 0, use: true, x: MENU_CHAIR.x + 10, y: MENU_CHAIR.y })).toBe('sit');
    expect(s.mode).toBe('seated');
    expect(menuTick(s, { left: 0, right: 0, mx: 1, my: 0, use: false, x: MENU_CHAIR.x, y: MENU_CHAIR.y })).toBe('stand');
  });
  it('runs in the real sim: he walks with normal collision and never leaves the room; no zombies ever', () => {
    const lv = buildLevel(menuRoomMap()), sim = Sim.create(lv, 5, 1), w = sim.world, p = w.players[0];
    expect(Math.hypot(p.x - MENU_CHAIR.x, p.y - MENU_CHAIR.y)).toBeLessThan(2);
    const r = MENU_ROOM;
    for (let t = 0; t < 30 * 40; t++) {
      w.roundState = 'break'; w.breakT = 99;
      const a = (Math.floor(t / 45) * 1.3) % (Math.PI * 2);
      sim.step([{ ...EMPTY_CMD, mx: Math.round(Math.cos(a) * 100), my: Math.round(Math.sin(a) * 100), aim: Math.round(a * 1000) }]);
      expect(p.x).toBeGreaterThan(r.x0 * 40); expect(p.x).toBeLessThan((r.x1 + 1) * 40);
      expect(p.y).toBeGreaterThan(r.y0 * 40); expect(p.y).toBeLessThan((r.y1 + 1) * 40);
    }
    expect(w.zombies.length).toBe(0); expect(w.round).toBe(0);
    expect(Math.hypot(p.x - MENU_CHAIR.x, p.y - MENU_CHAIR.y)).toBeGreaterThan(30); // he really moved
  });
});
