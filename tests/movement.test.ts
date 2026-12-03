import { describe, it, expect } from 'vitest';
import { Sim, buildLevel, kenoMap, EMPTY_CMD, DT } from '../src/sim';
import { stepVelocity, MOVE_ACCEL_S, MOVE_DECEL_S, shapeStick, STICK_DEADZONE } from '../src/sim/move';
import { TRAP_PLAYER_DPS, TRAP_SHOCK_SLOW, trapCenter } from '../src/sim/traps';

describe('movement ramp', () => {
  it('reaches full speed in about 80 ms (not instantly, not floaty)', () => {
    let v: [number, number] = [0, 0], t = 0; while (v[0] < 190 - 1e-6 && t < 1) { v = stepVelocity(v[0], v[1], 190, 0, 190, DT); t += DT; }
    expect(t).toBeGreaterThanOrEqual(MOVE_ACCEL_S - DT); expect(t).toBeLessThanOrEqual(MOVE_ACCEL_S + DT + 1e-9); expect(t).toBeGreaterThan(DT); expect(t).toBeLessThan(0.11);
  });
  it('stops in about 70 ms', () => {
    let v: [number, number] = [190, 0], t = 0; while (v[0] > 1e-6 && t < 1) { v = stepVelocity(v[0], v[1], 0, 0, 190, DT); t += DT; }
    expect(t).toBeGreaterThan(DT - 1e-9); expect(t).toBeLessThanOrEqual(MOVE_DECEL_S + DT + 1e-9);
  });
  it('reversing is quick but never a teleport', () => {
    let v: [number, number] = [190, 0], n = 0; while (v[0] > -190 + 1e-6 && n < 60) { v = stepVelocity(v[0], v[1], -190, 0, 190, DT); n++; }
    expect(n / 30).toBeLessThan(0.3); expect(n).toBeGreaterThan(2);
  });
  it('the sim moves a player with the ramp, and prediction (predictMove) matches the host step exactly', () => {
    const a: any = Sim.create(buildLevel(kenoMap()), 3, 1), b: any = Sim.create(buildLevel(kenoMap()), 3, 1);
    const cmds = Array.from({ length: 90 }, (_, i) => ({ ...EMPTY_CMD, mx: i < 40 ? 100 : i < 60 ? -70 : 0, my: i % 30 < 15 ? 40 : -40, aim: 500, sprint: i > 20 && i < 30 ? 1 : 0 }));
    const pa = a.world.players[0], pb = b.world.players[0];
    for (const c of cmds) { a.step([c]); b.predictMove(pb, c); }
    expect(pb.x).toBeCloseTo(pa.x, 9); expect(pb.y).toBeCloseTo(pa.y, 9); expect(pb.vx).toBeCloseTo(pa.vx, 9);
  });
  it('first tick of input is below full speed', () => {
    const s: any = Sim.create(buildLevel(kenoMap()), 3, 1), p = s.world.players[0]; s.step([{ ...EMPTY_CMD, mx: 100 }]);
    expect(Math.hypot(p.vx, p.vy)).toBeGreaterThan(0); expect(Math.hypot(p.vx, p.vy)).toBeLessThan(185);
  });
});
describe('stick shaping', () => {
  it('ignores tiny wobble, keeps direction, reaches 1 at full tilt, is monotonic', () => {
    expect(shapeStick(STICK_DEADZONE * 0.9, 0)).toEqual([0, 0]);
    const [x, y] = shapeStick(0.6, 0.6 * Math.tan(0.5)); expect(Math.atan2(y, x)).toBeCloseTo(0.5, 6);
    expect(Math.hypot(...shapeStick(1, 0))).toBeCloseTo(1, 6);
    let last = -1; for (let m = 0; m <= 1.0001; m += 0.05) { const o = Math.hypot(...shapeStick(m, 0)); expect(o).toBeGreaterThanOrEqual(last); last = o; }
  });
});
describe('electric trap and players (BO1: a shock, not an instant kill)', () => {
  it('a full-health player standing in a live trap survives the first second, is slowed, and is only downed over time', () => {
    const sim: any = Sim.create(buildLevel(kenoMap()), 4, 1), w = sim.world, lv = sim.level, p = w.players[0];
    const i = lv.traps.findIndex((t: any) => !t.kind || t.kind === 'electric'); expect(i).toBeGreaterThanOrEqual(0);
    const tr = lv.traps[i], cx = trapCenter(tr).x, cy = trapCenter(tr).y;
    w.doorsOpen.fill(true); sim.updateReach(); w.power = true; w.traps[i].on = true; w.traps[i].t = 30; p.inv = 0; p.f = tr.f; p.x = cx; p.y = cy; p.hp = p.maxhp = 100;
    sim.step([{ ...EMPTY_CMD }]);
    expect(p.hp).toBeGreaterThan(90); expect(p.downed).toBe(false);
    for (let k = 0; k < 28; k++) { p.x = cx; p.y = cy; sim.step([{ ...EMPTY_CMD }]); }
    expect(p.downed).toBe(false); expect(p.hp).toBeLessThan(100 - TRAP_PLAYER_DPS * 0.8); expect(p.shockT).toBeGreaterThan(0);
    sim.step([{ ...EMPTY_CMD, mx: 100 }]); const sp = Math.hypot(p.vx, p.vy); expect(sp).toBeLessThanOrEqual(190 * TRAP_SHOCK_SLOW + 1e-6);
    let t = 0; while (!p.downed && t < 300) { p.x = cx; p.y = cy; p.inv = 0; sim.step([{ ...EMPTY_CMD }]); t++; }
    expect(p.downed).toBe(true); expect(t / 30).toBeGreaterThan(1.2); expect(t / 30).toBeLessThan(4);
  });
  it('zombies still die at once', () => {
    const sim: any = Sim.create(buildLevel(kenoMap()), 4, 1), w = sim.world, lv = sim.level;
    const i = lv.traps.findIndex((t: any) => !t.kind || t.kind === 'electric'), tr = lv.traps[i];
    w.doorsOpen.fill(true); sim.updateReach(); w.power = true; w.traps[i].on = true; w.traps[i].t = 30; w.round = 1; w.roundState = 'active';
    const z = sim.spawnZombie('walker'); z.state = 'in'; z.f = tr.f; z.x = trapCenter(tr).x; z.y = trapCenter(tr).y;
    sim.step([{ ...EMPTY_CMD }]); expect(z.hp <= 0 || w.zombies.indexOf(z) < 0).toBe(true);
  });
});
