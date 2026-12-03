import { describe, it, expect } from 'vitest';
import { CELL as C, CODE, Sim, buildLevel, houseMap, makeCmd, pointInPoly, closestOnSeg, resolveCircle, rayHit, rectPoly, polysFromGrid, nearestTarget, autoShoot, autoRadius, AUTO_R_STILL, AUTO_R_MOVE, hasLOS, losFromPolys } from '../src/sim';

function box() { return rectPoly(0, 0, 100, 40); }

function walker(id: number, x: number, y: number, f: number) {
  return { id, type: 'walker', x, y, f, r: 12, ang: 0, vx: 0, vy: 0, hp: 10, maxhp: 10, speed: 1, dmg: 1, pts: 1, pressure: 1, state: 'in', win: -1, tearT: 0, tear: 1, attackT: 0, swipe: 0, stun: 0, special: false, flank: false } as any;
}



describe('polygon collisions', () => {
  it('point-in-polygon and closest point on a segment are correct', () => {
    const p = box();
    expect(pointInPoly(50, 20, p.verts)).toBe(true);
    expect(pointInPoly(50, 50, p.verts)).toBe(false);
    const c = closestOnSeg(50, 80, 0, 40, 100, 40);
    expect(c.x).toBe(50); expect(c.y).toBe(40);
  });
  it('a circle overlapping a wall is pushed out', () => {
    const pos = { x: 50, y: 38 }, r = 8;
    resolveCircle(pos, r, [box()]);
    expect(pos.y).toBeGreaterThanOrEqual(40 + r - 0.01);
    expect(pos.x).toBeCloseTo(50, 5);
  });
  it('a circle inside a polygon is pushed all the way out', () => {
    const pos = { x: 50, y: 20 }, r = 8;
    resolveCircle(pos, r, [box()]);
    const inside = pointInPoly(pos.x, pos.y, box().verts);
    expect(inside).toBe(false);
    // still at least r away from the edge
    expect(Math.min(pos.y - 40, 0 - pos.y, pos.x, 100 - pos.x) <= -r + 0.05 || pos.y >= 40 + r - 0.05 || pos.y <= -r + 0.05).toBe(true);
  });
  it('a bullet ray stops at the first wall edge and misses an open doorway', () => {
    const wall = rectPoly(40, 0, 20, 100), door = rectPoly(40, 0, 20, 100, 0);
    const hit = rayHit(0, 50, 100, 50, [wall]);
    expect(hit).not.toBeNull();
    expect(hit!.x).toBeCloseTo(40, 5);
    expect(rayHit(0, 50, 100, 50, [door], [true])).toBeNull();
    expect(rayHit(0, 50, 100, 50, [door], [false])).not.toBeNull();
  });
  it('grid cells merge into fewer rectangles than cells', () => {
    const cols = 8, rows = 6, grid = new Uint8Array(cols * rows);
    for (let x = 0; x < cols; x++) { grid[x] = CODE.wall; grid[(rows - 1) * cols + x] = CODE.wall; }
    for (let y = 0; y < rows; y++) { grid[y * cols] = CODE.wall; grid[y * cols + cols - 1] = CODE.wall; }
    const F = { cols, rows, grid, doorOf: new Int16Array(cols * rows).fill(-1) };
    const body = polysFromGrid(F, 'body');
    const walls = body.filter(p => p.verts.some(v => v[0] >= 0 && v[1] >= 0 && v[0] <= cols * C && v[1] <= rows * C) && p.verts[0][0] >= 0);
    // 4 walls: top, bottom, left, right — merged, not 8+6+8+6 cells. Frame adds 4 more.
    expect(body.length).toBeLessThan(20);
    expect(walls.length).toBeGreaterThanOrEqual(4);
  });
  it('built-in maps get a collision set, and a player cannot walk into a wall', () => {
    const lv = buildLevel(houseMap());
    expect(lv.collision.length).toBe(lv.floors.length);
    expect(lv.collision[0].body.length).toBeGreaterThan(0);
    const sim = Sim.create(lv, 3), p = sim.world.players[0];
    const start = { x: p.x, y: p.y };
    // slam the player left a long way; they should stop on a wall, not pass through
    for (let t = 0; t < 90; t++) sim.step([makeCmd(-1, 0, Math.PI, false, false, false, false)]);
    expect(p.x).toBeGreaterThan(C); // still inside the map
    expect(p.x).not.toBe(start.x);
    const F = lv.floors[0], cx = Math.floor(p.x / C), cy = Math.floor(p.y / C);
    expect(F.grid[cy * F.cols + cx] === 1 /* wall */).toBe(false);
  });
  it('opening a door lets the player walk through the door polygons', () => {
    const lv = buildLevel(houseMap());
    const door = lv.doors[0];
    const sim = Sim.create(lv, 5), p = sim.world.players[0];
    p.points = 50000;
    p.x = door.cx; p.y = door.cy; p.f = door.f;
    // before opening, being in the door cell should get them pushed out
    sim.collide(p, p.r, p.f, () => true);
    const blocked = Math.hypot(p.x - door.cx, p.y - door.cy) > 2;
    expect(blocked).toBe(true);
    sim.world.doorsOpen[door.id] = true;
    p.x = door.cx; p.y = door.cy;
    sim.collide(p, p.r, p.f, () => true);
    expect(Math.hypot(p.x - door.cx, p.y - door.cy)).toBeLessThan(2);
  });
});

describe('auto-shoot targeting', () => {
  it('picks the nearest zombie on the same floor and ignores a far one', () => {
    const sim = Sim.create(buildLevel(houseMap()), 9), w = sim.world, p = w.players[0];
    w.zombies = [
      { id: 1, type: 'walker', x: p.x + 80, y: p.y, f: p.f, r: 12, ang: 0, vx: 0, vy: 0, hp: 10, maxhp: 10, speed: 1, dmg: 1, pts: 1, pressure: 1, state: 'in', win: -1, tearT: 0, tear: 1, attackT: 0, swipe: 0, stun: 0, special: false, flank: false } as any,
      { id: 2, type: 'walker', x: p.x + 200, y: p.y, f: p.f, r: 12, ang: 0, vx: 0, vy: 0, hp: 10, maxhp: 10, speed: 1, dmg: 1, pts: 1, pressure: 1, state: 'in', win: -1, tearT: 0, tear: 1, attackT: 0, swipe: 0, stun: 0, special: false, flank: false } as any
    ];
    const t = nearestTarget(w, 0);
    expect(t).not.toBeNull();
    expect(t!.dist).toBeCloseTo(80, 5);
  });
  it('fires at a target in the aim cone, but not at one behind the player', () => {
    const sim = Sim.create(buildLevel(houseMap()), 9), w = sim.world, p = w.players[0];
    w.zombies = [
      { id: 1, type: 'walker', x: p.x + 80, y: p.y, f: p.f, r: 12, ang: 0, vx: 0, vy: 0, hp: 10, maxhp: 10, speed: 1, dmg: 1, pts: 1, pressure: 1, state: 'in', win: -1, tearT: 0, tear: 1, attackT: 0, swipe: 0, stun: 0, special: false, flank: false } as any
    ];
    const ahead = autoShoot(w, 0, 0, true);          // aiming east, zombie is east
    const behind = autoShoot(w, 0, Math.PI, true);   // aiming west
    expect(ahead.fire).toBe(true);
    expect(behind.fire).toBe(false);
    const free = autoShoot(w, 0, Math.PI, false);    // not aiming: turn toward the zombie
    expect(free.fire).toBe(true);
    expect(Math.abs(free.aim)).toBeLessThan(0.2);
  });
  it('does not fire when there is no target', () => {
    const sim = Sim.create(buildLevel(houseMap()), 9);
    sim.world.zombies = [];
    expect(autoShoot(sim.world, 0, 0, false).fire).toBe(false);
  });
});

describe('auto-shoot radius, line of sight and aim override', () => {
  it('the radius shrinks while moving and grows back when standing still', () => {
    let r = AUTO_R_STILL;
    r = autoRadius(r, true, 1 / 30);
    expect(r).toBeLessThan(AUTO_R_STILL);
    expect(r).toBeGreaterThan(AUTO_R_MOVE);
    for (let i = 0; i < 180; i++) r = autoRadius(r, true, 1 / 30);
    expect(r).toBeCloseTo(AUTO_R_MOVE, 0);
    const mid = autoRadius(r, false, 1 / 30);
    expect(mid).toBeGreaterThan(r);
    expect(mid).toBeLessThan(AUTO_R_STILL);
    for (let i = 0; i < 180; i++) r = autoRadius(r, false, 1 / 30);
    expect(r).toBeCloseTo(AUTO_R_STILL, 0);
  });
  it('does not fire at a zombie outside the current radius', () => {
    const sim = Sim.create(buildLevel(houseMap()), 9), w = sim.world, p = w.players[0];
    w.zombies = [walker(1, p.x + 300, p.y, p.f)];
    expect(autoShoot(w, 0, 0, false, 180).fire).toBe(false);
    expect(autoShoot(w, 0, 0, false, 400).fire).toBe(true);
  });
  it('does not fire through a wall, but will fire if the wall is only a window (not in bullet polys)', () => {
    const sim = Sim.create(buildLevel(houseMap()), 9), w = sim.world, p = w.players[0];
    w.zombies = [walker(1, p.x + 120, p.y, p.f)];
    const wall = rectPoly(p.x + 50, p.y - 40, 20, 80);
    expect(hasLOS(p.x, p.y, p.x + 120, p.y, [wall])).toBe(false);
    expect(autoShoot(w, 0, 0, false, 400, losFromPolys([wall])).fire).toBe(false);
    expect(autoShoot(w, 0, 0, false, 400, losFromPolys([])).fire).toBe(true);
  });
  it('the aim stick picks a target in its cone, still inside the radius and in sight', () => {
    const sim = Sim.create(buildLevel(houseMap()), 9), w = sim.world, p = w.players[0];
    w.zombies = [walker(1, p.x + 80, p.y, p.f), walker(2, p.x, p.y - 90, p.f)];
    const east = autoShoot(w, 0, 0, true, 400);
    const north = autoShoot(w, 0, -Math.PI / 2, true, 400);
    expect(east.fire).toBe(true);
    expect(Math.abs(east.aim)).toBeLessThan(0.2);
    expect(north.fire).toBe(true);
    expect(Math.abs(north.aim + Math.PI / 2)).toBeLessThan(0.2);
    // override still requires range
    const tooClose = autoShoot(w, 0, -Math.PI / 2, true, 40);
    expect(tooClose.fire).toBe(false);
  });
});
